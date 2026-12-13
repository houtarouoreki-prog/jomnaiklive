import type { GeoPoint, Mode } from "@/lib/types";

/** Raw row shapes returned by the Supabase PostgREST API. */

export interface OperatorRow {
  id: string;
  name: string;
  short_name: string;
  region: string;
  modes: string[] | null;
  timezone: string;
  static_url: string;
  realtime_url: string | null;
  license: string;
  attribution: string | null;
  last_static_refresh: string | null;
}

export interface Operator {
  id: string;
  name: string;
  shortName: string;
  region: string;
  modes: Mode[];
  timezone: string;
  staticUrl: string;
  realtimeUrl: string | null;
  license: string;
  attribution: string | null;
  lastStaticRefresh: string | null;
  hasRealtime: boolean;
}

export interface RouteRow {
  id: string;
  operator_id: string;
  source_id: string;
  short_name: string;
  long_name: string;
  route_type: number | null;
  mode: string;
  colour: string;
  text_colour: string;
  stop_count: number;
  operators?: OperatorRow | OperatorRow[] | null;
}

export interface StopRow {
  id: string;
  operator_id: string;
  source_id: string;
  name: string;
  lat: number;
  lon: number;
  location_type: number;
  parent_station: string | null;
  platform_code: string | null;
  operators?: OperatorRow | OperatorRow[] | null;
  route_stops?: { routes: RouteRow | RouteRow[] | null }[] | null;
}

export interface NearbyStopRow {
  id: string;
  operator_id: string;
  name: string;
  lat: number;
  lon: number;
  distance_m: number;
  route_ids: string[] | null;
}

export interface LiveVehicleRow {
  vehicle_id: string;
  operator_id: string;
  route_id: string | null;
  trip_id: string | null;
  label: string | null;
  lat: number | null;
  lon: number | null;
  bearing: number | null;
  speed: number | null;
  reported_at: string | null;
  received_at: string;
  stale: boolean;
}

export interface FeedStatusRow {
  operator_id: string;
  feed_type: string;
  last_success: string | null;
  last_error: string | null;
  last_error_at: string | null;
  entity_count: number;
  last_duration_ms: number | null;
  updated_at: string;
}

export interface ServiceAlertRow {
  id: string;
  operator_id: string | null;
  source: "manual" | "gtfs-realtime";
  severity: "info" | "minor" | "major" | "critical";
  category: "delay" | "suspension" | "diversion" | "closure" | "maintenance" | "notice";
  title: string;
  detail: string;
  affects: { lines?: string[]; stops?: string[] } | null;
  active_from: string | null;
  active_until: string | null;
  updated_at: string;
}

export interface SavedPlaceRow {
  id: string;
  user_id: string;
  label: string;
  name: string;
  kind: "home" | "work" | "favourite";
  lat: number | null;
  lng: number | null;
  mode: string | null;
  stop_id: string | null;
  created_at: string;
}

export interface OrderedStopRow {
  stop_id: string;
  name: string;
  lat: number;
  lon: number;
  seq: number;
  direction_id: number;
}

export interface ScheduledArrivalRow {
  trip_id: string;
  route_id: string;
  route_short_name: string;
  route_long_name: string;
  mode: string;
  colour: string;
  operator_name: string;
  headsign: string | null;
  destination: string | null;
  expected_at: string;
  departure_s: number;
}

export interface ShapePointRow {
  shape_id: string;
  seq: number;
  lat: number;
  lon: number;
}

/** UI-facing realtime vehicle. Only fields present upstream are stored. */
export interface VehiclePosition {
  id: string;
  operatorId: string;
  operatorName: string | null;
  routeId: string | null;
  routeShortName: string | null;
  routeLongName: string | null;
  tripId: string | null;
  label: string;
  lat: number;
  lng: number;
  bearing: number | null;
  speed: number | null;
  reportedAt: string | null;
  receivedAt: string;
  stale: boolean;
  mode: Mode;
  colour: string;
  /** Which upstream source supplied this position. */
  source?: "data.gov.my" | "malaysia-transit";
  /** Original provider type (bus, rail, ferry) when known. */
  providerType?: string;
  /** Raw provider vehicle id, used for explicit de-duplication. */
  rawVehicleId?: string;
}

export type FeedFreshness = "live" | "delayed" | "stale" | "unavailable";

export interface FeedStatus extends FeedStatusRow {
  operatorName: string;
  freshness: FeedFreshness;
  ageSeconds: number | null;
}

/** Result shape used by the stop search dialog. */
export type CatalogSearchResult =
  | { type: "stop"; stop: import("@/lib/types").Stop; score: number }
  | { type: "route"; line: import("@/lib/types").Line; score: number }
  | {
      type: "malaysia-stop";
      stop: import("./malaysiaTransit").MalaysiaTransitStop;
      score: number;
    };

export interface MapRouteShapeRow {
  route_id: string;
  operator_id: string;
  short_name: string;
  long_name: string;
  mode: string;
  colour: string;
  geojson: { type: "LineString"; coordinates: [number, number][] } | null;
}

export interface MapStopRow {
  id: string;
  name: string;
  lat: number;
  lon: number;
  operator_id: string;
  modes: string[] | null;
  route_count: number;
  colour: string;
}

export interface MapNetworkStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  modes: Mode[];
  routeCount: number;
  colour: string;
  operatorId: string;
}

export interface MapNetworkRoute {
  id: string;
  operatorId: string;
  shortName: string;
  longName: string;
  mode: Mode;
  colour: string;
  points: GeoPoint[];
}

export interface MapNetwork {
  stops: MapNetworkStop[];
  routes: MapNetworkRoute[];
}

export interface RouteScheduleRow {
  direction_id: number;
  headsign: string | null;
  trip_count: number;
  first_departure: string | null;
  last_departure: string | null;
  days: string | null;
  frequency_based: boolean;
}
