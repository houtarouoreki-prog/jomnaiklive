import { getSupabase } from "@/lib/supabase/client";
import type { Arrival, GeoPoint, Line, Mode, SavedPlace, Stop } from "@/lib/types";
import { formatClock, walkMinutes } from "@/lib/geo";
import { asMode, first, mapAlert, mapFeedStatus, mapOperator, mapRoute, mapSavedPlace, mapStop, mapVehicle } from "./mappers";
import type {
  CatalogSearchResult,
  MapNetwork,
  MapNetworkRoute,
  MapNetworkStop,
  MapRouteShapeRow,
  MapStopRow,
  FeedStatus,
  FeedStatusRow,
  LiveVehicleRow,
  NearbyStopRow,
  Operator,
  OperatorRow,
  OrderedStopRow,
  RouteRow,
  RouteScheduleRow,
  SavedPlaceRow,
  ScheduledArrivalRow,
  ServiceAlertRow,
  StopRow,
  VehiclePosition,
} from "./types";

const ROUTE_SELECT =
  "id,operator_id,source_id,short_name,long_name,route_type,mode,colour,text_colour,stop_count," +
  "operators(id,name,short_name,region,modes,timezone,static_url,realtime_url,license,attribution,last_static_refresh)";

const STOP_SELECT =
  "id,operator_id,source_id,name,lat,lon,location_type,parent_station,platform_code," +
  `route_stops(routes(${ROUTE_SELECT}))`;

const VEHICLE_SELECT =
  "vehicle_id,operator_id,route_id,trip_id,label,lat,lon,bearing,speed,reported_at,received_at,stale," +
  `routes(${ROUTE_SELECT})`;

function sanitizeTerm(value: string): string {
  return value.trim().replace(/[,()*%]/g, " ").replace(/\s+/g, " ").slice(0, 80);
}

function errorMessage(error: { message?: string } | null): string {
  return error?.message ?? "Unknown database error";
}

function routesFromStopRow(row: StopRow): Line[] {
  const routes: Line[] = [];
  for (const link of row.route_stops ?? []) {
    const route = first(link.routes);
    if (route) routes.push(mapRoute(route));
  }
  return routes;
}

function routeFromVehicleRow(row: LiveVehicleRow & { routes?: RouteRow | RouteRow[] | null }): Line | null {
  const route = first(row.routes);
  return route ? mapRoute(route) : null;
}

function operatorNameForVehicleRow(
  row: LiveVehicleRow & { routes?: RouteRow | RouteRow[] | null }
): string | null {
  return first(first(row.routes)?.operators ?? null)?.name ?? null;
}

export async function listOperators(): Promise<Operator[]> {
  const { data, error } = await getSupabase()
    .from("operators")
    .select("*")
    .order("short_name");
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as OperatorRow[]).map(mapOperator);
}

export interface RoutePage {
  routes: Line[];
  total: number;
}

export async function listRoutes(options: {
  operatorId?: string | null;
  group?: "all" | "rail" | "bus";
  query?: string;
  page?: number;
  pageSize?: number;
} = {}): Promise<RoutePage> {
  const { operatorId, group = "all", query, page = 0, pageSize = 24 } = options;
  let request = getSupabase()
    .from("routes")
    .select(ROUTE_SELECT, { count: "exact" });

  if (operatorId) request = request.eq("operator_id", operatorId);
  if (group === "bus") request = request.eq("mode", "bus");
  if (group === "rail") request = request.neq("mode", "bus");
  const term = sanitizeTerm(query ?? "");
  if (term) request = request.or(`short_name.ilike.%${term}%,long_name.ilike.%${term}%`);

  const from = page * pageSize;
  const { data, error, count } = await request
    // Stable tiebreak: many feeder routes share an empty short_name, and an
    // unstable sort made page 2 repeat or skip routes.
    .order("short_name", { ascending: true })
    .order("id", { ascending: true })
    .range(from, from + pageSize - 1);
  if (error) throw new Error(errorMessage(error));
  return {
    routes: ((data ?? []) as unknown as RouteRow[]).map((row) => mapRoute(row)),
    total: count ?? 0,
  };
}

/**
 * True number of routes per mode across the whole published network. The
 * routes page paginates, so counting the current page showed "0 loaded" for
 * LRT/MRT while those lines were simply on a later page.
 */
export async function countRoutesByMode(): Promise<Partial<Record<Mode, number>>> {
  const db = getSupabase();
  const counts: Partial<Record<Mode, number>> = {};
  const pageSize = 1000;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await db
      .from("routes")
      .select("mode")
      .order("id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw new Error(errorMessage(error));
    const rows = (data ?? []) as { mode: string | null }[];
    for (const row of rows) {
      const mode = asMode(row.mode);
      counts[mode] = (counts[mode] ?? 0) + 1;
    }
    if (rows.length < pageSize) break;
  }
  return counts;
}

export async function getRoute(routeId: string): Promise<Line | null> {
  const { data, error } = await getSupabase()
    .from("routes")
    .select(ROUTE_SELECT)
    .eq("id", routeId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  return data ? mapRoute(data as unknown as RouteRow) : null;
}

export async function getRouteStops(routeId: string): Promise<OrderedStopRow[]> {
  const { data, error } = await getSupabase().rpc("route_stops_ordered", {
    p_route_id: routeId,
  });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as OrderedStopRow[];
}

export function orderedStopsToStops(rows: OrderedStopRow[], route: Line): Stop[] {
  return rows.map((row) => ({
    id: row.stop_id,
    name: row.name,
    lat: row.lat,
    lng: row.lon,
    kind: route.mode === "bus" ? "bus" : "rail",
    modes: [route.mode],
    lines: [route.id],
    town: route.operator,
    routeIds: [route.id],
    routes: [route],
  }));
}

export async function getRouteShape(routeId: string): Promise<GeoPoint[]> {
  const db = getSupabase();
  const { data: trips, error: tripError } = await db
    .from("trips")
    .select("id,shape_id")
    .eq("route_id", routeId)
    .not("shape_id", "is", null)
    .order("id", { ascending: true })
    .limit(1);
  if (tripError) throw new Error(errorMessage(tripError));
  const shapeId = (trips?.[0] as { shape_id?: string } | undefined)?.shape_id;
  if (!shapeId) return [];

  // PostgREST caps a single response (1000 rows by default). Page through so
  // long rail/KTM shapes are not silently cut off mid-line.
  const points: GeoPoint[] = [];
  for (let offset = 0; offset < 30_000; offset += 1000) {
    const { data, error } = await db
      .from("shapes")
      .select("lat,lon")
      .eq("shape_id", shapeId)
      .order("seq", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw new Error(errorMessage(error));
    const rows = (data ?? []) as { lat: number; lon: number }[];
    for (const point of rows) {
      if (Number.isFinite(point.lat) && Number.isFinite(point.lon)) {
        points.push({ lat: point.lat, lng: point.lon });
      }
    }
    if (rows.length < 1000) break;
  }
  return points;
}

export async function getStop(stopId: string): Promise<Stop | null> {
  const { data, error } = await getSupabase()
    .from("stops")
    .select(STOP_SELECT)
    .eq("id", stopId)
    .maybeSingle();
  if (error) throw new Error(errorMessage(error));
  if (!data) return null;
  const row = data as unknown as StopRow;
  return mapStop(row, routesFromStopRow(row));
}

export async function getStopRoutes(stopId: string): Promise<Line[]> {
  const { data, error } = await getSupabase()
    .from("route_stops")
    .select(`route_id,routes(${ROUTE_SELECT})`)
    .eq("stop_id", stopId);
  if (error) throw new Error(errorMessage(error));
  const routes: Line[] = [];
  for (const link of (data ?? []) as { routes: RouteRow | RouteRow[] | null }[]) {
    const route = first(link.routes);
    if (route) routes.push(mapRoute(route));
  }
  return routes;
}

export async function searchStops(query: string, limit = 8): Promise<Stop[]> {
  const term = sanitizeTerm(query);
  if (!term) return [];
  const { data, error } = await getSupabase()
    .from("stops")
    .select(STOP_SELECT)
    .ilike("name", `%${term}%`)
    .order("name", { ascending: true })
    .limit(limit);
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as unknown as StopRow[]).map((row) => mapStop(row, routesFromStopRow(row)));
}

export async function searchRoutes(query: string, limit = 6): Promise<Line[]> {
  const term = sanitizeTerm(query);
  if (!term) return [];
  const { data, error } = await getSupabase()
    .from("routes")
    .select(ROUTE_SELECT)
    .or(`short_name.ilike.%${term}%,long_name.ilike.%${term}%`)
    .order("short_name", { ascending: true })
    .limit(limit);
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as unknown as RouteRow[]).map((row) => mapRoute(row));
}

function score(term: string, value: string): number {
  const q = term.toLowerCase();
  const haystack = value.toLowerCase();
  if (!q) return 0;
  if (haystack === q) return 100;
  if (haystack.startsWith(q)) return 80;
  if (haystack.includes(` ${q}`)) return 60;
  if (haystack.includes(q)) return 40;
  return 0;
}

export async function searchCatalog(query: string, limit = 12): Promise<CatalogSearchResult[]> {
  const term = sanitizeTerm(query);
  if (!term) return [];
  const [stops, routes] = await Promise.all([
    searchStops(term, Math.min(limit, 8)),
    searchRoutes(term, Math.min(limit, 6)),
  ]);
  const results: CatalogSearchResult[] = [
    ...stops.map((stop) => ({
      type: "stop" as const,
      stop,
      score:
        Math.max(
          score(term, stop.name),
          ...(stop.routes ?? []).map((route) => score(term, route.shortName) * 0.6)
        ) + (stop.kind === "rail" ? 3 : 0),
    })),
    ...routes.map((line) => ({
      type: "route" as const,
      line,
      score: Math.max(score(term, line.shortName), score(term, line.name) * 0.9),
    })),
  ];
  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

export interface NearbyResult {
  stop: Stop;
  distanceKm: number;
  walkMins: number;
}

export async function nearbyStops(options: {
  lat: number;
  lng: number;
  radiusM?: number;
  limit?: number;
  modes?: Mode[];
}): Promise<NearbyResult[]> {
  const { lat, lng, radiusM = 1600, limit = 50, modes } = options;
  const db = getSupabase();
  const { data, error } = await db.rpc("nearby_stops", {
    p_lat: lat,
    p_lon: lng,
    p_radius_m: radiusM,
    p_limit: limit,
    p_modes: modes && modes.length ? modes.filter((mode) => mode !== "walk") : null,
  });
  if (error) throw new Error(errorMessage(error));
  const rows = (data ?? []) as NearbyStopRow[];
  const routeIds = [...new Set(rows.flatMap((row) => row.route_ids ?? []))];

  const routeMap = new Map<string, Line>();
  if (routeIds.length) {
    const { data: routeRows, error: routeError } = await db
      .from("routes")
      .select(ROUTE_SELECT)
      .in("id", routeIds);
    if (routeError) throw new Error(errorMessage(routeError));
    for (const routeRow of (routeRows ?? []) as unknown as RouteRow[]) {
      routeMap.set(routeRow.id, mapRoute(routeRow));
    }
  }

  return rows.map((row) => {
    const routes = (row.route_ids ?? [])
      .map((id) => routeMap.get(id))
      .filter((route): route is Line => Boolean(route));
    const distanceKm = row.distance_m / 1000;
    return {
      stop: mapStop(
        {
          id: row.id,
          operator_id: row.operator_id,
          source_id: row.id.slice(row.operator_id.length + 1),
          name: row.name,
          lat: row.lat,
          lon: row.lon,
          location_type: 0,
          parent_station: null,
          platform_code: null,
        },
        routes
      ),
      distanceKm,
      walkMins: walkMinutes(distanceKm),
    };
  });
}

export async function getScheduledArrivals(
  stopId: string,
  from: Date = new Date()
): Promise<Arrival[]> {
  const { data, error } = await getSupabase().rpc("stop_scheduled_arrivals", {
    p_stop_id: stopId,
    p_from: from.toISOString(),
    p_limit: 12,
  });
  if (error) throw new Error(errorMessage(error));

  return ((data ?? []) as ScheduledArrivalRow[])
    .map((row) => {
      const expectedAt = new Date(row.expected_at);
      const minutes = Math.max(0, Math.round((expectedAt.getTime() - from.getTime()) / 60_000));
      const destination =
        row.headsign?.trim() || row.destination?.trim() || row.route_long_name || row.route_id;
      return {
        id: `${row.trip_id}-${row.departure_s}`,
        stopId,
        lineId: row.route_id,
        routeLabel: row.route_short_name,
        destination,
        mode: asMode(row.mode),
        colour: row.colour || "#006CFF",
        operator: row.operator_name,
        minutes,
        expectedAt,
        source: "scheduled" as const,
        delayMinutes: 0,
        status: "normal" as const,
      } satisfies Arrival;
    })
    .filter((arrival) => Number.isFinite(arrival.expectedAt.getTime()));
}

export async function listVehicles(): Promise<VehiclePosition[]> {
  const { data, error } = await getSupabase()
    .from("live_vehicles")
    .select(VEHICLE_SELECT)
    .order("received_at", { ascending: false });
  if (error) throw new Error(errorMessage(error));
  const rows = (data ?? []) as unknown as (LiveVehicleRow & { routes?: RouteRow | RouteRow[] | null })[];
  return rows
    .map((row) => mapVehicle(row, routeFromVehicleRow(row), operatorNameForVehicleRow(row)))
    .filter((vehicle): vehicle is VehiclePosition => vehicle !== null);
}

export async function listVehiclesForRoute(routeId: string): Promise<VehiclePosition[]> {
  const { data, error } = await getSupabase()
    .from("live_vehicles")
    .select(VEHICLE_SELECT)
    .eq("route_id", routeId)
    .order("received_at", { ascending: false });
  if (error) throw new Error(errorMessage(error));
  const rows = (data ?? []) as unknown as (LiveVehicleRow & { routes?: RouteRow | RouteRow[] | null })[];
  return rows
    .map((row) => mapVehicle(row, routeFromVehicleRow(row), operatorNameForVehicleRow(row)))
    .filter((vehicle): vehicle is VehiclePosition => vehicle !== null);
}

export async function listFeedStatus(): Promise<FeedStatus[]> {
  const db = getSupabase();
  const [statusResult, operatorResult] = await Promise.all([
    db.from("feed_status").select("*"),
    db.from("operators").select("id,name,short_name"),
  ]);
  if (statusResult.error) throw new Error(errorMessage(statusResult.error));
  if (operatorResult.error) throw new Error(errorMessage(operatorResult.error));
  const names = new Map(
    ((operatorResult.data ?? []) as { id: string; name: string }[]).map((row) => [row.id, row.name])
  );
  return ((statusResult.data ?? []) as FeedStatusRow[]).map((row) =>
    mapFeedStatus(row, names.get(row.operator_id) ?? row.operator_id)
  );
}

export async function listAlerts(): Promise<import("@/lib/types").ServiceAlert[]> {
  const { data, error } = await getSupabase()
    .from("service_alerts")
    .select("*")
    .order("updated_at", { ascending: false });
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as ServiceAlertRow[]).map(mapAlert);
}

export async function fetchSavedPlaces(userId: string): Promise<SavedPlace[]> {
  const { data, error } = await getSupabase()
    .from("saved_places")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: true });
  if (error) throw new Error(errorMessage(error));
  return ((data ?? []) as SavedPlaceRow[])
    .map(mapSavedPlace)
    .filter((place): place is SavedPlace => place !== null);
}

export async function insertSavedPlace(
  userId: string,
  place: Omit<SavedPlace, "id">
): Promise<SavedPlace> {
  const db = getSupabase();
  // Home and work are single shortcuts; replace any existing row of that kind.
  if (place.kind === "home" || place.kind === "work") {
    const { error } = await db
      .from("saved_places")
      .delete()
      .eq("user_id", userId)
      .eq("kind", place.kind);
    if (error) throw new Error(errorMessage(error));
  }
  const { data, error } = await db
    .from("saved_places")
    .insert({
      user_id: userId,
      label: place.label,
      name: place.name,
      kind: place.kind,
      lat: place.lat,
      lng: place.lng,
      mode: place.mode ?? null,
      stop_id: place.stopId ?? null,
    })
    .select("*")
    .single();
  if (error) throw new Error(errorMessage(error));
  const mapped = mapSavedPlace(data as SavedPlaceRow);
  if (!mapped) throw new Error("Saved place was returned without coordinates.");
  return mapped;
}

export async function deleteSavedPlace(id: string): Promise<void> {
  const { error } = await getSupabase().from("saved_places").delete().eq("id", id);
  if (error) throw new Error(errorMessage(error));
}

export function formatScheduledTime(date: Date): string {
  return formatClock(date);
}

export function routeModeLabel(mode: Mode): string {
  return mode === "ktm" ? "KTM" : mode === "erl" ? "ERL" : mode === "monorail" ? "Monorail" : mode.toUpperCase();
}

// ---------------------------------------------------------------------------
// Whole-network map data
// ---------------------------------------------------------------------------
// Cached for a few minutes: the map and the planner page both read it, and the
// static network only changes when ingestion promotes a new feed.

let mapCache: { at: number; value: Promise<MapNetwork> } | null = null;

async function loadMapNetwork(): Promise<MapNetwork> {
  const db = getSupabase();
  const [shapeResult, stopResult] = await Promise.all([
    db.rpc("map_route_shapes"),
    db.rpc("map_stops_json"),
  ]);
  if (shapeResult.error) throw new Error(errorMessage(shapeResult.error));
  if (stopResult.error) throw new Error(errorMessage(stopResult.error));
  const stopRows: MapStopRow[] = (stopResult.data ?? []).map(
    (row: [string, string, number, number, string, string[] | null, number, string]) => ({
      id: row[0],
      name: row[1],
      lat: row[2],
      lon: row[3],
      operator_id: row[4],
      modes: row[5],
      route_count: row[6],
      colour: row[7],
    })
  );

  const routes: MapNetworkRoute[] = ((shapeResult.data ?? []) as MapRouteShapeRow[])
    .filter((row) => row.geojson?.coordinates?.length)
    .map((row) => ({
      id: row.route_id,
      operatorId: row.operator_id,
      shortName: row.short_name,
      longName: row.long_name,
      mode: asMode(row.mode),
      colour: row.colour || "#006CFF",
      points: row.geojson!.coordinates.map(([lng, lat]) => ({ lat, lng })),
    }));

  const stops: MapNetworkStop[] = stopRows.map((row) => ({
    id: row.id,
    name: row.name,
    lat: row.lat,
    lng: row.lon,
    modes: (row.modes ?? []).map(asMode),
    routeCount: row.route_count ?? 0,
    colour: row.colour || "#006CFF",
    operatorId: row.operator_id,
  }));

  return { stops, routes };
}

export function listMapNetwork(force = false): Promise<MapNetwork> {
  if (!mapCache || force || Date.now() - mapCache.at > 30 * 60_000) {
    const value = loadMapNetwork();
    mapCache = { at: Date.now(), value };
    value.catch(() => {
      if (mapCache?.value === value) mapCache = null;
    });
  }
  return mapCache.value;
}

export async function getRouteSchedule(routeId: string): Promise<RouteScheduleRow[]> {
  const { data, error } = await getSupabase().rpc("route_schedule", { p_route_id: routeId });
  if (error) throw new Error(errorMessage(error));
  return (data ?? []) as RouteScheduleRow[];
}
