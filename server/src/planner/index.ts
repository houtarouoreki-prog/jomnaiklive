import { config, type TransportMode } from "../config.js";
import { getSupabaseAdmin } from "../supabaseAdmin.js";
import {
  addDays,
  getNetwork,
  kualaLumpurDate,
  kualaLumpurMidnight,
  type Connection,
  type Network,
} from "./network.js";
import type {
  PlanLeg,
  PlannedJourney,
  PlannerPoint,
  PlannerRequest,
  PlannerStop,
} from "./types.js";

const WALK_SPEED_MPS = 1.25;
const WALK_PENALTY_SEC = 30;
const MAX_CONNECTION_WINDOW_SEC = 6 * 3600;

interface Pred {
  kind: "origin" | "foot" | "ride";
  fromStop: string;
  stop: string;
  arrival: number;
  walkM: number;
  conn?: Connection;
}

interface Label {
  arrival: number;
  walkM: number;
}

interface Footpath {
  stopId: string;
  metres: number;
  seconds: number;
}

function haversineM(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6_371_000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

function walkSeconds(metres: number): number {
  return Math.round(metres / WALK_SPEED_MPS + WALK_PENALTY_SEC);
}

function pointOf(network: Network, stopId: string): PlannerStop | null {
  const stop = network.stops.get(stopId);
  if (!stop) return null;
  return { id: stop.id, name: stop.name, lat: stop.lat, lng: stop.lon };
}

/** Stops within walking distance, used both for access and transfers. */
function buildApi(network: Network) {
  const served = new Set<string>();
  for (const connection of network.connections) {
    served.add(connection.from);
    served.add(connection.to);
  }
  const cellSize = 0.008;
  const grid = new Map<string, string[]>();
  const key = (lat: number, lng: number) =>
    `${Math.floor(lat / cellSize)}:${Math.floor(lng / cellSize)}`;
  for (const id of served) {
    const stop = network.stops.get(id);
    if (!stop) continue;
    const k = key(stop.lat, stop.lon);
    const list = grid.get(k);
    if (list) list.push(id);
    else grid.set(k, [id]);
  }

  const footpaths = new Map<string, Footpath[]>();
  for (const id of served) {
    const stop = network.stops.get(id);
    if (!stop) continue;
    const nearby: Footpath[] = [];
    const baseLat = Math.floor(stop.lat / cellSize);
    const baseLng = Math.floor(stop.lon / cellSize);
    for (let dLat = -1; dLat <= 1; dLat += 1) {
      for (let dLng = -1; dLng <= 1; dLng += 1) {
        for (const otherId of grid.get(`${baseLat + dLat}:${baseLng + dLng}`) ?? []) {
          if (otherId === id) continue;
          const other = network.stops.get(otherId);
          if (!other) continue;
          const metres = haversineM(
            { lat: stop.lat, lng: stop.lon },
            { lat: other.lat, lng: other.lon }
          );
          if (metres > 700) continue;
          nearby.push({ stopId: otherId, metres, seconds: walkSeconds(metres) });
        }
      }
    }
    nearby.sort((a, b) => a.metres - b.metres);
    footpaths.set(id, nearby.slice(0, 6));
  }
  return { served, footpaths };
}

function accessStops(
  network: Network,
  api: ReturnType<typeof buildApi>,
  point: PlannerPoint,
  maxWalkM: number,
  modes: Set<TransportMode>
): { stopId: string; metres: number }[] {
  const candidates: { stopId: string; metres: number }[] = [];
  for (const id of api.served) {
    const stop = network.stops.get(id);
    if (!stop) continue;
    const stopModes = network.stopModes.get(id);
    if (!stopModes || ![...stopModes].some((mode) => modes.has(mode))) continue;
    const metres = haversineM(point, { lat: stop.lat, lng: stop.lon });
    if (metres <= maxWalkM) candidates.push({ stopId: id, metres });
  }
  candidates.sort((a, b) => a.metres - b.metres);
  return candidates.slice(0, 8);
}

function binarySearchStart(connections: Connection[], time: number): number {
  let low = 0;
  let high = connections.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    if (connections[mid].dep < time) low = mid + 1;
    else high = mid;
  }
  return low;
}

interface RunOptions {
  start: number;
  maxTransfers: number;
  modes: Set<TransportMode>;
  maxWalkM: number;
  bannedRoutes: Set<string>;
  /**
   * Only board at a stop reachable on foot from the origin. One scan can
   * otherwise chain trips, so this is what actually models a no-transfer trip.
   */
  directOnly?: boolean;
}

interface RawResult {
  destinationStop: string | null;
  finalWalkM: number;
  preds: Map<string, Pred>;
  label: Label | null;
}

function runCsa(
  network: Network,
  api: ReturnType<typeof buildApi>,
  origin: PlannerPoint,
  destination: PlannerPoint,
  options: RunOptions
): RawResult {
  const originStops = accessStops(network, api, origin, options.maxWalkM, options.modes);
  const destStops = accessStops(network, api, destination, options.maxWalkM, options.modes);

  const preds = new Map<string, Pred>();
  let current = new Map<string, Label>();
  for (const candidate of originStops) {
    const arrival = options.start + walkSeconds(candidate.metres);
    const existing = current.get(candidate.stopId);
    if (existing && existing.arrival <= arrival) continue;
    current.set(candidate.stopId, { arrival, walkM: candidate.metres });
    preds.set(candidate.stopId, {
      kind: "origin",
      fromStop: candidate.stopId,
      stop: candidate.stopId,
      arrival,
      walkM: candidate.metres,
    });
  }

  const from = binarySearchStart(network.connections, options.start);
  const limit = network.connections.length;
  const windowEnd = options.start + MAX_CONNECTION_WINDOW_SEC;

  if (options.directOnly) {
    // Board any trip that serves a stop reachable on foot from the origin and
    // stay on it. A normal scan can chain trips within one round, so this is
    // the only way to model a true no-transfer option.
    const access = new Map(current);
    const activeTrips = new Set<string>();
    for (let index = from; index < limit; index += 1) {
      const conn = network.connections[index];
      if (conn.dep > windowEnd) break;
      const route = network.routes.get(conn.routeId);
      const modeAllowed = route ? options.modes.has(route.mode as TransportMode) : false;
      if (!modeAllowed || options.bannedRoutes.has(conn.routeId)) continue;
      if (!activeTrips.has(conn.trip)) {
        const board = access.get(conn.from);
        if (!board || board.arrival > conn.dep) continue;
        activeTrips.add(conn.trip);
      }
      const existing = current.get(conn.to);
      if (existing && existing.arrival <= conn.arr) continue;
      current.set(conn.to, {
        arrival: conn.arr,
        walkM: access.get(conn.from)?.walkM ?? 0,
      });
      preds.set(conn.to, {
        kind: "ride",
        fromStop: conn.from,
        stop: conn.to,
        arrival: conn.arr,
        walkM: 0,
        conn,
      });
    }
  } else {
    for (let round = 0; round <= options.maxTransfers; round += 1) {
      const scanBest = new Map(current);
      let onboard: string | null = null;

      for (let index = from; index < limit; index += 1) {
        const conn = network.connections[index];
        if (conn.dep > windowEnd) break;
        const route = network.routes.get(conn.routeId);
        // Respect the requested modes while riding too, not only when choosing
        // the first/last stop. Otherwise an "LRT only" search could silently
        // continue on a bus after the first rail leg.
        const modeAllowed = route
          ? options.modes.has(route.mode as TransportMode)
          : false;
        if (!modeAllowed || options.bannedRoutes.has(conn.routeId)) {
          if (onboard === conn.trip) onboard = null;
          continue;
        }

        if (onboard === conn.trip) {
          const existing = scanBest.get(conn.to);
          if (!existing || conn.arr < existing.arrival) {
            const previous = scanBest.get(conn.from);
            scanBest.set(conn.to, {
              arrival: conn.arr,
              walkM: previous?.walkM ?? 0,
            });
            preds.set(conn.to, {
              kind: "ride",
              fromStop: conn.from,
              stop: conn.to,
              arrival: conn.arr,
              walkM: 0,
              conn,
            });
          }
          continue;
        }

        // Use this scan's best arrival, not only the previous round's. A trip
        // calls at intermediate stops, so a rider who boarded it earlier in the
        // same scan must be able to stay on it; checking scanPrev dropped every
        // connection after an interchange and made the far side of a line
        // unreachable.
        const label = scanBest.get(conn.from);
        if (!label || label.arrival > conn.dep) continue;
        onboard = conn.trip;
        const existing = scanBest.get(conn.to);
        if (!existing || conn.arr < existing.arrival) {
          scanBest.set(conn.to, { arrival: conn.arr, walkM: label.walkM });
          preds.set(conn.to, {
            kind: "ride",
            fromStop: conn.from,
            stop: conn.to,
            arrival: conn.arr,
            walkM: 0,
            conn,
          });
        }
      }

      // Walking transfers between rounds (one interchange per round).
      for (const [stopId, label] of [...scanBest]) {
        const candidates = api.footpaths.get(stopId) ?? [];
        for (const path of candidates) {
          const arrival = label.arrival + path.seconds;
          const existing = scanBest.get(path.stopId);
          if (existing && existing.arrival <= arrival) continue;
          scanBest.set(path.stopId, {
            arrival,
            walkM: label.walkM + path.metres,
          });
          preds.set(path.stopId, {
            kind: "foot",
            fromStop: stopId,
            stop: path.stopId,
            arrival,
            walkM: path.metres,
          });
        }
      }

      current = scanBest;
    }
  }

  let best: RawResult = {
    destinationStop: null,
    finalWalkM: 0,
    preds,
    label: null,
  };
  for (const candidate of destStops) {
    const label = current.get(candidate.stopId);
    if (!label) continue;
    const total = label.arrival + walkSeconds(candidate.metres);
    if (!best.label || !best.destinationStop || total < best.label.arrival) {
      // Store the destination-walk-adjusted arrival separately below.
      best = {
        destinationStop: candidate.stopId,
        finalWalkM: candidate.metres,
        preds,
        label: { arrival: total, walkM: label.walkM + candidate.metres },
      };
    }
  }
  return best;
}

/**
 * Consecutive footpath hops between nearby stops are one walk for the rider.
 * Collapse them so the timeline shows "Walk 4 min" instead of three
 * one-minute walks in a row.
 */
function mergeWalkLegs(legs: PlanLeg[]): PlanLeg[] {
  const merged: PlanLeg[] = [];
  for (const leg of legs) {
    const previous = merged.at(-1);
    if (leg.mode === "walk" && previous?.mode === "walk") {
      previous.to = leg.to;
      previous.arrival = leg.arrival;
      previous.minutes = Math.max(
        1,
        Math.round(
          (new Date(leg.arrival).getTime() -
            new Date(previous.departure).getTime()) /
            60_000
        )
      );
      previous.walkM = Math.round(previous.walkM + leg.walkM);
      previous.shape = [...previous.shape, ...leg.shape.slice(1)];
      continue;
    }
    merged.push({ ...leg });
  }
  return merged;
}

function reconstruct(
  network: Network,
  result: RawResult,
  origin: PlannerPoint,
  destination: PlannerPoint,
  start: number
): PlannedJourney | null {
  if (!result.destinationStop || !result.label) return null;

  const steps: { fromStop: string; stop: string; pred: Pred }[] = [];
  let cursor = result.destinationStop;
  const guard = new Set<string>();
  for (let i = 0; i < 200; i += 1) {
    const pred = result.preds.get(cursor);
    if (!pred || pred.kind === "origin" || guard.has(cursor)) break;
    guard.add(cursor);
    steps.unshift({ fromStop: pred.fromStop, stop: cursor, pred });
    cursor = pred.fromStop;
  }
  const originStop = cursor;
  const originLabel = result.preds.get(originStop);
  const originWalkM = originLabel?.walkM ?? 0;

  const legs: PlanLeg[] = [];
  const stopPoint = (stopId: string) => pointOf(network, stopId);

  const originPoint = stopPoint(originStop);
  let cursorTime = start;
  if (originPoint && originWalkM > 10) {
    const seconds = walkSeconds(originWalkM);
    legs.push({
      mode: "walk",
      colour: "#71808A",
      routeLabel: "Walk",
      from: { ...originPoint, name: origin.name || originPoint.name },
      to: originPoint,
      departure: new Date(cursorTime * 1000).toISOString(),
      arrival: new Date((cursorTime + seconds) * 1000).toISOString(),
      minutes: Math.max(1, Math.round(seconds / 60)),
      stops: [],
      walkM: Math.round(originWalkM),
      shape: [
        [origin.lat, origin.lng],
        [originPoint.lat, originPoint.lng],
      ],
    });
    cursorTime += seconds;
  }

  let activeTransit: PlanLeg | null = null;
  for (const step of steps) {
    const pred = step.pred;
    if (pred.kind === "foot") {
      if (activeTransit) {
        legs.push(activeTransit);
        activeTransit = null;
      }
      const fromPoint = stopPoint(step.fromStop);
      const toPoint = stopPoint(step.stop);
      if (!fromPoint || !toPoint) continue;
      legs.push({
        mode: "walk",
        colour: "#71808A",
        routeLabel: "Walk",
        from: fromPoint,
        to: toPoint,
        departure: new Date((pred.arrival - pred.walkM / WALK_SPEED_MPS) * 1000).toISOString(),
        arrival: new Date(pred.arrival * 1000).toISOString(),
        minutes: Math.max(1, Math.round(walkSeconds(pred.walkM) / 60)),
        stops: [],
        walkM: Math.round(pred.walkM),
        shape: [
          [fromPoint.lat, fromPoint.lng],
          [toPoint.lat, toPoint.lng],
        ],
      });
      continue;
    }

    const conn = pred.conn;
    if (!conn) continue;
    const route = network.routes.get(conn.routeId);
    const fromPoint = stopPoint(conn.from);
    const toPoint = stopPoint(conn.to);
    if (!route || !fromPoint || !toPoint) continue;
    const operator = network.operators.get(route.operator_id);
    const mode = route.mode as TransportMode;

    if (activeTransit && activeTransit.routeId === conn.routeId && activeTransit.stops.at(-1)?.id === conn.from) {
      activeTransit.to = toPoint;
      activeTransit.arrival = new Date(conn.arr * 1000).toISOString();
      activeTransit.minutes = Math.max(
        1,
        Math.round((conn.arr - new Date(activeTransit.departure).getTime() / 1000) / 60)
      );
      activeTransit.stops.push(toPoint);
      activeTransit.shape.push([toPoint.lat, toPoint.lng]);
      continue;
    }

    if (activeTransit) legs.push(activeTransit);
    activeTransit = {
      mode,
      routeId: conn.routeId,
      routeLabel: route.short_name?.trim() || route.long_name?.trim() || route.id,
      routeName: route.long_name,
      colour: route.colour,
      operator: operator?.name ?? operator?.short_name,
      headsign: network.tripHeadsign.get(conn.trip.split("@")[0]),
      tripId: conn.trip,
      from: fromPoint,
      to: toPoint,
      departure: new Date(conn.dep * 1000).toISOString(),
      arrival: new Date(conn.arr * 1000).toISOString(),
      minutes: Math.max(1, Math.round((conn.arr - conn.dep) / 60)),
      stops: [toPoint],
      walkM: 0,
      shape: [
        [fromPoint.lat, fromPoint.lng],
        [toPoint.lat, toPoint.lng],
      ],
    };
  }
  if (activeTransit) legs.push(activeTransit);

  const lastStop = result.destinationStop ? stopPoint(result.destinationStop) : null;
  const finalPoint = lastStop;
  let arrivalTime = result.label.arrival;
  if (finalPoint && result.finalWalkM > 10) {
    const seconds = walkSeconds(result.finalWalkM);
    const departure = arrivalTime - seconds;
    legs.push({
      mode: "walk",
      routeLabel: "Walk",
      colour: "#71808A",
      from: finalPoint,
      to: {
        id: "destination",
        name: destination.name || "Destination",
        lat: destination.lat,
        lng: destination.lng,
      },
      departure: new Date(departure * 1000).toISOString(),
      arrival: new Date(arrivalTime * 1000).toISOString(),
      minutes: Math.max(1, Math.round(seconds / 60)),
      stops: [],
      walkM: Math.round(result.finalWalkM),
      shape: [
        [finalPoint.lat, finalPoint.lng],
        [destination.lat, destination.lng],
      ],
    });
  }

  const rides = legs.filter((leg) => leg.mode !== "walk");
  if (!rides.length && legs.length === 0) return null;
  const mergedLegs = mergeWalkLegs(legs);
  const walkM = mergedLegs.reduce((sum, leg) => sum + leg.walkM, 0);
  const signature = mergedLegs
    .map((leg) => (leg.routeId ? `${leg.routeId}:${leg.from.id}>${leg.to.id}` : "walk"))
    .join("|");

  return {
    id: signature.slice(0, 120) + `@${start}`,
    departure: new Date(start * 1000).toISOString(),
    arrival: new Date(arrivalTime * 1000).toISOString(),
    durationMins: Math.max(1, Math.round((arrivalTime - start) / 60)),
    transfers: Math.max(0, rides.length - 1),
    walkM: Math.round(walkM),
    legs: mergedLegs,
    source: "gtfs-static",
    hasRealtime: false,
  };
}

function signatureOf(journey: PlannedJourney): string {
  return journey.legs
    .map((leg) => (leg.routeId ? `${leg.routeId}:${leg.from.id}>${leg.to.id}` : "walk"))
    .join("|");
}

function planAt(
  network: Network,
  api: ReturnType<typeof buildApi>,
  request: PlannerRequest,
  startSeconds: number,
  modes: Set<TransportMode>,
  maxWalkM: number
): PlannedJourney[] {
  const results: PlannedJourney[] = [];
  const run = (
    banned: Set<string>,
    overrides: { maxTransfers?: number; directOnly?: boolean } = {}
  ) => {
    const result = runCsa(network, api, request.origin, request.destination, {
      start: startSeconds,
      maxTransfers: overrides.maxTransfers ?? config.plannerMaxTransfers,
      modes,
      maxWalkM,
      bannedRoutes: banned,
      directOnly: overrides.directOnly,
    });
    return reconstruct(network, result, request.origin, request.destination, startSeconds);
  };

  // One extra transfer is not worth a one-minute saving. Rank (and compare
  // alternatives) on a small transfer penalty so the direct train wins when
  // it is essentially as fast.
  const score = (journey: PlannedJourney) =>
    journey.durationMins + journey.transfers * 6;

  const primary = run(new Set());
  let direct: PlannedJourney | null = null;
  if (primary) {
    results.push(primary);
    // Surface a genuinely different corridor where the network allows one.
    const usedRoutes = new Set(
      primary.legs.flatMap((leg) => (leg.routeId ? [leg.routeId] : []))
    );
    if (usedRoutes.size) {
      const banned = new Set(usedRoutes);
      const alternative = run(banned);
      if (
        alternative &&
        signatureOf(alternative) !== signatureOf(primary) &&
        // A different corridor is useful only if it is still competitive.
        // Previously a 90-minute, five-transfer chain could sneak in beside a
        // 40-minute journey; +60 minutes was far too generous.
        score(alternative) <= score(primary) + 15
      ) {
        results.push(alternative);
      }
    }
    // The banned-route alternative can never be the direct trip (it bans the
    // very line the direct trip uses), so look for one explicitly.
    if (primary.transfers > 0) {
      direct = run(new Set(), { directOnly: true });
      if (
        direct &&
        signatureOf(direct) !== signatureOf(primary) &&
        direct.durationMins <= primary.durationMins + 30
      ) {
        results.push(direct);
      } else {
        direct = null;
      }
    }
  }

  const seen = new Set<string>();
  return results
    .filter((journey) => {
      const signature = signatureOf(journey);
      if (seen.has(signature)) return false;
      seen.add(signature);
      return true;
    })
    // A direct trip that is just as fast makes a multi-transfer option noise.
    .filter(
      (journey) =>
        !direct ||
        signatureOf(journey) === signatureOf(direct) ||
        journey.durationMins < direct.durationMins
    )
    .sort((a, b) => score(a) - score(b) || a.durationMins - b.durationMins)
    .slice(0, 3);
}

function uniqueSorted(journeys: PlannedJourney[]): PlannedJourney[] {
  const seen = new Set<string>();
  return journeys
    .filter((journey) => {
      const signature = signatureOf(journey);
      if (seen.has(signature)) return false;
      seen.add(signature);
      return true;
    })
    .sort((a, b) => new Date(a.arrival).getTime() - new Date(b.arrival).getTime())
    .slice(0, 3);
}

/**
 * Real route geometry for planner legs.
 *
 * The planner output used to contain a straight line between the boarding and
 * alighting stops, which reads as a wrong route on the map. Each leg knows its
 * GTFS trip, so we can load that trip's shape once, slice the section between
 * the two stops and draw the actual alignment.
 */
const tripShapeCache = new Map<string, string | null>();
const shapePointsCache = new Map<string, [number, number][] | null>();
const SHAPE_CACHE_LIMIT = 60;
const SHAPE_PAGE = 1000;

function cacheShape<T>(cache: Map<string, T>, key: string, value: T) {
  cache.set(key, value);
  if (cache.size > SHAPE_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

async function shapeIdForTrip(tripId: string): Promise<string | null> {
  // Frequency-based trips carry a "@<offset>" suffix that is not part of the
  // stored GTFS trip id.
  const baseTripId = tripId.split("@")[0];
  const cached = tripShapeCache.get(baseTripId);
  if (cached !== undefined) return cached;
  const { data, error } = await getSupabaseAdmin()
    .from("trips")
    .select("shape_id")
    .eq("id", baseTripId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  const shapeId = (data as { shape_id?: string | null } | null)?.shape_id ?? null;
  cacheShape(tripShapeCache, baseTripId, shapeId);
  return shapeId;
}

async function shapePoints(shapeId: string): Promise<[number, number][] | null> {
  const cached = shapePointsCache.get(shapeId);
  if (cached !== undefined) return cached;
  const points: [number, number][] = [];
  for (let offset = 0; offset < 60_000; offset += SHAPE_PAGE) {
    const { data, error } = await getSupabaseAdmin()
      .from("shapes")
      .select("lat,lon")
      .eq("shape_id", shapeId)
      .order("seq", { ascending: true })
      .range(offset, offset + SHAPE_PAGE - 1);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as { lat: number; lon: number }[];
    for (const row of rows) {
      if (Number.isFinite(row.lat) && Number.isFinite(row.lon)) points.push([row.lat, row.lon]);
    }
    if (rows.length < SHAPE_PAGE) break;
  }
  const result = points.length >= 2 ? points : null;
  cacheShape(shapePointsCache, shapeId, result);
  return result;
}

function nearestIndex(points: [number, number][], target: { lat: number; lng: number }) {
  let best = -1;
  let bestDistance = Number.POSITIVE_INFINITY;
  points.forEach(([lat, lng], index) => {
    const distance = haversineM({ lat, lng }, target);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = index;
    }
  });
  return { index: best, distance: bestDistance };
}

function sliceShape(
  points: [number, number][],
  from: { lat: number; lng: number },
  to: { lat: number; lng: number }
): [number, number][] | null {
  const start = nearestIndex(points, from);
  const end = nearestIndex(points, to);
  // A shape that never comes near the stops is the wrong alignment.
  if (start.index < 0 || end.index < 0 || start.distance > 800 || end.distance > 800) {
    return null;
  }
  if (start.index === end.index) return null;
  const slice =
    start.index < end.index
      ? points.slice(start.index, end.index + 1)
      : points.slice(end.index, start.index + 1).reverse();
  return slice.length >= 2 ? slice : null;
}

async function enrichJourneyShapes(journeys: PlannedJourney[]): Promise<void> {
  const legs = journeys
    .flatMap((journey) => journey.legs)
    .filter((leg) => leg.tripId && leg.mode !== "walk");
  await Promise.all(
    legs.map(async (leg) => {
      try {
        const shapeId = await shapeIdForTrip(leg.tripId as string);
        if (!shapeId) return;
        const points = await shapePoints(shapeId);
        if (!points) return;
        const sliced = sliceShape(points, leg.from, leg.to);
        if (sliced) leg.shape = sliced;
      } catch {
        // Keep the straight-line fallback rather than failing the journey.
      }
    })
  );
}

export async function planJourneys(request: PlannerRequest) {
  const departure = new Date(request.departure);
  if (Number.isNaN(departure.getTime())) {
    throw new Error("A valid departure time is required.");
  }
  const modes = new Set<TransportMode>(
    (request.modes?.length
      ? request.modes
      : (["mrt", "lrt", "monorail", "ktm", "erl", "bus"] as TransportMode[])
    ).filter((mode) => mode !== "walk")
  );
  if (!modes.size) throw new Error("Select at least one transport mode.");
  const maxWalkM = Math.min(Math.max(request.maxWalkM ?? config.plannerMaxWalkM, 200), 3000);
  const anchor = kualaLumpurDate(departure);
  const localHour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Kuala_Lumpur",
      hour: "2-digit",
      hour12: false,
    }).format(departure)
  );
  const serviceDates = [addDays(anchor, -1), anchor];
  if (localHour >= 20 || localHour <= 4) serviceDates.push(addDays(anchor, 1));
  const network = await getNetwork(anchor, serviceDates);
  const api = buildApi(network);

  const startSeconds = Math.floor(departure.getTime() / 1000);
  const generatedAt = new Date().toISOString();
  const meta = {
    generatedAt,
    request: {
      departure: departure.toISOString(),
      arriveBy: Boolean(request.arriveBy),
      modes: [...modes],
      maxWalkM,
    },
    stopsConsidered: api.served.size,
  };

  if (!request.arriveBy) {
    const journeys = planAt(network, api, request, startSeconds, modes, maxWalkM);
    await enrichJourneyShapes(journeys);
    return {
      journeys,
      meta,
      message: journeys.length
        ? undefined
        : "No scheduled journey connects these places with the selected modes. Try enabling more modes, a longer walk or a nearby stop.",
    };
  }

  // Arrive-by: plan progressively earlier departures and keep the latest
  // options that still arrive by the requested time.
  const target = startSeconds;
  const earliest = target - 4 * 3600;
  const collected: PlannedJourney[] = [];
  for (let candidate = target - 20 * 60; candidate >= earliest; candidate -= 15 * 60) {
    const options = planAt(network, api, request, candidate, modes, maxWalkM);
    const onTime = options.filter(
      (journey) => new Date(journey.arrival).getTime() / 1000 <= target + 30
    );
    if (onTime.length) {
      collected.push(...onTime);
      if (collected.length >= 3) break;
    }
  }
  const journeys = uniqueSorted(collected);
  await enrichJourneyShapes(journeys);
  return {
    journeys,
    meta,
    message: journeys.length
      ? undefined
      : "No journey arrives by that time. Try a later arrival time or more transport modes.",
  };
}

export function plannerDatesFor(departure: Date): string[] {
  const anchor = kualaLumpurDate(departure);
  return [addDays(anchor, -1), anchor, addDays(anchor, 1)];
}

export { kualaLumpurDate, kualaLumpurMidnight };
