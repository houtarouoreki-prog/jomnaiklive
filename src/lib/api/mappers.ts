import type { Mode } from "@/lib/types";
import { modeMeta } from "@/lib/modeMeta";
import { lineColour } from "@/lib/lineColours";
import type {
  FeedFreshness,
  FeedStatus,
  FeedStatusRow,
  LiveVehicleRow,
  Operator,
  OperatorRow,
  RouteRow,
  SavedPlaceRow,
  ServiceAlertRow,
  StopRow,
} from "./types";

export function first<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

export function asMode(value: string | null | undefined): Mode {
  const modes: Mode[] = ["mrt", "lrt", "monorail", "ktm", "erl", "ferry", "bus", "walk"];
  return modes.includes(value as Mode) ? (value as Mode) : "bus";
}

export function mapOperator(row: OperatorRow): Operator {
  return {
    id: row.id,
    name: row.name,
    shortName: row.short_name,
    region: row.region,
    modes: (row.modes ?? []).map((mode) => asMode(mode)),
    timezone: row.timezone,
    staticUrl: row.static_url,
    realtimeUrl: row.realtime_url,
    license: row.license,
    attribution: row.attribution,
    lastStaticRefresh: row.last_static_refresh,
    hasRealtime: Boolean(row.realtime_url),
  };
}

export function mapRoute(row: RouteRow, operator?: Operator | null): import("@/lib/types").Line {
  const nested = first(row.operators);
  const mode = asMode(row.mode);
  const feedShort = row.short_name?.trim() ?? "";
  const longName = row.long_name?.trim() ?? "";
  // Some feeds (notably Rapid KL's MRT feeder buses) leave short_name empty and
  // put the public route code in long_name ("T453"). Showing the internal
  // source id (30000094) is meaningless to riders.
  const shortName =
    feedShort || (/^[A-Za-z]{1,3}\d{1,4}$/.test(longName) ? longName : row.source_id);
  const colour = lineColour({
    id: row.id,
    shortName,
    mode,
    colour: row.colour,
  });
  return {
    id: row.id,
    name: longName || shortName,
    shortName,
    mode,
    colour,
    operator: operator?.name ?? nested?.name ?? row.operator_id,
    liveTracking: Boolean(operator?.hasRealtime ?? nested?.realtime_url),
    stops: [],
    headwayMins: 0,
    status: "normal",
    sourceId: row.source_id,
    operatorId: row.operator_id,
    routeType: row.route_type,
    stopCount: row.stop_count,
    textColour: row.text_colour,
    hasRealtime: Boolean(operator?.hasRealtime ?? nested?.realtime_url),
  };
}

export function mapStop(
  row: StopRow,
  routes: import("@/lib/types").Line[],
  operatorName?: string | null
): import("@/lib/types").Stop {
  const modes = [...new Set(routes.map((route) => route.mode))];
  const nestedOperator = first(row.operators);
  return {
    id: row.id,
    name: row.name,
    lat: row.lat,
    lng: row.lon,
    kind: modes.length > 0 && modes.every((mode) => mode === "bus") ? "bus" : "rail",
    modes,
    lines: routes.map((route) => route.id),
    town: operatorName ?? nestedOperator?.short_name ?? routes[0]?.operator ?? row.operator_id,
    sourceId: row.source_id,
    operatorId: row.operator_id,
    operatorName: operatorName ?? nestedOperator?.name ?? null ?? undefined,
    locationType: row.location_type,
    platformCode: row.platform_code,
    routeIds: routes.map((route) => route.id),
    routes,
  };
}

export function mapVehicle(
  row: LiveVehicleRow,
  route: import("@/lib/types").Line | null,
  operatorName: string | null
): import("./types").VehiclePosition | null {
  if (row.lat === null || row.lon === null) return null;
  if (!Number.isFinite(row.lat) || !Number.isFinite(row.lon)) return null;
  // Reject null-island and anything outside Malaysia: some GTFS feeds emit
  // (0, 0) for vehicles without a fix, which used to draw markers in the sea.
  if (Math.abs(row.lat) < 0.2 && Math.abs(row.lon) < 0.2) return null;
  if (row.lat < 0.3 || row.lat > 7.7 || row.lon < 99 || row.lon > 120) return null;
  const mode = route?.mode ?? "bus";
  return {
    id: row.vehicle_id,
    operatorId: row.operator_id,
    operatorName,
    routeId: row.route_id,
    routeShortName: route?.shortName ?? null,
    routeLongName: route?.name ?? null,
    tripId: row.trip_id,
    label: row.label?.trim() || route?.shortName || row.vehicle_id.split(":").pop() || row.vehicle_id,
    lat: row.lat,
    lng: row.lon,
    bearing: row.bearing,
    // data.gov.my publishes kilometres per hour despite the GTFS-RT field
    // name. Verify against movement: a bus reporting 76 was moving ~63 km/h.
    // Store/display consistently as m/s, which the UI multiplies by 3.6.
    speed: row.speed === null ? null : row.speed / 3.6,
    reportedAt: row.reported_at,
    receivedAt: row.received_at,
    stale: row.stale,
    mode,
    colour: route?.colour ?? modeMeta[mode].colour,
    source: "data.gov.my",
    rawVehicleId: row.vehicle_id.split(":").pop() ?? row.vehicle_id,
  };
}

/** Freshness thresholds (milliseconds since the last successful ingestion). */
// The ingestion worker queues one of 14 realtime feeds every 5 s, but the
// official 4-requests/minute limit means a full round takes about 3.5 minutes
// (some feeds also take 10-35 s to download). Judging freshness against 90 s
// marked the whole network as down on every page load.
export const FEED_THRESHOLDS = {
  live: 10 * 60_000,
  delayed: 20 * 60_000,
  stale: 30 * 60_000,
} as const;

export function feedFreshness(row: FeedStatusRow, now = Date.now()): {
  freshness: FeedFreshness;
  ageSeconds: number | null;
} {
  if (!row.last_success) {
    return { freshness: "unavailable", ageSeconds: null };
  }
  const age = now - new Date(row.last_success).getTime();
  if (!Number.isFinite(age)) return { freshness: "unavailable", ageSeconds: null };
  if (age <= FEED_THRESHOLDS.live) return { freshness: "live", ageSeconds: Math.max(0, Math.round(age / 1000)) };
  if (age <= FEED_THRESHOLDS.delayed) return { freshness: "delayed", ageSeconds: Math.round(age / 1000) };
  if (age <= FEED_THRESHOLDS.stale) return { freshness: "stale", ageSeconds: Math.round(age / 1000) };
  return { freshness: "unavailable", ageSeconds: Math.round(age / 1000) };
}

export function mapFeedStatus(row: FeedStatusRow, operatorName: string, now = Date.now()): FeedStatus {
  const { freshness, ageSeconds } = feedFreshness(row, now);
  return { ...row, operatorName, freshness, ageSeconds };
}

export function mapAlert(row: ServiceAlertRow): import("@/lib/types").ServiceAlert {
  const now = Date.now();
  const from = row.active_from ? new Date(row.active_from).getTime() : null;
  const until = row.active_until ? new Date(row.active_until).getTime() : null;
  return {
    id: row.id,
    title: row.title,
    detail: row.detail,
    severity: row.severity,
    category: row.category,
    affects: row.affects ?? {},
    updatedAt: row.updated_at,
    active: (from === null || from <= now) && (until === null || until >= now),
  };
}

export function mapSavedPlace(row: SavedPlaceRow): import("@/lib/types").SavedPlace | null {
  if (row.lat === null || row.lng === null) return null;
  return {
    id: row.id,
    label: row.label,
    name: row.name,
    lat: row.lat,
    lng: row.lng,
    kind: row.kind,
    mode: row.mode ?? undefined,
    stopId: row.stop_id ?? undefined,
  };
}
