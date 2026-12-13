import { setTimeout as delay } from "node:timers/promises";
import { config, OPERATOR_BY_ID, type TransportMode } from "./config.js";
import { getSupabaseAdmin } from "./supabaseAdmin.js";

/**
 * Malaysia Transit API client (https://developers.malaysiatransit.techmavie.digital).
 *
 * The API is a third-party middleware over the official data.gov.my feeds. Its
 * secret key is read only by this server process; the browser talks to the
 * `/api/transit/malaysia/*` routes instead.
 *
 * Response shapes below were verified against the live API on 2026-12-10:
 *  - GET /areas
 *  - GET /realtime?area=penang
 *  - GET /stops/search?q=komtar&area=penang
 *  - GET /stops/12001060/arrivals?area=penang
 *  - GET /areas/penang/providers/status
 */

export const MALAYSIA_TRANSIT_AREAS = [
  "klang-valley",
  "penang",
  "ipoh",
  "seremban",
  "melaka",
  "johor",
  "rest-of-johor",
  "kuching",
  "kota-bharu",
  "kuala-terengganu",
  "alor-setar",
  "kangar",
  "kuantan",
  "kota-kinabalu",
] as const;

export type MalaysiaTransitArea = (typeof MALAYSIA_TRANSIT_AREAS)[number];

const AREA_SET = new Set<string>(MALAYSIA_TRANSIT_AREAS);

export function isMalaysiaTransitArea(value: unknown): value is MalaysiaTransitArea {
  return typeof value === "string" && AREA_SET.has(value);
}

export const ATTRIBUTION =
  "Live data via MalaysiaTransit (TechMavie Digital); underlying data © the respective operators.";

export class MalaysiaTransitError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly retryAfter: string | null = null
  ) {
    super(message);
    this.name = "MalaysiaTransitError";
  }
}

/* -------------------------------------------------------------------------- */
/* Cache                                                                      */
/* -------------------------------------------------------------------------- */

interface CacheEntry {
  expiresAt: number;
  value: unknown;
}

const cache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();
const MAX_CACHE_ENTRIES = 200;

function cacheTtl(path: string): number {
  if (path === "/realtime") return 15_000;
  if (path.includes("/arrivals")) return 20_000;
  if (path === "/stops/search") return 60_000;
  if (path.includes("/providers/status")) return 30_000;
  return 30_000;
}

function pruneCache(now: number) {
  for (const [key, entry] of cache) {
    if (entry.expiresAt <= now) cache.delete(key);
  }
  while (cache.size >= MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest === undefined) break;
    cache.delete(oldest);
  }
}

function retryDelayMs(retryAfter: string | null, attempt: number): number {
  const fallback = Math.min(8_000, 750 * 2 ** attempt);
  if (!retryAfter) return fallback;
  const seconds = Number(retryAfter);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.min(seconds * 1_000, 15_000);
  const date = Date.parse(retryAfter);
  if (Number.isFinite(date)) return Math.max(0, Math.min(date - Date.now(), 15_000));
  return fallback;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function numberOf(value: unknown): number | null {
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function isoFromEpoch(value: unknown): string | null {
  const numeric = numberOf(value);
  if (numeric === null || numeric <= 0) return null;
  const ms = numeric < 1_000_000_000_000 ? numeric * 1_000 : numeric;
  const date = new Date(ms);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function modeFor(providerType: string | null | undefined, routeType: unknown): TransportMode {
  if (providerType === "rail") return "ktm";
  if (providerType === "ferry") return "ferry";
  const type = String(routeType ?? "");
  if (type === "2") return "ktm";
  if (type === "1") return "lrt";
  if (type === "4") return "ferry";
  return "bus";
}

function colourFor(providerType: string | null | undefined, colour: unknown): string {
  if (typeof colour === "string" && /^#?[0-9a-f]{6}$/i.test(colour)) {
    return colour.startsWith("#") ? colour : `#${colour}`;
  }
  if (providerType === "ferry") return "#0E7490";
  return providerType === "rail" ? "#7A8F9F" : "#2F6F9F";
}

/**
 * Map a MalaysiaTransit provider id onto one of our GTFS operator ids.
 *
 * Verified against GET /areas/{area}/providers/status for all 14 areas on
 * 2026-12-10. Providers without an official GTFS feed in this app (Penang
 * Ferry, Causeway Link, LTA, JKNS, City Public Link) deliberately return null.
 */
const GTFS_OPERATOR_ALIASES: Record<string, string> = {
  "prasarana-rail-kl": "prasarana-rail",
  "prasarana-bus-kl": "prasarana-bus",
  "prasarana-mrt-feeder": "prasarana-bus-mrtfeeder",
  "klia-ekspres": "ktmb",
};

function gtfsOperatorIdForProvider(providerId: string): string | null {
  const alias = GTFS_OPERATOR_ALIASES[providerId];
  if (alias) return alias;
  if (providerId.startsWith("ktm-") || providerId.startsWith("srt-")) return "ktmb";
  return OPERATOR_BY_ID.has(providerId) ? providerId : null;
}

function gtfsStopCandidate(providerId: string, stopId: string): string | null {
  const operatorId = gtfsOperatorIdForProvider(providerId);
  return operatorId ? `${operatorId}:${stopId}` : null;
}

/**
 * Resolve provider stops against the GTFS stops we already ingest. A match is
 * returned only when the exact `${operator_id}:${stop_id}` row exists, so a
 * provider stop is never silently merged with an unrelated GTFS stop.
 *
 * Missing Supabase configuration is not fatal: the cross-link is optional and
 * the MalaysiaTransit page still works without it.
 */
async function findGtfsStopIds(candidates: string[]): Promise<Set<string>> {
  if (!candidates.length) return new Set();
  try {
    const db = getSupabaseAdmin();
    const { data, error } = await db
      .from("stops")
      .select("id")
      .in("id", candidates);
    if (error || !data) return new Set();
    return new Set((data as { id: string }[]).map((row) => row.id));
  } catch {
    return new Set();
  }
}

/* -------------------------------------------------------------------------- */
/* Upstream request                                                           */
/* -------------------------------------------------------------------------- */

/**
 * GET a Malaysia Transit API path. `path` is always one of our hard-coded
 * paths; user input is passed only as query values or encoded path segments.
 *
 * Successful responses are cached. Failed requests never replace a cached
 * response, and concurrent identical requests share one upstream call.
 */
export async function malaysiaTransitRequest<T>(
  path: string,
  query: Record<string, string | number | undefined> = {},
  options: { cache?: boolean; retries?: number } = {}
): Promise<T> {
  if (!config.malaysiaTransitApiKey) {
    throw new MalaysiaTransitError(
      "Malaysia Transit API is not configured. Set MALAYSIA_TRANSIT_API_KEY on the server.",
      503
    );
  }

  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const suffix = params.size ? `?${params.toString()}` : "";
  const url = `${config.malaysiaTransitBaseUrl}${path}${suffix}`;
  const cacheKey = `GET ${url}`;
  const now = Date.now();
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > now) return cached.value as T;

  const pending = inFlight.get(cacheKey);
  if (pending) return pending as Promise<T>;

  const request = (async () => {
    const retries = options.retries ?? 2;
    let lastError: unknown;

    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.malaysiaTransitTimeoutMs);
      try {
        const response = await fetch(url, {
          headers: {
            Accept: "application/json",
            "X-API-Key": config.malaysiaTransitApiKey,
            "User-Agent": "JomNaikLive/2.0 (+https://jomnaiklive.local)",
          },
          signal: controller.signal,
        });

        if (!response.ok) {
          let message = `Malaysia Transit API returned ${response.status}`;
          try {
            const body = (await response.json()) as { error?: unknown; message?: unknown };
            if (isRecord(body)) {
              if (typeof body.error === "string") message = body.error;
              else if (typeof body.message === "string") message = body.message;
            }
          } catch {
            // Upstream did not return JSON; keep the status-based message.
          }
          const retryAfter = response.headers.get("retry-after");
          const retryable = response.status === 429 || response.status >= 500;
          if (retryable && attempt < retries) {
            lastError = new MalaysiaTransitError(message, response.status, retryAfter);
            await delay(retryDelayMs(retryAfter, attempt));
            continue;
          }
          throw new MalaysiaTransitError(message, response.status, retryAfter);
        }

        let value: unknown;
        try {
          value = await response.json();
        } catch {
          lastError = new MalaysiaTransitError(
            "Malaysia Transit API returned invalid JSON",
            502
          );
          if (attempt < retries) {
            await delay(retryDelayMs(null, attempt));
            continue;
          }
          throw lastError;
        }

        if (options.cache !== false) {
          const storedAt = Date.now();
          pruneCache(storedAt);
          cache.set(cacheKey, {
            expiresAt: storedAt + cacheTtl(path),
            value,
          });
        }
        return value as T;
      } catch (error) {
        if (error instanceof MalaysiaTransitError) {
          if (error.status < 500 && error.status !== 429) throw error;
          lastError = error;
        } else if (error instanceof Error && error.name === "AbortError") {
          lastError = new MalaysiaTransitError("Malaysia Transit API request timed out", 504);
        } else {
          lastError = new MalaysiaTransitError(
            `Malaysia Transit API is unreachable: ${
              error instanceof Error ? error.message : String(error)
            }`,
            502
          );
        }
        if (attempt < retries) {
          await delay(retryDelayMs(null, attempt));
          continue;
        }
        throw lastError;
      } finally {
        clearTimeout(timeout);
      }
    }

    throw lastError instanceof Error
      ? lastError
      : new MalaysiaTransitError("Malaysia Transit API request failed", 502);
  })();

  inFlight.set(cacheKey, request);
  try {
    return (await request) as T;
  } finally {
    inFlight.delete(cacheKey);
  }
}

/* -------------------------------------------------------------------------- */
/* Realtime vehicles                                                          */
/* -------------------------------------------------------------------------- */

interface RawVehiclePosition {
  lat?: unknown;
  lng?: unknown;
  bearing?: unknown;
  speed?: unknown;
  isStationary?: unknown;
  sampleAgeMs?: unknown;
}

interface RawVehicle {
  vehicleId?: unknown;
  position?: RawVehiclePosition | null;
  timestamp?: unknown;
  trip?: {
    tripId?: unknown;
    routeId?: unknown;
    directionId?: unknown;
    headsign?: unknown;
    shapeId?: unknown;
  } | null;
  destination?: unknown;
  route?: {
    id?: unknown;
    shortName?: unknown;
    longName?: unknown;
    type?: unknown;
    agency_id?: unknown;
  } | null;
  providerId?: unknown;
  providerName?: unknown;
  providerType?: unknown;
  providerColor?: unknown;
  status?: unknown;
}

export interface MalaysiaTransitRealtimeRaw {
  header?: { timestamp?: unknown; areaId?: unknown; areaName?: unknown };
  vehicles?: RawVehicle[];
  providers?: unknown[];
  errors?: unknown[];
}

export interface NormalizedMalaysiaTransitVehicle {
  /** Provider-specific marker id; never reuses a GTFS/Supabase id. */
  id: string;
  source: "malaysia-transit";
  area: MalaysiaTransitArea;
  vehicleId: string;
  providerId: string;
  /** GTFS operator id when the provider maps onto one, else providerId. */
  operatorId: string;
  providerName: string;
  providerType: string;
  routeId: string | null;
  routeShortName: string | null;
  routeLongName: string | null;
  tripId: string | null;
  headsign: string | null;
  destination: string | null;
  lat: number;
  lng: number;
  bearing: number | null;
  /** Provider reports speed in km/h (verified against vehicle movement). */
  speedKmh: number | null;
  isStationary: boolean | null;
  timestamp: string | null;
  sampleAgeMs: number | null;
  stale: boolean;
  colour: string;
  mode: TransportMode;
}

export interface MalaysiaTransitRealtimeResult {
  source: "malaysia-transit";
  area: MalaysiaTransitArea;
  updatedAt: string | null;
  vehicleCount: number;
  vehicles: NormalizedMalaysiaTransitVehicle[];
  attribution: string;
}

function normalizeVehicle(
  raw: RawVehicle,
  area: MalaysiaTransitArea,
  now: number
): NormalizedMalaysiaTransitVehicle | null {
  const vehicleId = typeof raw.vehicleId === "string" ? raw.vehicleId.trim() : "";
  if (!vehicleId) return null;
  const lat = numberOf(raw.position?.lat);
  const lng = numberOf(raw.position?.lng);
  if (
    lat === null ||
    lng === null ||
    Math.abs(lat) > 90 ||
    Math.abs(lng) > 180 ||
    (lat === 0 && lng === 0) ||
    lat < 0.3 ||
    lat > 7.7 ||
    lng < 99 ||
    lng > 120
  ) {
    return null;
  }

  const providerId = typeof raw.providerId === "string" ? raw.providerId : "unknown";
  const providerName = typeof raw.providerName === "string" ? raw.providerName : providerId;
  const providerType = typeof raw.providerType === "string" ? raw.providerType : "bus";
  // Some vehicles have no expanded `route` object but do carry the route code
  // on their trip (the provider sets `approachRouteIdFallback` for those).
  const routeId =
    typeof raw.route?.id === "string"
      ? raw.route.id
      : typeof raw.trip?.routeId === "string"
        ? raw.trip.routeId
        : null;
  const routeShortName =
    typeof raw.route?.shortName === "string" ? raw.route.shortName : routeId;
  const timestamp = isoFromEpoch(raw.timestamp);
  const sampleAgeMs = numberOf(raw.position?.sampleAgeMs);
  const reportedAgeMs = timestamp ? Math.max(0, now - new Date(timestamp).getTime()) : null;
  const ageMs = sampleAgeMs ?? reportedAgeMs;
  const stale = ageMs !== null && ageMs > config.vehicleStaleSeconds * 1_000;

  return {
    id: `malaysia-transit:${area}:${providerId}:${vehicleId}`,
    source: "malaysia-transit",
    area,
    vehicleId,
    providerId,
    operatorId: gtfsOperatorIdForProvider(providerId) ?? providerId,
    providerName,
    providerType,
    routeId,
    routeShortName,
    routeLongName: typeof raw.route?.longName === "string" ? raw.route.longName : null,
    tripId: typeof raw.trip?.tripId === "string" ? raw.trip.tripId : null,
    headsign: typeof raw.trip?.headsign === "string" ? raw.trip.headsign : null,
    destination: typeof raw.destination === "string" ? raw.destination : null,
    lat,
    lng,
    bearing: numberOf(raw.position?.bearing),
    speedKmh: numberOf(raw.position?.speed),
    isStationary:
      typeof raw.position?.isStationary === "boolean" ? raw.position.isStationary : null,
    timestamp,
    sampleAgeMs,
    stale,
    colour: colourFor(providerType, raw.providerColor),
    mode: modeFor(providerType, raw.route?.type),
  };
}

export async function getMalaysiaTransitRealtime(
  area: MalaysiaTransitArea
): Promise<MalaysiaTransitRealtimeResult> {
  const raw = await malaysiaTransitRequest<MalaysiaTransitRealtimeRaw>("/realtime", { area });
  const now = Date.now();
  const vehicles = (Array.isArray(raw.vehicles) ? raw.vehicles : [])
    .map((vehicle) => normalizeVehicle(vehicle, area, now))
    .filter((vehicle): vehicle is NormalizedMalaysiaTransitVehicle => vehicle !== null);

  return {
    source: "malaysia-transit",
    area,
    updatedAt: isoFromEpoch(raw.header?.timestamp),
    vehicleCount: vehicles.length,
    vehicles,
    attribution: ATTRIBUTION,
  };
}

/* -------------------------------------------------------------------------- */
/* Stop search                                                                */
/* -------------------------------------------------------------------------- */

interface RawStopSearchResult {
  stop_id?: unknown;
  stop_code?: unknown;
  stop_name?: unknown;
  stop_lat?: unknown;
  stop_lon?: unknown;
  location_type?: unknown;
  providerId?: unknown;
  providerName?: unknown;
  providerType?: unknown;
  distance?: unknown;
}

export interface NormalizedMalaysiaTransitStop {
  source: "malaysia-transit";
  area: MalaysiaTransitArea;
  /** Original provider stop id. Kept separate from GTFS stop ids. */
  id: string;
  /** Verified matching GTFS stop id, when the provider id resolves in our DB. */
  gtfsStopId: string | null;
  stopCode: string | null;
  name: string;
  lat: number;
  lng: number;
  locationType: number | null;
  providerId: string;
  providerName: string;
  providerType: string;
  distanceKm: number | null;
  mode: TransportMode;
}

export interface MalaysiaTransitStopSearchResult {
  source: "malaysia-transit";
  area: MalaysiaTransitArea;
  query: string;
  stops: NormalizedMalaysiaTransitStop[];
  attribution: string;
}

export async function searchMalaysiaTransitStops(
  query: string,
  area: MalaysiaTransitArea
): Promise<MalaysiaTransitStopSearchResult> {
  const raw = await malaysiaTransitRequest<RawStopSearchResult[]>("/stops/search", {
    q: query,
    area,
  });

  const stops = (Array.isArray(raw) ? raw : [])
    .map((stop): NormalizedMalaysiaTransitStop | null => {
      const id = typeof stop.stop_id === "string" ? stop.stop_id.trim() : "";
      const name = typeof stop.stop_name === "string" ? stop.stop_name.trim() : "";
      const lat = numberOf(stop.stop_lat);
      const lng = numberOf(stop.stop_lon);
      if (!id || !name || lat === null || lng === null) return null;
      if (
        Math.abs(lat) > 90 ||
        Math.abs(lng) > 180 ||
        (lat === 0 && lng === 0)
      ) {
        return null;
      }
      const providerType = typeof stop.providerType === "string" ? stop.providerType : "bus";
      const providerId =
        typeof stop.providerId === "string" ? stop.providerId : "unknown";
      return {
        source: "malaysia-transit",
        area,
        id,
        gtfsStopId: null,
        stopCode: typeof stop.stop_code === "string" ? stop.stop_code : null,
        name,
        lat,
        lng,
        locationType: numberOf(stop.location_type),
        providerId,
        providerName:
          typeof stop.providerName === "string" ? stop.providerName : String(stop.providerId ?? "Unknown"),
        providerType,
        distanceKm: numberOf(stop.distance),
        mode: modeFor(providerType, null),
      };
    })
    .filter((stop): stop is NormalizedMalaysiaTransitStop => stop !== null);

  const candidates = stops
    .map((stop) => gtfsStopCandidate(stop.providerId, stop.id))
    .filter((candidate): candidate is string => candidate !== null);
  const matched = await findGtfsStopIds([...new Set(candidates)]);
  for (const stop of stops) {
    const candidate = gtfsStopCandidate(stop.providerId, stop.id);
    stop.gtfsStopId = candidate && matched.has(candidate) ? candidate : null;
  }

  return {
    source: "malaysia-transit",
    area,
    query,
    stops,
    attribution: ATTRIBUTION,
  };
}

/* -------------------------------------------------------------------------- */
/* Arrivals                                                                   */
/* -------------------------------------------------------------------------- */

interface RawArrival {
  routeShortName?: unknown;
  routeLongName?: unknown;
  routeId?: unknown;
  tripId?: unknown;
  directionId?: unknown;
  origin?: unknown;
  destination?: unknown;
  vehicleId?: unknown;
  vehiclePosition?: { lat?: unknown; lng?: unknown } | null;
  etaMinutes?: unknown;
  delaySeconds?: unknown;
  distance?: unknown;
  providerId?: unknown;
  providerName?: unknown;
  providerType?: unknown;
  isRealtime?: unknown;
  calculationMethod?: unknown;
  confidence?: unknown;
  stopsRemaining?: unknown;
  stopSequence?: unknown;
  notDeparted?: unknown;
  departsAt?: unknown;
  paceKmh?: unknown;
}

interface RawArrivalsResponse {
  stopId?: unknown;
  stopName?: unknown;
  stopCode?: unknown;
  stop_lat?: unknown;
  stop_lon?: unknown;
  location?: { lat?: unknown; lng?: unknown } | null;
  routes?: {
    id?: unknown;
    shortName?: unknown;
    longName?: unknown;
    color?: unknown;
    providerId?: unknown;
    providerType?: unknown;
  }[];
  arrivals?: RawArrival[];
  isOriginTerminal?: unknown;
  departures?: unknown[];
  ktmDepartures?: unknown;
  timestamp?: unknown;
}

export interface NormalizedMalaysiaTransitRoute {
  id: string;
  shortName: string | null;
  longName: string | null;
  colour: string;
  providerId: string | null;
  providerType: string | null;
  mode: TransportMode;
}

export interface NormalizedMalaysiaTransitArrival {
  id: string;
  source: "malaysia-transit";
  routeId: string | null;
  routeShortName: string;
  routeLongName: string | null;
  tripId: string | null;
  origin: string | null;
  destination: string;
  vehicleId: string | null;
  vehiclePosition: { lat: number; lng: number } | null;
  etaMinutes: number | null;
  delaySeconds: number | null;
  distanceM: number | null;
  isRealtime: boolean;
  calculationMethod: string | null;
  confidence: string | null;
  stopsRemaining: number | null;
  stopSequence: number | null;
  notDeparted: boolean | null;
  departsAt: string | null;
  providerId: string;
  providerName: string;
  providerType: string;
  colour: string;
  mode: TransportMode;
}

export interface NormalizedMalaysiaTransitScheduledTime {
  time: string | null;
  minutesUntil: number | null;
  isTomorrow: boolean;
  timeUntil: string | null;
}

/** Bus departures published by the provider at origin terminals. */
export interface NormalizedMalaysiaTransitDepartureRoute {
  routeId: string | null;
  routeShortName: string | null;
  routeLongName: string | null;
  destination: string | null;
  isTomorrow: boolean;
  nextDepartures: NormalizedMalaysiaTransitScheduledTime[];
}

/** KTM departures published by the provider at a rail station. */
export interface NormalizedMalaysiaTransitKtmDeparture {
  time: string | null;
  destination: string | null;
  trainNumber: string | null;
  tripNumber: number | null;
  carCount: number | null;
  isSixCar: boolean | null;
  minutesUntil: number | null;
  isTomorrow: boolean;
  status: string | null;
  timeUntil: string | null;
}

export interface NormalizedMalaysiaTransitKtmDirection {
  direction: string | null;
  towards: string | null;
  departures: NormalizedMalaysiaTransitKtmDeparture[];
}

export interface NormalizedMalaysiaTransitKtmRoute {
  routeId: string | null;
  routeName: string | null;
  directions: NormalizedMalaysiaTransitKtmDirection[];
}

export interface NormalizedMalaysiaTransitKtmDepartures {
  station: string | null;
  currentTime: string | null;
  routes: NormalizedMalaysiaTransitKtmRoute[];
}

export interface MalaysiaTransitArrivalsResult {
  source: "malaysia-transit";
  area: MalaysiaTransitArea;
  stopId: string;
  stopName: string;
  stopCode: string | null;
  location: { lat: number; lng: number } | null;
  routes: NormalizedMalaysiaTransitRoute[];
  arrivals: NormalizedMalaysiaTransitArrival[];
  /** Verified GTFS stop id for this provider stop, when one exists. */
  gtfsStopId: string | null;
  isOriginTerminal: boolean;
  /** Provider schedule at origin terminals; verified, typed, optional. */
  departures: NormalizedMalaysiaTransitDepartureRoute[];
  /** Provider schedule for KTM/ferry stations; verified, typed, optional. */
  ktmDepartures: NormalizedMalaysiaTransitKtmDepartures | null;
  updatedAt: string | null;
  attribution: string;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value : null;
}

function normalizeScheduledTimes(value: unknown): NormalizedMalaysiaTransitScheduledTime[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry): NormalizedMalaysiaTransitScheduledTime | null => {
      if (typeof entry !== "object" || entry === null) return null;
      const item = entry as Record<string, unknown>;
      const time = stringOrNull(item.time);
      if (!time) return null;
      return {
        time,
        minutesUntil: numberOf(item.minutesUntil),
        isTomorrow: item.isTomorrow === true,
        timeUntil: stringOrNull(item.timeUntil),
      };
    })
    .filter((entry): entry is NormalizedMalaysiaTransitScheduledTime => entry !== null);
}

function normalizeDepartures(value: unknown): NormalizedMalaysiaTransitDepartureRoute[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((entry): NormalizedMalaysiaTransitDepartureRoute | null => {
      if (typeof entry !== "object" || entry === null) return null;
      const item = entry as Record<string, unknown>;
      const nextDepartures = normalizeScheduledTimes(item.nextDepartures);
      if (!nextDepartures.length) return null;
      return {
        routeId: stringOrNull(item.routeId),
        routeShortName: stringOrNull(item.routeShortName),
        routeLongName: stringOrNull(item.routeLongName),
        destination: stringOrNull(item.destination),
        isTomorrow: item.isTomorrow === true,
        nextDepartures,
      };
    })
    .filter((entry): entry is NormalizedMalaysiaTransitDepartureRoute => entry !== null);
}

function normalizeKtmDepartures(value: unknown): NormalizedMalaysiaTransitKtmDepartures | null {
  if (typeof value !== "object" || value === null) return null;
  const root = value as Record<string, unknown>;
  if (!Array.isArray(root.routes)) return null;
  const routes = root.routes
    .map((entry): NormalizedMalaysiaTransitKtmRoute | null => {
      if (typeof entry !== "object" || entry === null) return null;
      const route = entry as Record<string, unknown>;
      const directionsRaw = Array.isArray(route.directions) ? route.directions : [];
      const directions = directionsRaw
        .map((dirEntry): NormalizedMalaysiaTransitKtmDirection | null => {
          if (typeof dirEntry !== "object" || dirEntry === null) return null;
          const dir = dirEntry as Record<string, unknown>;
          const departuresRaw = Array.isArray(dir.departures) ? dir.departures : [];
          const departures = departuresRaw
            .map((depEntry): NormalizedMalaysiaTransitKtmDeparture | null => {
              if (typeof depEntry !== "object" || depEntry === null) return null;
              const dep = depEntry as Record<string, unknown>;
              const time = stringOrNull(dep.time);
              if (!time) return null;
              return {
                time,
                destination: stringOrNull(dep.destination),
                trainNumber: stringOrNull(dep.trainNumber),
                tripNumber: numberOf(dep.tripNumber),
                carCount: numberOf(dep.carCount),
                isSixCar: typeof dep.isSixCar === "boolean" ? dep.isSixCar : null,
                minutesUntil: numberOf(dep.minutesUntil),
                isTomorrow: dep.isTomorrow === true,
                status: stringOrNull(dep.status),
                timeUntil: stringOrNull(dep.timeUntil),
              };
            })
            .filter((dep): dep is NormalizedMalaysiaTransitKtmDeparture => dep !== null);
          if (!departures.length) return null;
          return {
            direction: stringOrNull(dir.direction),
            towards: stringOrNull(dir.towards),
            departures,
          };
        })
        .filter((dir): dir is NormalizedMalaysiaTransitKtmDirection => dir !== null);
      if (!directions.length) return null;
      return {
        routeId: stringOrNull(route.routeId),
        routeName: stringOrNull(route.routeName),
        directions,
      };
    })
    .filter((route): route is NormalizedMalaysiaTransitKtmRoute => route !== null);
  if (!routes.length) return null;
  return {
    station: stringOrNull(root.station),
    currentTime: stringOrNull(root.currentTime),
    routes,
  };
}

export async function getMalaysiaTransitArrivals(
  stopId: string,
  area: MalaysiaTransitArea
): Promise<MalaysiaTransitArrivalsResult> {
  const raw = await malaysiaTransitRequest<RawArrivalsResponse>(
    `/stops/${encodeURIComponent(stopId)}/arrivals`,
    { area }
  );

  const routes = (Array.isArray(raw.routes) ? raw.routes : [])
    .map((route): NormalizedMalaysiaTransitRoute | null => {
      const id = typeof route.id === "string" ? route.id : "";
      if (!id) return null;
      const providerType = typeof route.providerType === "string" ? route.providerType : null;
      return {
        id,
        shortName: typeof route.shortName === "string" ? route.shortName : null,
        longName: typeof route.longName === "string" ? route.longName : null,
        colour: colourFor(providerType, route.color),
        providerId: typeof route.providerId === "string" ? route.providerId : null,
        providerType,
        mode: modeFor(providerType, null),
      };
    })
    .filter((route): route is NormalizedMalaysiaTransitRoute => route !== null);
  const routeById = new Map(routes.map((route) => [route.id, route]));

  const arrivals = (Array.isArray(raw.arrivals) ? raw.arrivals : [])
    .map((arrival, index): NormalizedMalaysiaTransitArrival | null => {
      const routeId = typeof arrival.routeId === "string" ? arrival.routeId : null;
      const route = routeId ? routeById.get(routeId) : undefined;
      const providerType =
        typeof arrival.providerType === "string"
          ? arrival.providerType
          : route?.providerType ?? "bus";
      const tripId = typeof arrival.tripId === "string" ? arrival.tripId : null;
      const vehicleId = typeof arrival.vehicleId === "string" ? arrival.vehicleId : null;
      const routeShortName =
        typeof arrival.routeShortName === "string"
          ? arrival.routeShortName
          : route?.shortName ?? "—";
      const destination =
        typeof arrival.destination === "string"
          ? arrival.destination
          : route?.longName ?? routeShortName;
      const etaMinutes = numberOf(arrival.etaMinutes);
      const positionLat = numberOf(arrival.vehiclePosition?.lat);
      const positionLng = numberOf(arrival.vehiclePosition?.lng);
      const id = `${stopId}:${tripId ?? routeId ?? "route"}:${vehicleId ?? index}`;

      return {
        id,
        source: "malaysia-transit",
        routeId,
        routeShortName,
        routeLongName: typeof arrival.routeLongName === "string" ? arrival.routeLongName : null,
        tripId,
        origin: typeof arrival.origin === "string" ? arrival.origin : null,
        destination,
        vehicleId,
        vehiclePosition:
          positionLat !== null && positionLng !== null
            ? { lat: positionLat, lng: positionLng }
            : null,
        etaMinutes: etaMinutes === null ? null : Math.max(0, Math.round(etaMinutes)),
        delaySeconds: numberOf(arrival.delaySeconds),
        distanceM: numberOf(arrival.distance),
        isRealtime: arrival.isRealtime === true,
        calculationMethod:
          typeof arrival.calculationMethod === "string" ? arrival.calculationMethod : null,
        confidence:
          typeof arrival.confidence === "string" || typeof arrival.confidence === "number"
            ? String(arrival.confidence)
            : null,
        stopsRemaining: numberOf(arrival.stopsRemaining),
        stopSequence: numberOf(arrival.stopSequence),
        notDeparted: typeof arrival.notDeparted === "boolean" ? arrival.notDeparted : null,
        departsAt: typeof arrival.departsAt === "string" ? arrival.departsAt : null,
        providerId: typeof arrival.providerId === "string" ? arrival.providerId : "unknown",
        providerName:
          typeof arrival.providerName === "string"
            ? arrival.providerName
            : String(arrival.providerId ?? "Unknown"),
        providerType,
        colour: route?.colour ?? colourFor(providerType, null),
        mode: modeFor(providerType, null),
      };
    })
    .filter((arrival): arrival is NormalizedMalaysiaTransitArrival => arrival !== null);

  const locationLat = numberOf(raw.location?.lat) ?? numberOf(raw.stop_lat);
  const locationLng = numberOf(raw.location?.lng) ?? numberOf(raw.stop_lon);

  // Cross-link to GTFS only when every route at this stop maps to the same
  // operator and the exact `${operator}:${stopId}` row exists.
  const resolvedStopId = typeof raw.stopId === "string" ? raw.stopId : stopId;
  const operatorIds = new Set(
    routes
      .map((route) => (route.providerId ? gtfsOperatorIdForProvider(route.providerId) : null))
      .filter((operatorId): operatorId is string => operatorId !== null)
  );
  let gtfsStopId: string | null = null;
  if (operatorIds.size === 1) {
    const [operatorId] = [...operatorIds];
    const candidate = `${operatorId}:${resolvedStopId}`;
    const matched = await findGtfsStopIds([candidate]);
    if (matched.has(candidate)) gtfsStopId = candidate;
  }

  return {
    source: "malaysia-transit",
    area,
    stopId: resolvedStopId,
    stopName: typeof raw.stopName === "string" ? raw.stopName : stopId,
    stopCode: typeof raw.stopCode === "string" ? raw.stopCode : null,
    location:
      locationLat !== null && locationLng !== null
        ? { lat: locationLat, lng: locationLng }
        : null,
    routes,
    arrivals,
    gtfsStopId,
    isOriginTerminal: raw.isOriginTerminal === true,
    departures: normalizeDepartures(raw.departures),
    ktmDepartures: normalizeKtmDepartures(raw.ktmDepartures),
    updatedAt: isoFromEpoch(raw.timestamp),
    attribution: ATTRIBUTION,
  };
}

/* -------------------------------------------------------------------------- */
/* Provider status                                                            */
/* -------------------------------------------------------------------------- */

interface RawProviderStatusResponse {
  areaId?: unknown;
  providers?: {
    id?: unknown;
    name?: unknown;
    type?: unknown;
    available?: unknown;
    lastSuccess?: unknown;
    lastError?: unknown;
    consecutiveFailures?: unknown;
  }[];
  timestamp?: unknown;
}

export interface NormalizedMalaysiaTransitProvider {
  id: string;
  name: string;
  type: string;
  mode: TransportMode;
  available: boolean;
  lastSuccess: string | null;
  lastError: string | null;
  consecutiveFailures: number;
}

export interface MalaysiaTransitStatusResult {
  source: "malaysia-transit";
  area: MalaysiaTransitArea;
  available: boolean;
  providers: NormalizedMalaysiaTransitProvider[];
  updatedAt: string | null;
  attribution: string;
}

export async function getMalaysiaTransitStatus(
  area: MalaysiaTransitArea
): Promise<MalaysiaTransitStatusResult> {
  const raw = await malaysiaTransitRequest<RawProviderStatusResponse>(
    `/areas/${encodeURIComponent(area)}/providers/status`
  );
  const providers = (Array.isArray(raw.providers) ? raw.providers : [])
    .map((provider): NormalizedMalaysiaTransitProvider | null => {
      const id = typeof provider.id === "string" ? provider.id : "";
      if (!id) return null;
      const type = typeof provider.type === "string" ? provider.type : "bus";
      return {
        id,
        name: typeof provider.name === "string" ? provider.name : id,
        type,
        mode: modeFor(type, null),
        available: provider.available === true,
        lastSuccess: isoFromEpoch(provider.lastSuccess),
        lastError: typeof provider.lastError === "string" ? provider.lastError : null,
        consecutiveFailures: numberOf(provider.consecutiveFailures) ?? 0,
      };
    })
    .filter((provider): provider is NormalizedMalaysiaTransitProvider => provider !== null);

  return {
    source: "malaysia-transit",
    area,
    available: providers.length > 0 && providers.every((provider) => provider.available),
    providers,
    updatedAt: isoFromEpoch(raw.timestamp),
    attribution: ATTRIBUTION,
  };
}
