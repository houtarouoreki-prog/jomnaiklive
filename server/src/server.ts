import express from "express";
import cors from "cors";
import { config } from "./config.js";
import { planJourneys } from "./planner/index.js";
import { describeNetwork, getNetwork } from "./planner/network.js";
import {
  addDays,
  kualaLumpurDate,
} from "./planner/network.js";
import type { PlannerRequest } from "./planner/types.js";
import {
  MalaysiaTransitError,
  getMalaysiaTransitArrivals,
  getMalaysiaTransitRealtime,
  getMalaysiaTransitStatus,
  isMalaysiaTransitArea,
  searchMalaysiaTransitStops,
  MALAYSIA_TRANSIT_AREAS,
  type MalaysiaTransitArea,
} from "./malaysiaTransit.js";
import {
  MALAYSIA_TRANSIT_ENABLED_AREAS,
  realtimePriorityForArea,
} from "./providers/index.js";

const MALAYSIA_TRANSIT_PATHS = {
  realtime: [
    "/api/transit/malaysia/realtime",
    // Preserve the earlier proxy path for existing deployments.
    "/api/malaysia-transit/vehicles",
  ],
  stopSearch: [
    "/api/transit/malaysia/stops/search",
    "/api/malaysia-transit/stops/search",
  ],
  stopArrivals: [
    "/api/transit/malaysia/stops/:stopId/arrivals",
    "/api/malaysia-transit/stops/:stopId/arrivals",
  ],
  status: ["/api/transit/malaysia/status"],
};

/**
 * Journey planning API.
 *
 * The browser calls this service; the service reads the published GTFS
 * timetable from Supabase and runs a Connection Scan Algorithm. Supabase's
 * service-role key never leaves this process.
 */
const app = express();
app.disable("x-powered-by");
if (config.trustProxy) app.set("trust proxy", 1);
app.use(cors({ origin: true }));
app.use(express.json({ limit: "64kb" }));

/**
 * Coarse per-IP limiter for the MalaysiaTransit proxy.
 *
 * The provider enforces its own quota, and our server caches upstream
 * responses. This limiter stops a single client from draining that quota or
 * fanning many unique stops/searches through the proxy. It is deliberately
 * in-memory: a single planner process is the current deployment model.
 */
const RATE_WINDOW_MS = 60_000;
const RATE_MAX_REQUESTS = config.malaysiaTransitRateLimitPerMinute;
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

function clientIp(request: express.Request): string {
  return request.ip || request.socket.remoteAddress || "unknown";
}

function malaysiaTransitRateLimit(
  request: express.Request,
  response: express.Response,
  next: express.NextFunction
) {
  const now = Date.now();
  const key = clientIp(request);
  let bucket = rateBuckets.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + RATE_WINDOW_MS };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;

  if (bucket.count > RATE_MAX_REQUESTS) {
    const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    response.setHeader("Retry-After", String(retryAfter));
    response.status(429).json({
      source: "malaysia-transit",
      error: "Too many MalaysiaTransit requests. Please retry shortly.",
    });
    return;
  }

  // Bound memory if many distinct clients appear.
  if (rateBuckets.size > 5_000) {
    for (const [ip, entry] of rateBuckets) {
      if (entry.resetAt <= now) rateBuckets.delete(ip);
    }
  }
  next();
}

app.use("/api/transit/malaysia", malaysiaTransitRateLimit);
app.use("/api/malaysia-transit", malaysiaTransitRateLimit);

app.get("/api/health", (_request, response) => {
  response.json({
    ok: true,
    service: "jomnaik-planner",
    time: new Date().toISOString(),
    maxTransfers: config.plannerMaxTransfers,
    maxWalkM: config.plannerMaxWalkM,
    malaysiaTransit: {
      configured: Boolean(config.malaysiaTransitApiKey),
      enabledAreas: MALAYSIA_TRANSIT_ENABLED_AREAS,
      realtimePriority: realtimePriorityForArea("penang"),
      rateLimitPerMinute: config.malaysiaTransitRateLimitPerMinute,
      trustProxy: config.trustProxy,
    },
  });
});

function transitArea(request: express.Request, fallback?: MalaysiaTransitArea): MalaysiaTransitArea {
  const value = request.query.area ?? fallback;
  if (!isMalaysiaTransitArea(value)) {
    throw new MalaysiaTransitError(
      `area must be one of: ${MALAYSIA_TRANSIT_AREAS.join(", ")}`,
      400
    );
  }
  return value;
}

function sendTransitError(response: express.Response, error: unknown) {
  if (error instanceof MalaysiaTransitError) {
    if (error.retryAfter) response.setHeader("Retry-After", error.retryAfter);
    response.status(error.status).json({
      source: "malaysia-transit",
      error: error.message,
    });
    return;
  }
  response.status(502).json({
    source: "malaysia-transit",
    error: error instanceof Error ? error.message : "Malaysia Transit API request failed",
  });
}

app.get(MALAYSIA_TRANSIT_PATHS.realtime, async (request, response) => {
  try {
    const area = transitArea(request, "penang");
    const result = await getMalaysiaTransitRealtime(area);
    response.setHeader("Cache-Control", "private, max-age=10");
    response.json(result);
  } catch (error) {
    sendTransitError(response, error);
  }
});

app.get(MALAYSIA_TRANSIT_PATHS.stopSearch, async (request, response) => {
  try {
    const area = transitArea(request, "penang");
    const query = typeof request.query.q === "string" ? request.query.q.trim() : "";
    if (query.length < 2 || query.length > 80) {
      response.status(400).json({
        source: "malaysia-transit",
        error: "q must be between 2 and 80 characters",
      });
      return;
    }
    const result = await searchMalaysiaTransitStops(query, area);
    response.setHeader("Cache-Control", "private, max-age=30");
    response.json(result);
  } catch (error) {
    sendTransitError(response, error);
  }
});

app.get(MALAYSIA_TRANSIT_PATHS.stopArrivals, async (request, response) => {
  try {
    const area = transitArea(request, "penang");
    const stopIdParam = request.params.stopId;
    const stopId = Array.isArray(stopIdParam) ? stopIdParam[0] ?? "" : stopIdParam;
    if (!/^[A-Za-z0-9:_-]{1,80}$/.test(stopId)) {
      response.status(400).json({
        source: "malaysia-transit",
        error: "Invalid stop id",
      });
      return;
    }
    const result = await getMalaysiaTransitArrivals(stopId, area);
    response.setHeader("Cache-Control", "private, max-age=15");
    response.json(result);
  } catch (error) {
    sendTransitError(response, error);
  }
});

app.get(MALAYSIA_TRANSIT_PATHS.status, async (request, response) => {
  try {
    const area = transitArea(request, "penang");
    const result = await getMalaysiaTransitStatus(area);
    response.setHeader("Cache-Control", "private, max-age=20");
    response.json(result);
  } catch (error) {
    sendTransitError(response, error);
  }
});

function parseRequest(body: unknown): PlannerRequest {
  const value = body as Partial<PlannerRequest> | null;
  if (!value || typeof value !== "object") throw new Error("Invalid request body.");
  const { origin, destination } = value;
  if (
    !origin ||
    !destination ||
    !Number.isFinite(origin.lat) ||
    !Number.isFinite(origin.lng) ||
    !Number.isFinite(destination.lat) ||
    !Number.isFinite(destination.lng)
  ) {
    throw new Error("Origin and destination coordinates are required.");
  }
  if (!value.departure || Number.isNaN(new Date(value.departure).getTime())) {
    throw new Error("A valid departure time is required.");
  }
  if (origin.lat < -90 || origin.lat > 90 || destination.lat < -90 || destination.lat > 90) {
    throw new Error("Latitude is out of range.");
  }
  if (origin.lng < -180 || origin.lng > 180 || destination.lng < -180 || destination.lng > 180) {
    throw new Error("Longitude is out of range.");
  }
  return {
    origin,
    destination,
    departure: value.departure,
    arriveBy: Boolean(value.arriveBy),
    modes: Array.isArray(value.modes) ? value.modes : undefined,
    maxWalkM: typeof value.maxWalkM === "number" ? value.maxWalkM : undefined,
  };
}

app.post("/api/journeys", async (request, response) => {
  try {
    const parsed = parseRequest(request.body);
    const started = Date.now();
    const result = await planJourneys(parsed);
    response.json({
      ...result,
      meta: { ...result.meta, durationMs: Date.now() - started },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const status = /required|invalid|range/i.test(message) ? 400 : 502;
    response.status(status).json({ error: message, journeys: [] });
  }
});

app.use((_request, response) => {
  response.status(404).json({ error: "Not found" });
});

const server = app.listen(config.port, config.host, () => {
  console.log(
    `[planner] listening on http://${config.host}:${config.port} (GTFS timetable routing)`
  );
  void warmTimetable();
});

/**
 * The timetable graph spans the whole country. Loading it takes tens of
 * seconds on a cold start, so build it in the background immediately and keep
 * it for the rest of the service day. Warm searches complete in milliseconds.
 */
async function warmTimetable() {
  const started = Date.now();
  try {
    const now = new Date();
    const anchor = kualaLumpurDate(now);
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kuala_Lumpur",
        hour: "2-digit",
        hour12: false,
      }).format(now)
    );
    const dates = [addDays(anchor, -1), anchor];
    if (hour >= 20 || hour <= 4) dates.push(addDays(anchor, 1));
    console.log(`[planner] warming timetable graph for ${dates.join(", ")}…`);
    const network = await getNetwork(anchor, dates);
    console.log(
      `[planner] timetable ready in ${Date.now() - started} ms · ${JSON.stringify(describeNetwork(network))}`
    );
  } catch (error) {
    console.error(
      `[planner] could not warm timetable: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function shutdown() {
  console.log("[planner] shutting down");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
