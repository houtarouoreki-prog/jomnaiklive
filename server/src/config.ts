/**
 * Upstream transport data configuration.
 *
 * Verified 2026-12-10 against:
 *  - https://developer.data.gov.my/realtime-api/gtfs-static
 *  - https://developer.data.gov.my/realtime-api/gtfs-realtime
 *  - https://developer.data.gov.my/rate-limit
 *
 * Feed coverage (official documentation):
 *  - Static: KTMB, four Prasarana categories (Rapid Bus KL, Rapid Bus Penang,
 *    MRT feeder buses, Rapid Rail KL) and nine BAS.MY regions. Seremban has
 *    two separate operators and therefore two feeds.
 *  - Realtime: every feed above except rapid-rail-kl, which the documentation
 *    states "does not yet have stable realtime feeds". Trip updates and service
 *    alerts are not published at all (listed as coming in 2026).
 *
 * Rate limit: 4 requests/minute for the GTFS Realtime API, shared by this
 * process. The worker uses the full budget: each feed is queued after 5 s but
 * a shared sliding-window limiter caps the real rate at four per minute, so a
 * full round of 14 feeds takes roughly 3.5 minutes.
 */

// Load .env for CLI/server runs. Vite handles the frontend separately.
try {
  process.loadEnvFile();
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
}

export type TransportMode =
  | "mrt"
  | "lrt"
  | "monorail"
  | "ktm"
  | "erl"
  | "ferry"
  | "bus"
  | "walk";

export interface OperatorConfig {
  id: string;
  name: string;
  shortName: string;
  region: string;
  /** Operator modes, used when the GTFS route_type is ambiguous. */
  modes: TransportMode[];
  staticUrl: string;
  /** null when no stable realtime feed is offered (documented for rapid-rail-kl). */
  realtimeUrl: string | null;
  license: string;
  docsUrl: string;
}

const API = "https://api.data.gov.my";

const basMy = (
  slug: string,
  id: string,
  name: string,
  region: string,
  realtime = true
): OperatorConfig => ({
  id,
  name,
  shortName: name,
  region,
  modes: ["bus"],
  staticUrl: `${API}/gtfs-static/${slug}/`,
  realtimeUrl: realtime ? `${API}/gtfs-realtime/vehicle-position/${slug}/` : null,
  license: "CC BY 4.0",
  docsUrl: "https://developer.data.gov.my/realtime-api/gtfs-static",
});

export const OPERATORS: OperatorConfig[] = [
  {
    id: "ktmb",
    name: "Keretapi Tanah Melayu Berhad",
    shortName: "KTMB",
    region: "Nationwide",
    modes: ["ktm", "erl"],
    staticUrl: `${API}/gtfs-static/ktmb/`,
    realtimeUrl: `${API}/gtfs-realtime/vehicle-position/ktmb/`,
    license: "CC BY 4.0",
    docsUrl: "https://developer.data.gov.my/realtime-api/gtfs-static",
  },
  {
    id: "prasarana-rail",
    name: "Prasarana Malaysia (Rapid Rail KL)",
    shortName: "Rapid Rail",
    region: "Klang Valley",
    modes: ["lrt", "mrt", "monorail"],
    staticUrl: `${API}/gtfs-static/prasarana/?category=rapid-rail-kl`,
    // Official docs: rapid-rail-kl "does not yet have stable realtime feeds".
    realtimeUrl: null,
    license: "CC BY 4.0",
    docsUrl: "https://developer.data.gov.my/realtime-api/gtfs-realtime",
  },
  {
    id: "prasarana-bus",
    name: "Prasarana Malaysia (Rapid Bus KL)",
    shortName: "Rapid Bus KL",
    region: "Klang Valley",
    modes: ["bus"],
    staticUrl: `${API}/gtfs-static/prasarana/?category=rapid-bus-kl`,
    realtimeUrl: `${API}/gtfs-realtime/vehicle-position/prasarana/?category=rapid-bus-kl`,
    license: "CC BY 4.0",
    docsUrl: "https://developer.data.gov.my/realtime-api/gtfs-realtime",
  },
  {
    id: "prasarana-bus-penang",
    name: "Prasarana Malaysia (Rapid Bus Penang)",
    shortName: "Rapid Bus Penang",
    region: "Penang",
    modes: ["bus"],
    staticUrl: `${API}/gtfs-static/prasarana/?category=rapid-bus-penang`,
    realtimeUrl: `${API}/gtfs-realtime/vehicle-position/prasarana/?category=rapid-bus-penang`,
    license: "CC BY 4.0",
    docsUrl: "https://developer.data.gov.my/realtime-api/gtfs-realtime",
  },
  {
    id: "prasarana-bus-mrtfeeder",
    name: "Prasarana Malaysia (MRT Feeder Bus)",
    shortName: "MRT Feeder",
    region: "Klang Valley",
    modes: ["bus"],
    staticUrl: `${API}/gtfs-static/prasarana/?category=rapid-bus-mrtfeeder`,
    realtimeUrl: `${API}/gtfs-realtime/vehicle-position/prasarana/?category=rapid-bus-mrtfeeder`,
    license: "CC BY 4.0",
    docsUrl: "https://developer.data.gov.my/realtime-api/gtfs-realtime",
  },
  basMy("mybas-johor", "mybas-johor", "BAS.MY Johor Bahru", "Johor Bahru"),
  basMy("mybas-kangar", "mybas-kangar", "BAS.MY Kangar", "Perlis"),
  basMy("mybas-alor-setar", "mybas-alor-setar", "BAS.MY Alor Setar", "Kedah"),
  basMy("mybas-kota-bharu", "mybas-kota-bharu", "BAS.MY Kota Bharu", "Kelantan"),
  basMy(
    "mybas-kuala-terengganu",
    "mybas-kuala-terengganu",
    "BAS.MY Kuala Terengganu",
    "Terengganu"
  ),
  basMy("mybas-ipoh", "mybas-ipoh", "BAS.MY Ipoh", "Perak"),
  basMy("mybas-seremban-a", "mybas-seremban-a", "BAS.MY Seremban A", "Negeri Sembilan"),
  basMy("mybas-seremban-b", "mybas-seremban-b", "BAS.MY Seremban B", "Negeri Sembilan"),
  basMy("mybas-melaka", "mybas-melaka", "BAS.MY Melaka", "Melaka"),
  basMy("mybas-kuching", "mybas-kuching", "BAS.MY Kuching", "Sarawak"),
];

export const OPERATOR_BY_ID = new Map(OPERATORS.map((operator) => [operator.id, operator]));

const env = process.env;

export const config = {
  port: Number(env.PORT ?? 8787),
  host: env.HOST ?? "127.0.0.1",
  /** Set when the planner runs behind a reverse proxy so req.ip is the client. */
  trustProxy: env.TRUST_PROXY === "1" || env.TRUST_PROXY === "true",
  dbPath: env.DB_PATH ?? new URL("../data/jomnaik.db", import.meta.url).pathname,
  /** Static feeds: at most 4 requests/minute (official limit). */
  staticRefreshHours: Number(env.STATIC_REFRESH_HOURS ?? 24),
  staticRequestGapMs: Number(env.STATIC_REQUEST_GAP_MS ?? 20_000),
  /** Realtime: queue the next feed after 5s; the shared limiter caps at 4/min. */
  realtimeIntervalMs: Number(env.REALTIME_INTERVAL_MS ?? 5_000),
  realtimeMaxRequestsPerMinute: Number(env.REALTIME_MAX_REQUESTS_PER_MINUTE ?? 4),
  /** Vehicles older than this are treated as stale and never used for ETA. */
  vehicleStaleSeconds: Number(env.VEHICLE_STALE_SECONDS ?? 300),
  etaMaxDelayMinutes: Number(env.ETA_MAX_DELAY_MINUTES ?? 45),
  /** Nearby default search radius in metres. */
  nearbyRadiusM: Number(env.NEARBY_RADIUS_M ?? 1600),
  timezone: "Asia/Kuala_Lumpur",
  /** Server-only Supabase credentials. Never exposed through VITE_ variables. */
  supabaseUrl: env.SUPABASE_URL ?? env.VITE_SUPABASE_URL ?? "",
  supabaseServiceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY ?? "",
  /** Rows per PostgREST upload when staging a static feed. */
  ingestBatchSize: Number(env.INGEST_BATCH_SIZE ?? 1000),
  /** Static refresh hour in Malaysia time (official recommendation: 4am). */
  staticRefreshHour: Number(env.STATIC_REFRESH_HOUR ?? 4),
  /** Journey planner service. */
  plannerMaxTransfers: Number(env.PLANNER_MAX_TRANSFERS ?? 3),
  plannerMaxWalkM: Number(env.PLANNER_MAX_WALK_M ?? 1500),
  plannerCacheSeconds: Number(env.PLANNER_CACHE_SECONDS ?? 86_400),
  /** Malaysia Transit API (third-party middleware). Secret key stays server-side. */
  // Support both the provider's documented prefix and the older local alias.
  malaysiaTransitApiKey:
    env.MALAYSIATRANSIT_API_KEY ?? env.MALAYSIA_TRANSIT_API_KEY ?? "",
  malaysiaTransitBaseUrl: (
    env.MALAYSIATRANSIT_API_BASE ??
    env.MALAYSIA_TRANSIT_API_BASE ??
    env.MALAYSIA_TRANSIT_BASE_URL ??
    "https://malaysiatransit.techmavie.digital/api"
  ).replace(/\/$/, ""),
  malaysiaTransitTimeoutMs: Number(env.MALAYSIA_TRANSIT_TIMEOUT_MS ?? 15_000),
  /** Per-client-IP cap for the MalaysiaTransit proxy (single planner process). */
  malaysiaTransitRateLimitPerMinute: Number(
    env.MALAYSIA_TRANSIT_RATE_LIMIT_PER_MINUTE ?? 120
  ),
  /** Official data licence and attribution. */
  attribution: "Transport data © Government of Malaysia (data.gov.my), CC BY 4.0",
  /** False until a real GTFS Realtime feed is available. Documents a real gap. */
  tripUpdatesAvailable: false,
  serviceAlertsAvailable: false,
} as const;
