import type { MalaysiaTransitArea, Mode } from "@/lib/types";
import { modeMeta } from "@/lib/modeMeta";
import { asMode } from "./mappers";
import type { VehiclePosition } from "./types";

export type { MalaysiaTransitArea } from "@/lib/types";

/**
 * Browser client for the server-side MalaysiaTransit proxy.
 *
 * The API key is never present in this module or in any VITE_ variable. The
 * planner service (`/api/transit/malaysia/*`) is the only caller of the
 * upstream provider.
 */

/** All service areas published by the provider (verified against GET /areas). */
export const MALAYSIA_TRANSIT_AREAS: readonly MalaysiaTransitArea[] = [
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
];

/** Areas enabled in this frontend build. All verified provider areas. */
export const MALAYSIA_TRANSIT_ENABLED_AREAS: readonly MalaysiaTransitArea[] =
  MALAYSIA_TRANSIT_AREAS;
export const MALAYSIA_TRANSIT_DEFAULT_AREA: MalaysiaTransitArea = "klang-valley";

export function isMalaysiaTransitArea(value: unknown): value is MalaysiaTransitArea {
  return typeof value === "string" && MALAYSIA_TRANSIT_AREAS.includes(value as MalaysiaTransitArea);
}

export interface MalaysiaTransitVehicle {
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
  mode: Mode;
}

export interface MalaysiaTransitRealtime {
  source: "malaysia-transit";
  area: MalaysiaTransitArea;
  updatedAt: string | null;
  vehicleCount: number;
  vehicles: MalaysiaTransitVehicle[];
  attribution: string;
}

export interface MalaysiaTransitStop {
  source: "malaysia-transit";
  area: MalaysiaTransitArea;
  id: string;
  /** Exact match in the official GTFS stops table, when one exists. */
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
  mode: Mode;
}

export interface MalaysiaTransitStopSearch {
  source: "malaysia-transit";
  area: MalaysiaTransitArea;
  query: string;
  stops: MalaysiaTransitStop[];
  attribution: string;
}

export interface MalaysiaTransitRoute {
  id: string;
  shortName: string | null;
  longName: string | null;
  colour: string;
  providerId: string | null;
  providerType: string | null;
  mode: Mode;
}

export interface MalaysiaTransitArrival {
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
  mode: Mode;
}

export interface MalaysiaTransitScheduledTime {
  time: string | null;
  minutesUntil: number | null;
  isTomorrow: boolean;
  timeUntil: string | null;
}

export interface MalaysiaTransitDepartureRoute {
  routeId: string | null;
  routeShortName: string | null;
  routeLongName: string | null;
  destination: string | null;
  isTomorrow: boolean;
  nextDepartures: MalaysiaTransitScheduledTime[];
}

export interface MalaysiaTransitKtmDeparture {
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

export interface MalaysiaTransitKtmDirection {
  direction: string | null;
  towards: string | null;
  departures: MalaysiaTransitKtmDeparture[];
}

export interface MalaysiaTransitKtmRoute {
  routeId: string | null;
  routeName: string | null;
  directions: MalaysiaTransitKtmDirection[];
}

export interface MalaysiaTransitKtmDepartures {
  station: string | null;
  currentTime: string | null;
  routes: MalaysiaTransitKtmRoute[];
}

export interface MalaysiaTransitArrivals {
  source: "malaysia-transit";
  area: MalaysiaTransitArea;
  stopId: string;
  stopName: string;
  stopCode: string | null;
  location: { lat: number; lng: number } | null;
  routes: MalaysiaTransitRoute[];
  arrivals: MalaysiaTransitArrival[];
  /** Verified GTFS stop id for this provider stop, when one exists. */
  gtfsStopId: string | null;
  isOriginTerminal: boolean;
  departures: MalaysiaTransitDepartureRoute[];
  ktmDepartures: MalaysiaTransitKtmDepartures | null;
  updatedAt: string | null;
  attribution: string;
}

export interface MalaysiaTransitProviderStatus {
  id: string;
  name: string;
  type: string;
  mode: Mode;
  available: boolean;
  lastSuccess: string | null;
  lastError: string | null;
  consecutiveFailures: number;
}

export interface MalaysiaTransitStatus {
  source: "malaysia-transit";
  area: MalaysiaTransitArea;
  available: boolean;
  providers: MalaysiaTransitProviderStatus[];
  updatedAt: string | null;
  attribution: string;
}

function baseUrl(): string {
  const configured = import.meta.env.VITE_PLANNER_URL as string | undefined;
  return (configured ?? "").replace(/\/$/, "");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

async function request<T>(
  path: string,
  query: Record<string, string | undefined>,
  signal?: AbortSignal
): Promise<T> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  const suffix = params.size ? `?${params.toString()}` : "";
  const controller = new AbortController();
  let timedOut = false;
  const timeout = window.setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, 12_000);
  const onAbort = () => controller.abort();
  signal?.addEventListener("abort", onAbort, { once: true });

  try {
    const response = await fetch(
      `${baseUrl()}/api/transit/malaysia${path}${suffix}`,
      {
        headers: { Accept: "application/json" },
        signal: controller.signal,
      }
    );
    if (!response.ok) {
      let message = `MalaysiaTransit request failed (${response.status})`;
      try {
        const body = (await response.json()) as unknown;
        if (isRecord(body) && typeof body.error === "string") message = body.error;
      } catch {
        // Keep the status-based message.
      }
      throw new Error(message);
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      if (timedOut) throw new Error("MalaysiaTransit request timed out");
      const cancelled = new Error("MalaysiaTransit request cancelled");
      cancelled.name = "AbortError";
      throw cancelled;
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
    signal?.removeEventListener("abort", onAbort);
  }
}

export async function fetchMalaysiaTransitRealtime(
  area: MalaysiaTransitArea = MALAYSIA_TRANSIT_DEFAULT_AREA,
  signal?: AbortSignal
): Promise<MalaysiaTransitRealtime> {
  const data = await request<MalaysiaTransitRealtime>("/realtime", { area }, signal);
  if (!Array.isArray(data.vehicles)) {
    throw new Error("MalaysiaTransit returned an invalid realtime response");
  }
  return data;
}

export async function searchMalaysiaTransitStops(
  query: string,
  area: MalaysiaTransitArea = MALAYSIA_TRANSIT_DEFAULT_AREA,
  signal?: AbortSignal
): Promise<MalaysiaTransitStop[]> {
  const data = await request<MalaysiaTransitStopSearch>(
    "/stops/search",
    { q: query, area },
    signal
  );
  if (!Array.isArray(data.stops)) {
    throw new Error("MalaysiaTransit returned an invalid stop search response");
  }
  return data.stops;
}

export async function fetchMalaysiaTransitArrivals(
  stopId: string,
  area: MalaysiaTransitArea = MALAYSIA_TRANSIT_DEFAULT_AREA,
  signal?: AbortSignal
): Promise<MalaysiaTransitArrivals> {
  const data = await request<MalaysiaTransitArrivals>(
    `/stops/${encodeURIComponent(stopId)}/arrivals`,
    { area },
    signal
  );
  if (!Array.isArray(data.arrivals)) {
    throw new Error("MalaysiaTransit returned an invalid arrivals response");
  }
  return data;
}

export async function fetchMalaysiaTransitStatus(
  area: MalaysiaTransitArea = MALAYSIA_TRANSIT_DEFAULT_AREA,
  signal?: AbortSignal
): Promise<MalaysiaTransitStatus> {
  const data = await request<MalaysiaTransitStatus>("/status", { area }, signal);
  if (!Array.isArray(data.providers)) {
    throw new Error("MalaysiaTransit returned an invalid status response");
  }
  return data;
}

/**
 * Convert a provider vehicle into the shared UI vehicle model.
 *
 * `rawVehicleId` and `providerId` are kept so the map can de-duplicate against
 * Supabase rows, whose vehicle ids are `${operator_id}:${raw_vehicle_id}`.
 */
export function malaysiaTransitVehicleToPosition(
  vehicle: MalaysiaTransitVehicle,
  receivedAt: string
): VehiclePosition {
  const mode = asMode(vehicle.mode);
  return {
    id: vehicle.id,
    operatorId: vehicle.operatorId,
    operatorName: vehicle.providerName,
    routeId: null,
    routeShortName: vehicle.routeShortName,
    routeLongName: vehicle.routeLongName,
    tripId: vehicle.tripId,
    label: vehicle.routeShortName?.trim() || vehicle.vehicleId,
    lat: vehicle.lat,
    lng: vehicle.lng,
    bearing: vehicle.bearing,
    speed: vehicle.speedKmh === null ? null : vehicle.speedKmh / 3.6,
    reportedAt: vehicle.timestamp,
    receivedAt,
    stale: vehicle.stale,
    mode,
    colour: vehicle.colour || modeMeta[mode].colour,
    source: "malaysia-transit",
    providerType: vehicle.providerType,
    rawVehicleId: vehicle.vehicleId,
  };
}
