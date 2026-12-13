import { config, type TransportMode } from "../config.js";
import { getSupabaseAdmin } from "../supabaseAdmin.js";

/**
 * Loads a compact snapshot of the published timetable for a window of service
 * dates. The routing service uses it to run a Connection Scan Algorithm over
 * real GTFS stop_times; it never synthesises departures.
 */

interface TripRow {
  service_date: string;
  trip_id: string;
  route_id: string;
  direction_id: number;
  headsign: string | null;
  stops: [string, number | null, number | null][];
  frequencies: [number, number, number][];
}

interface RouteRow {
  id: string;
  operator_id: string;
  short_name: string;
  long_name: string;
  mode: string;
  colour: string;
}

interface StopRow {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

interface OperatorRow {
  id: string;
  name: string;
  short_name: string;
}

export interface Connection {
  trip: string;
  routeId: string;
  from: string;
  to: string;
  dep: number;
  arr: number;
  seq: number;
}

export interface Network {
  connections: Connection[];
  routes: Map<string, RouteRow>;
  stops: Map<string, StopRow>;
  operators: Map<string, OperatorRow>;
  stopModes: Map<string, Set<TransportMode>>;
  tripHeadsign: Map<string, string>;
  tripsByRoute: Map<string, Set<string>>;
  serviceDates: string[];
  loadedAt: number;
}

const BATCH = 1000;
const KL_OFFSET_MS = 8 * 3600 * 1000;

/** Epoch seconds for 00:00 Asia/Kuala_Lumpur on a YYYY-MM-DD date. */
export function kualaLumpurMidnight(date: string): number {
  const [year, month, day] = date.split("-").map(Number);
  return Date.UTC(year, month - 1, day) / 1000 - 8 * 3600;
}

export function kualaLumpurDate(date: Date): string {
  const shifted = new Date(date.getTime() + KL_OFFSET_MS);
  return shifted.toISOString().slice(0, 10);
}

export function addDays(date: string, days: number): string {
  const [year, month, day] = date.split("-").map(Number);
  const value = new Date(Date.UTC(year, month - 1, day + days));
  return value.toISOString().slice(0, 10);
}

/** Fetch pages concurrently once the row count is known. */
async function readPages<T>(
  total: number,
  load: (from: number, size: number) => Promise<T[]>
): Promise<T[]> {
  const pages: { from: number; size: number }[] = [];
  for (let from = 0; from < total; from += BATCH) {
    pages.push({ from, size: Math.min(BATCH, total - from) });
  }
  const rows: T[] = [];
  for (let i = 0; i < pages.length; i += 4) {
    const group = pages.slice(i, i + 4);
    const results = await Promise.all(group.map((page) => load(page.from, page.size)));
    for (const batch of results) rows.push(...batch);
  }
  return rows;
}

async function fetchAll<T>(table: string, select: string): Promise<T[]> {
  const db = getSupabaseAdmin();
  const counted = await db.from(table).select("id", { count: "exact", head: true });
  if (counted.error) throw new Error(`${table}: ${counted.error.message}`);
  const total = counted.count ?? 0;
  if (!total) return [];
  return readPages<T>(total, async (from) => {
    const { data, error } = await db
      .from(table)
      .select(select)
      .order("id", { ascending: true })
      .range(from, from + BATCH - 1);
    if (error) throw new Error(`${table}: ${error.message}`);
    return (data ?? []) as T[];
  });
}

async function fetchTrips(dates: string[]): Promise<TripRow[]> {
  const db = getSupabaseAdmin();
  const counted = await db.rpc(
    "planner_trips",
    { p_dates: dates },
    { count: "exact" }
  ).range(0, 0);
  if (counted.error) throw new Error(`planner_trips: ${counted.error.message}`);
  const total = counted.count ?? 0;
  if (!total) return [];
  return readPages<TripRow>(total, async (from) => {
    const { data, error } = await db
      .rpc("planner_trips", { p_dates: dates })
      .range(from, from + BATCH - 1);
    if (error) throw new Error(`planner_trips: ${error.message}`);
    return (data ?? []) as TripRow[];
  });
}

function addStopModes(
  stopModes: Map<string, Set<TransportMode>>,
  stopId: string,
  mode: TransportMode
) {
  let modes = stopModes.get(stopId);
  if (!modes) {
    modes = new Set();
    stopModes.set(stopId, modes);
  }
  modes.add(mode);
}

export async function loadNetwork(anchorDate: string, dates?: string[]): Promise<Network> {
  const serviceDates = dates ?? [addDays(anchorDate, -1), anchorDate, addDays(anchorDate, 1)];

  const [tripRows, routeRows, stopRows, operatorRows] = await Promise.all([
    fetchTrips(serviceDates),
    fetchAll<RouteRow>("routes", "id,operator_id,short_name,long_name,mode,colour"),
    fetchAll<StopRow>("stops", "id,name,lat,lon"),
    fetchAll<OperatorRow>("operators", "id,name,short_name"),
  ]);

  const routes = new Map(routeRows.map((route) => [route.id, route]));
  const stops = new Map(stopRows.map((stop) => [stop.id, stop]));
  const operators = new Map(operatorRows.map((operator) => [operator.id, operator]));
  const stopModes = new Map<string, Set<TransportMode>>();
  const tripHeadsign = new Map<string, string>();
  const tripsByRoute = new Map<string, Set<string>>();
  const connections: Connection[] = [];

  for (const trip of tripRows) {
    const route = routes.get(trip.route_id);
    if (!route) continue;
    const mode = route.mode as TransportMode;
    const base = kualaLumpurMidnight(trip.service_date);
    const points = trip.stops
      .map((entry, index) => ({
        stopId: entry[0],
        arrival: entry[1],
        departure: entry[2],
        seq: index,
      }))
      .filter((entry) => stops.has(entry.stopId));
    if (points.length < 2) continue;

    const firstDeparture = points.find((point) => point.departure ?? point.arrival)?.departure ?? null;
    if (trip.headsign) tripHeadsign.set(trip.trip_id, trip.headsign);
    let tripSet = tripsByRoute.get(trip.route_id);
    if (!tripSet) {
      tripSet = new Set();
      tripsByRoute.set(trip.route_id, tripSet);
    }
    tripSet.add(trip.trip_id);

    const emit = (tripId: string, offset: number) => {
      for (let i = 0; i < points.length - 1; i += 1) {
        const a = points[i];
        const b = points[i + 1];
        const depS = (a.departure ?? a.arrival) as number | null;
        const arrS = (b.arrival ?? b.departure) as number | null;
        if (depS === null || arrS === null) continue;
        const dep = base + offset + depS;
        let arr = base + offset + arrS;
        if (arr <= dep) arr = dep + 60;
        connections.push({
          trip: tripId,
          routeId: trip.route_id,
          from: a.stopId,
          to: b.stopId,
          dep,
          arr,
          seq: i,
        });
      }
    };

    if (trip.frequencies.length && firstDeparture !== null) {
      const firstS = Math.min(
        ...points.map((point) => point.departure ?? point.arrival ?? Infinity)
      );
      for (const [start, end, headway] of trip.frequencies) {
        const step = Math.max(60, headway);
        for (let s = start; s < end; s += step) {
          emit(`${trip.trip_id}@${s}`, s - firstS);
        }
      }
    } else {
      emit(trip.trip_id, 0);
    }

    for (const point of points) addStopModes(stopModes, point.stopId, mode);
  }

  connections.sort((a, b) => a.dep - b.dep || a.trip.localeCompare(b.trip) || a.seq - b.seq);

  return {
    connections,
    routes,
    stops,
    operators,
    stopModes,
    tripHeadsign,
    tripsByRoute,
    serviceDates,
    loadedAt: Date.now(),
  };
}

// One cached network per anchor date. The timetable changes daily, while the
// cache is short-lived so a static refresh becomes visible quickly.
const cache = new Map<string, Network>();
const pending = new Map<string, Promise<Network>>();

export function plannerCacheKey(anchorDate: string, dates?: string[]): string {
  return `${anchorDate}|${(dates ?? []).join(",")}`;
}

export function describeNetwork(network: Network) {
  return {
    trips: network.tripsByRoute.size,
    connections: network.connections.length,
    stops: network.stops.size,
    dates: network.serviceDates,
    loadedAt: network.loadedAt,
  };
}

export async function getNetwork(anchorDate: string, dates?: string[]): Promise<Network> {
  const key = plannerCacheKey(anchorDate, dates);
  const cached = cache.get(key);
  if (cached && Date.now() - cached.loadedAt < config.plannerCacheSeconds * 1000) {
    return cached;
  }
  let loading = pending.get(key);
  if (!loading) {
    loading = loadNetwork(anchorDate, dates).then((network) => {
      cache.set(key, network);
      pending.delete(key);
      return network;
    });
    loading.catch(() => pending.delete(key));
    pending.set(key, loading);
  }
  return loading;
}

export function clearPlannerCache() {
  cache.clear();
}
