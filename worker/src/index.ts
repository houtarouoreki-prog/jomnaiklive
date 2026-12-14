/**
 * JomNaikLive edge API proxy.
 *
 * The Vercel deployment only builds the Vite frontend, so it has no backend to
 * answer `/api/*`. This Worker sits in front of the Express planner service and
 * answers those calls at the edge:
 *
 *   browser -> VITE_PLANNER_URL (this Worker) -> PLANNER_ORIGIN (planner)
 *
 * Cacheable GET responses are stored in R2 so repeated reads (stop search,
 * status, arrivals) never reach the planner or burn the MalaysiaTransit quota.
 * Realtime vehicle positions use a very short lifetime and pass straight
 * through, since serving them stale defeats the purpose of a live map.
 *
 * Response headers advertise the outcome: `x-edge-cache: HIT | MISS | BYPASS`.
 */

export interface Env {
  /** Base URL of the Express planner, e.g. https://planner.example.com */
  PLANNER_ORIGIN?: string;
  /** Set to "0" to disable the R2 cache without removing the binding. */
  CACHE_ENABLED?: string;
  API_CACHE?: R2Bucket;
}

interface CacheRule {
  /** Matches against the request pathname only. */
  match: RegExp;
  /** Seconds the response stays fresh. 0 means never cache. */
  ttl: number;
}

/**
 * Per-route cache lifetimes. Keep realtime short: it is the one endpoint where
 * a stale answer is actively misleading.
 */
const CACHE_RULES: CacheRule[] = [
  { match: /^\/api\/health$/, ttl: 30 },
  // Journey planning is a POST; it is forwarded and never cached here.
  { match: /^\/api\/journeys$/, ttl: 0 },
  { match: /^\/api\/transit\/malaysia\/status$/, ttl: 60 },
  { match: /^\/api\/(transit\/malaysia\/realtime|malaysia-transit\/vehicles)$/, ttl: 8 },
  { match: /^\/api\/(transit\/malaysia|malaysia-transit)\/stops\/search$/, ttl: 3600 },
  { match: /^\/api\/(transit\/malaysia|malaysia-transit)\/stops\/[^/]+\/arrivals$/, ttl: 20 },
];

const UPSTREAM_TIMEOUT_MS = 15_000;
const CACHE_PREFIX = "v1";

function ttlFor(pathname: string): number {
  for (const rule of CACHE_RULES) {
    if (rule.match.test(pathname)) return rule.ttl;
  }
  return 0;
}

/** Stable key per unique GET URL, so query order cannot split the cache. */
async function cacheKey(url: URL): Promise<string> {
  const params = [...url.searchParams].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const canonical = `${url.pathname}?${params.map(([k, v]) => `${k}=${v}`).join("&")}`;
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  const hex = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${CACHE_PREFIX}/${hex}`;
}

/** CORS for the deployed frontend; the browser treats this origin as cross-site. */
function corsHeaders(request: Request): Record<string, string> {
  const origin = request.headers.get("Origin");
  return {
    ...(origin ? { "access-control-allow-origin": origin, vary: "Origin" } : {}),
    "access-control-allow-methods": "GET,POST,OPTIONS",
    "access-control-allow-headers": "content-type",
    "access-control-max-age": "86400",
  };
}

function jsonResponse(request: Request, body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...corsHeaders(request) },
  });
}

/** Drop upstream CORS headers so they never combine with ours. */
function stripCors(headers: Headers): Headers {
  const copy = new Headers(headers);
  for (const name of [
    "access-control-allow-origin",
    "access-control-allow-methods",
    "access-control-allow-headers",
    "access-control-max-age",
    "access-control-expose-headers",
    "access-control-allow-credentials",
  ]) {
    copy.delete(name);
  }
  return copy;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    if (!url.pathname.startsWith("/api/")) {
      return jsonResponse(request, { error: "not_found", path: url.pathname }, 404);
    }

    const origin = (env.PLANNER_ORIGIN ?? "").replace(/\/+$/, "");
    if (!origin) {
      return jsonResponse(
        request,
        { error: "upstream_not_configured", detail: "PLANNER_ORIGIN is unset for this Worker." },
        503
      );
    }

    const ttl = ttlFor(url.pathname);
    const bucket = env.CACHE_ENABLED === "0" ? undefined : env.API_CACHE;
    const cacheable = ttl > 0 && request.method === "GET" && bucket !== undefined;

    let key: string | undefined;
    if (cacheable) {
      try {
        key = await cacheKey(url);
        const cached = await bucket.get(key);
        if (cached) {
          const expiresAt = Number(cached.customMetadata?.expiresAt ?? 0);
          const remaining = Math.floor((expiresAt - Date.now()) / 1000);
          if (remaining > 0) {
            const headers = new Headers();
            headers.set("content-type", cached.httpMetadata?.contentType ?? "application/json");
            headers.set("x-edge-cache", "HIT");
            headers.set("cache-control", `public, max-age=${remaining}`);
            for (const [name, value] of Object.entries(corsHeaders(request))) headers.set(name, value);
            return new Response(cached.body, { status: Number(cached.customMetadata?.status ?? 200), headers });
          }
          ctx.waitUntil(bucket.delete(key));
        }
      } catch {
        // A cache fault must never fail the request; fall through to upstream.
        key = undefined;
      }
    }

    const target = new URL(url.pathname + url.search, origin);
    const upstreamHeaders = stripCors(request.headers);
    upstreamHeaders.delete("host");
    upstreamHeaders.delete("cf-connecting-ip");

    let upstream: Response;
    try {
      upstream = await fetch(target.toString(), {
        method: request.method,
        headers: upstreamHeaders,
        body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "unknown error";
      return jsonResponse(request, { error: "upstream_unreachable", message }, 502);
    }

    const responseHeaders = stripCors(upstream.headers);
    for (const [name, value] of Object.entries(corsHeaders(request))) responseHeaders.set(name, value);
    responseHeaders.set("x-edge-cache", cacheable ? "MISS" : "BYPASS");

    if (cacheable && key && upstream.status === 200) {
      const expiresAt = Date.now() + ttl * 1000;
      responseHeaders.set("cache-control", `public, max-age=${ttl}`);
      const cached = upstream.clone();
      ctx.waitUntil(
        bucket
          .put(key, cached.body, {
            httpMetadata: { contentType: upstream.headers.get("content-type") ?? "application/json" },
            customMetadata: { expiresAt: String(expiresAt), status: String(upstream.status) },
          })
          .catch(() => undefined)
      );
    } else if (!upstream.headers.has("cache-control")) {
      responseHeaders.set("cache-control", "no-store");
    }

    return new Response(upstream.body, { status: upstream.status, headers: responseHeaders });
  },
};
