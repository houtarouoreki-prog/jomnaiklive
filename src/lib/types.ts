export type Mode = "mrt" | "lrt" | "monorail" | "ktm" | "erl" | "ferry" | "bus" | "walk";

/** Service areas published by the MalaysiaTransit provider. */
export type MalaysiaTransitArea =
  | "klang-valley"
  | "penang"
  | "ipoh"
  | "seremban"
  | "melaka"
  | "johor"
  | "rest-of-johor"
  | "kuching"
  | "kota-bharu"
  | "kuala-terengganu"
  | "alor-setar"
  | "kangar"
  | "kuantan"
  | "kota-kinabalu";

export type LineId = string;

export interface Stop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  kind: "rail" | "bus";
  modes: Mode[];
  lines: string[];
  town: string;
  accessible?: boolean;
  /** Database-backed fields (optional so demo planner types keep working). */
  sourceId?: string;
  operatorId?: string;
  operatorName?: string;
  locationType?: number;
  platformCode?: string | null;
  routeIds?: string[];
  routes?: Line[];
  routeCount?: number;
}

export interface Line {
  id: string;
  name: string;
  shortName: string;
  mode: Mode;
  colour: string;
  operator: string;
  liveTracking: boolean;
  /** Ordered stop ids; first and last are terminals. */
  stops: string[];
  headwayMins: number;
  status: "normal" | "delayed" | "suspended";
  note?: string;
  /** Database-backed fields. */
  sourceId?: string;
  operatorId?: string;
  routeType?: number | null;
  stopCount?: number;
  textColour?: string;
  hasRealtime?: boolean;
}

export interface BusStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
  road?: string;
}

export interface BusRoute {
  id: string;
  shortName: string;
  headsign: string;
  operator: string;
  stops: string[];
  headwayMins: number;
  liveTracking: boolean;
  status: "normal" | "delayed" | "suspended";
}

export interface Place {
  id: string;
  name: string;
  area: string;
  lat: number;
  lng: number;
  category: "mall" | "landmark" | "transport" | "airport" | "city" | "park";
}

export type ArrivalStatus = "live" | "scheduled" | "estimated";

export interface Arrival {
  id: string;
  stopId: string;
  lineId: string;
  routeLabel: string;
  destination: string;
  mode: Mode;
  colour: string;
  operator: string;
  /** Minutes until arrival, 0 = boarding now. */
  minutes: number;
  expectedAt: Date;
  source: ArrivalStatus;
  delayMinutes: number;
  status: Line["status"];
  vehicleId?: string;
}

export type Severity = "info" | "minor" | "major" | "critical";
export type AlertCategory = "delay" | "suspension" | "diversion" | "closure" | "maintenance" | "notice";

export interface ServiceAlert {
  id: string;
  title: string;
  detail: string;
  severity: Severity;
  category: AlertCategory;
  affects: { lines?: string[]; stops?: string[] };
  updatedAt: string;
  active: boolean;
}

export interface SavedPlace {
  id: string;
  label: string;
  name: string;
  lat: number;
  lng: number;
  kind: "home" | "work" | "favourite";
  mode?: string;
  stopId?: string;
}

export interface JourneyLeg {
  mode: Mode;
  lineId?: string;
  routeLabel: string;
  colour: string;
  from: { id: string; name: string; lat: number; lng: number };
  to: { id: string; name: string; lat: number; lng: number };
  departure: Date;
  arrival: Date;
  minutes: number;
  stops: { id: string; name: string }[];
  distanceKm: number;
  /** Optional polyline (lat/lng) for drawing the leg on the map. */
  shape?: [number, number][];
  operator?: string;
  routeName?: string;
  headsign?: string;
}

export interface Journey {
  id: string;
  legs: JourneyLeg[];
  departure: Date;
  arrival: Date;
  durationMins: number;
  transfers: number;
  walkKm: number;
  fareEstimate?: number;
  fareReliable: boolean;
}

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface UserLocation extends GeoPoint {
  accuracy?: number;
  /** Degrees clockwise from north, when the device reports movement. */
  heading?: number | null;
  /** Metres per second converted to km/h, when reported. */
  speedKmh?: number | null;
  source: "gps" | "manual" | "default";
  label: string;
  /** ISO timestamp of the most recent accepted fix. */
  fixAt?: string | null;
}

export interface Preferences {
  theme: "light" | "dark" | "system";
  autoRefresh: boolean;
  refreshSeconds: number;
  liveOnly: boolean;
  modes: Mode[];
  /** MalaysiaTransit service area used for live estimates and area-specific search. */
  transitArea: MalaysiaTransitArea;
  notifications: boolean;
  largeText: boolean;
}
