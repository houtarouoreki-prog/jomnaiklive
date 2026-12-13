import { busRouteDefs, busStops } from "@/data/bus";
import { lineDefs, railStations } from "@/data/network";
import { places } from "@/data/places";
import { haversineKm, hashString, interpolateAlong, walkMinutes } from "./geo";
import type {
  Arrival,
  BusStop,
  GeoPoint,
  Line,
  Mode,
  Place,
  Stop,
} from "./types";

/* ————————————————————————————————————————————————
   Network index
   ———————————————————————————————————————————————— */


function nearestTown(point: GeoPoint): string {
  let name = "Klang Valley";
  let best = Infinity;
  for (const station of railStations) {
    const d = haversineKm(point, station);
    if (d < best) {
      best = d;
      name = station.town;
    }
  }
  return best < 6 ? name : "Klang Valley";
}

export const networkLines: Line[] = [
  ...lineDefs.map((def) => ({ ...def }) as Line),
  ...busRouteDefs.map(
    (def) =>
      ({
        id: def.id,
        name: `Route ${def.shortName}`,
        shortName: def.shortName,
        mode: "bus" as Mode,
        colour: def.colour,
        operator: def.operator,
        liveTracking: def.liveTracking,
        stops: def.stops,
        headwayMins: def.headwayMins,
        status: def.status,
      }) as Line
  ),
];

const railStopLines = new Map<string, string[]>();
const railStopModes = new Map<string, Set<Mode>>();
for (const line of lineDefs) {
  for (const stopId of line.stops) {
    if (!railStopLines.has(stopId)) railStopLines.set(stopId, []);
    railStopLines.get(stopId)!.push(line.id);
    if (!railStopModes.has(stopId)) railStopModes.set(stopId, new Set());
    railStopModes.get(stopId)!.add(line.mode);
  }
}

const busStopRoutes = new Map<string, string[]>();
for (const route of busRouteDefs) {
  for (const stopId of route.stops) {
    if (!busStopRoutes.has(stopId)) busStopRoutes.set(stopId, []);
    busStopRoutes.get(stopId)!.push(route.id);
  }
}

const busStopObjects: Stop[] = busStops.map((s: BusStop) => {
  const lines = busStopRoutes.get(s.id) ?? [];
  return {
    id: s.id,
    name: s.name,
    lat: s.lat,
    lng: s.lng,
    kind: "bus",
    modes: lines.length ? ["bus" as Mode] : [],
    lines,
    town: s.road ? `${s.road} · ${nearestTown(s)}` : nearestTown(s),
  };
});

export const allStops: Stop[] = [
  ...railStations.map((s) => ({
    id: s.id,
    name: s.name,
    lat: s.lat,
    lng: s.lng,
    kind: "rail" as const,
    modes: [...(railStopModes.get(s.id) ?? new Set<Mode>())],
    lines: railStopLines.get(s.id) ?? [],
    town: s.town,
    accessible: s.accessible,
  })),
  ...busStopObjects,
];

export const stopById = new Map(allStops.map((s) => [s.id, s]));
export const lineById = new Map(networkLines.map((l) => [l.id, l]));

export const railStops = allStops.filter((s) => s.kind === "rail");
export const busStopList = allStops.filter((s) => s.kind === "bus");

export function lineStops(lineId: string): Stop[] {
  const line = lineById.get(lineId);
  if (!line) return [];
  return line.stops.map((id) => stopById.get(id)).filter((s): s is Stop => Boolean(s));
}

export function linePath(lineId: string): GeoPoint[] {
  return lineStops(lineId).map((s) => ({ lat: s.lat, lng: s.lng }));
}

export function linesForStop(stopId: string): Line[] {
  const stop = stopById.get(stopId);
  if (!stop) return [];
  return stop.lines.map((id) => lineById.get(id)).filter((l): l is Line => Boolean(l));
}

export function linesThroughStopSorted(stopId: string): Line[] {
  const order: Record<Mode, number> = {
    mrt: 0, lrt: 1, monorail: 2, ktm: 3, erl: 4, ferry: 5, bus: 6, walk: 7,
  };
  return linesForStop(stopId).sort((a, b) => order[a.mode] - order[b.mode]);
}

export function routeShortName(line: Line, stopId?: string): string {
  if (line.mode !== "bus") return line.shortName;
  return stopId ? line.shortName : line.shortName;
}

/* ————————————————————————————————————————————————
   Arrival simulation
   Demo only: timetables are synthesised deterministically from the clock
   so countdowns behave realistically. Live rail lines are labelled live;
   everything else is scheduled.
   ———————————————————————————————————————————————— */

const MINUTE = 60_000;

function startOfDay(date: Date): number {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function nextInstances(patternKey: string, headwayMins: number, now: Date, count: number): number[] {
  const h = Math.max(headwayMins, 2) * MINUTE;
  const seed = (hashString(patternKey) % 997) * 1000;
  const anchor = startOfDay(now) + seed;
  const elapsed = now.getTime() - anchor;
  const first = anchor + Math.ceil(elapsed / h) * h;
  return Array.from({ length: count }, (_, i) => first + i * h);
}

export function getArrivals(stopId: string, now: Date = new Date()): Arrival[] {
  const stop = stopById.get(stopId);
  if (!stop) return [];
  const arrivals: Arrival[] = [];

  for (const line of linesForStop(stopId)) {
    const idx = line.stops.indexOf(stopId);
    const isBus = line.mode === "bus";
    const delay = line.status === "delayed" ? (isBus ? 6 : 4) : 0;
    const source: Arrival["source"] = line.liveTracking ? "live" : "scheduled";

    const directions: { destinationId: string; key: string; headway: number }[] = [];
    if (idx > 0) {
      directions.push({
        destinationId: line.stops[0],
        key: `${stopId}:${line.id}:out`,
        headway: line.headwayMins,
      });
    }
    if (idx < line.stops.length - 1) {
      directions.push({
        destinationId: line.stops[line.stops.length - 1],
        key: `${stopId}:${line.id}:in`,
        headway: line.headwayMins,
      });
    }

    for (const dir of directions) {
      const destination = stopById.get(dir.destinationId);
      if (!destination) continue;
      const instances = nextInstances(dir.key, dir.headway, now, 2);
      for (const ts of instances) {
        const expectedAt = new Date(ts + delay * MINUTE);
        const minutes = Math.max(0, Math.round((expectedAt.getTime() - now.getTime()) / MINUTE));
        arrivals.push({
          id: `${line.id}-${dir.key.replace(`${stopId}:`, "")}-${ts}`,
          stopId,
          lineId: line.id,
          routeLabel: line.shortName,
          destination: destination.name,
          mode: line.mode,
          colour: line.colour,
          operator: line.operator,
          minutes,
          expectedAt,
          source,
          delayMinutes: delay,
          status: line.status,
          vehicleId: line.liveTracking ? `${line.id.toUpperCase()}-${String(hashString(dir.key + ts) % 90 + 10)}` : undefined,
        });
      }
    }
  }

  return arrivals
    .filter((a) => a.minutes <= 75)
    .sort((a, b) => a.expectedAt.getTime() - b.expectedAt.getTime())
    .slice(0, 10);
}

/** Arrivals grouped by line, used in the stop detail panel. */
export function groupedArrivals(stopId: string, now: Date = new Date()) {
  const arrivals = getArrivals(stopId, now);
  const groups = new Map<string, Arrival[]>();
  for (const a of arrivals) {
    if (!groups.has(a.lineId)) groups.set(a.lineId, []);
    groups.get(a.lineId)!.push(a);
  }
  return [...groups.entries()].map(([lineId, list]) => ({
    line: lineById.get(lineId)!,
    arrivals: list,
  }));
}

/* ————————————————————————————————————————————————
   Simulated vehicle positions
   ———————————————————————————————————————————————— */

export interface Vehicle {
  id: string;
  lineId: string;
  lat: number;
  lng: number;
  bearing: number;
  mode: Mode;
  colour: string;
  label: string;
  destination: string;
  live: boolean;
}

const vehicleCounts: Record<string, number> = {
  kj: 5, kg: 4, py: 4, ag: 3, sp: 3, mr: 2, ktm: 2, erl: 1,
};

export function getVehicles(now: Date = new Date()): Vehicle[] {
  const vehicles: Vehicle[] = [];
  const minutes = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const hour = now.getHours();
  // Service window — no simulated vehicles overnight.
  const inService = hour >= 5 && hour < 24;

  for (const line of networkLines) {
    if (!inService) break;
    const path = linePath(line.id);
    if (path.length < 2) continue;
    const count = vehicleCounts[line.id] ?? 2;
    const cycle = line.headwayMins * count * 2;

    for (let i = 0; i < count; i++) {
      const forward = i % 2 === 0;
      const phase = ((minutes + hashString(line.id) % 60) / cycle) % 1;
      const fraction = (phase + i / count) % 1;
      const point = interpolateAlong(path, forward ? fraction : 1 - fraction);
      const destination = forward ? line.stops[line.stops.length - 1] : line.stops[0];
      vehicles.push({
        id: `${line.id}-v${i}`,
        lineId: line.id,
        lat: point.lat,
        lng: point.lng,
        bearing: point.bearing + (forward ? 0 : 180),
        mode: line.mode,
        colour: line.colour,
        label: line.shortName,
        destination: stopById.get(destination)?.name ?? "",
        live: line.liveTracking,
      });
    }
  }
  return vehicles;
}

/* ————————————————————————————————————————————————
   Proximity
   ———————————————————————————————————————————————— */

export interface NearbyStop {
  stop: Stop;
  distanceKm: number;
  walkMins: number;
}

export function nearbyStops(
  point: GeoPoint,
  opts: { radiusKm?: number; modes?: Mode[]; limit?: number; kind?: Stop["kind"] } = {}
): NearbyStop[] {
  const { radiusKm = 1.6, modes, limit = 30, kind } = opts;
  return allStops
    .map((stop) => {
      const distanceKm = haversineKm(point, stop);
      return { stop, distanceKm, walkMins: walkMinutes(distanceKm) };
    })
    .filter(
      (r) =>
        r.distanceKm <= radiusKm &&
        (!kind || r.stop.kind === kind) &&
        (!modes ||
          modes.length === 0 ||
          r.stop.modes.some((m) => modes.includes(m)))
    )
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, limit);
}

export function nearestStop(point: GeoPoint): NearbyStop | null {
  const list = nearbyStops(point, { radiusKm: 50, limit: 1 });
  return list[0] ?? null;
}

/* ————————————————————————————————————————————————
   Universal search
   ———————————————————————————————————————————————— */

export type SearchResult =
  | { type: "stop"; stop: Stop; score: number }
  | { type: "line"; line: Line; score: number }
  | { type: "place"; place: Place; score: number };

function scoreMatch(query: string, haystack: string): number {
  const q = query.toLowerCase().trim();
  const h = haystack.toLowerCase();
  if (!q) return 0;
  if (h === q) return 100;
  if (h.startsWith(q)) return 80;
  if (h.split(/\s+/).some((w) => w.startsWith(q))) return 60;
  if (h.includes(q)) return 40;
  return 0;
}

export function searchNetwork(query: string, limit = 12): SearchResult[] {
  const q = query.trim();
  if (!q) return [];
  const results: SearchResult[] = [];

  for (const stop of allStops) {
    const score = Math.max(
      scoreMatch(q, stop.name),
      scoreMatch(q, stop.town.split(" · ").pop() ?? "") * 0.7,
      (stop.lines.map((id) => scoreMatch(q, lineById.get(id)?.name ?? "")).sort((a, b) => b - a)[0] ?? 0) * 0.6
    );
    if (score > 0) results.push({ type: "stop", stop, score: score + (stop.kind === "rail" ? 4 : 0) });
  }
  for (const line of networkLines) {
    const score = Math.max(scoreMatch(q, line.name), scoreMatch(q, line.shortName) * 0.9);
    if (score > 0) results.push({ type: "line", line, score });
  }
  for (const place of places) {
    const score = Math.max(scoreMatch(q, place.name), scoreMatch(q, place.area) * 0.7);
    if (score > 0) results.push({ type: "place", place, score });
  }
  return results.sort((a, b) => b.score - a.score).slice(0, limit);
}

export const popularSearches = ["KLCC", "KL Sentral", "Bukit Bintang", "Mid Valley", "Puchong", "Kajang"];

export const allPlaces = places;

export { busRouteDefs };
