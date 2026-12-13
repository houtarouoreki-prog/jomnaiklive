import { haversineKm, walkMinutes, WALK_KMH } from "./geo";
import { allStops, lineById, networkLines, stopById } from "./transport";
import type { GeoPoint, Journey, JourneyLeg, Line, Mode, Stop } from "./types";

export interface JourneyEndpoint extends GeoPoint {
  name: string;
  stopId?: string;
}

export interface PlanRequest {
  origin: JourneyEndpoint;
  destination: JourneyEndpoint;
  departure: Date;
  modes: Mode[];
  maxWalkKm?: number;
}

const RIDE_KMH: Record<Mode, number> = {
  mrt: 38,
  lrt: 32,
  monorail: 24,
  ktm: 45,
  erl: 85,
  ferry: 20,
  bus: 17,
  walk: WALK_KMH,
};

const DWELL_SEC: Record<Mode, number> = {
  mrt: 35,
  lrt: 35,
  monorail: 30,
  ktm: 40,
  erl: 60,
  ferry: 120,
  bus: 45,
  walk: 0,
};

const TRANSFER_SEC = 180;
const BOARD_BUFFER_SEC = 45;

function rideSeconds(line: Line, a: Stop, b: Stop): number {
  const km = haversineKm(a, b);
  const travel = (km / RIDE_KMH[line.mode]) * 3600;
  return Math.round(travel + DWELL_SEC[line.mode]);
}

function waitSeconds(line: Line): number {
  return Math.round(line.headwayMins * 30 + BOARD_BUFFER_SEC);
}

function walkSeconds(km: number): number {
  return Math.round((km / WALK_KMH) * 3600);
}

/** Stops within walking transfer range, keyed by stop id. */
const walkNeighbours = new Map<string, { stop: Stop; km: number }[]>();
for (const stop of allStops) {
  const list: { stop: Stop; km: number }[] = [];
  for (const other of allStops) {
    if (other.id === stop.id) continue;
    const km = haversineKm(stop, other);
    if (km <= 0.85) list.push({ stop: other, km });
  }
  walkNeighbours.set(stop.id, list);
}

interface Edge {
  key: string;
  seconds: number;
  wait: number;
  walkKm: number;
  kind: "ride" | "walk" | "board" | "alight";
  lineId?: string;
}

function stateKey(stopId: string, lineId: string) {
  return `${stopId}::${lineId}`;
}

function parseKey(key: string): [string, string] {
  const idx = key.lastIndexOf("::");
  return [key.slice(0, idx), key.slice(idx + 2)];
}

function neighbourState(stopId: string, lineId: string): Edge[] {
  const edges: Edge[] = [];
  const line = lineId === "walk" ? undefined : lineById.get(lineId);
  const stop = stopById.get(stopId);
  if (!stop) return edges;

  if (line) {
    const idx = line.stops.indexOf(stopId);
    const adj = [line.stops[idx - 1], line.stops[idx + 1]].filter(Boolean);
    for (const nextId of adj) {
      const nextStop = stopById.get(nextId);
      if (!nextStop) continue;
      edges.push({
        key: stateKey(nextId, lineId),
        seconds: rideSeconds(line, stop, nextStop),
        wait: 0,
        walkKm: 0,
        kind: "ride",
        lineId,
      });
    }
  }

  // Board a line from this stop.
  for (const candidate of networkLines) {
    if (candidate.id === lineId) continue;
    if (!stop.lines.includes(candidate.id)) continue;
    if (line) {
      // Changing lines: transfer penalty + wait for next service.
      edges.push({
        key: stateKey(stopId, candidate.id),
        seconds: TRANSFER_SEC + waitSeconds(candidate),
        wait: waitSeconds(candidate),
        walkKm: 0,
        kind: "board",
        lineId: candidate.id,
      });
    } else {
      edges.push({
        key: stateKey(stopId, candidate.id),
        seconds: waitSeconds(candidate),
        wait: waitSeconds(candidate),
        walkKm: 0,
        kind: "board",
        lineId: candidate.id,
      });
    }
  }

  // Walk to a nearby stop.
  if (line) {
    for (const { stop: other, km } of walkNeighbours.get(stopId) ?? []) {
      edges.push({
        key: stateKey(other.id, "walk"),
        seconds: walkSeconds(km),
        wait: 0,
        walkKm: km,
        kind: "walk",
      });
    }
  }

  return edges;
}

function lowestFare(lines: Line[], distanceKm: number, modes: Mode[]): number | undefined {
  if (lines.length === 0) return undefined;
  if (modes.includes("bus") && lines.some((l) => l.mode === "bus")) {
    // Cashless flat fare assumption for Rapid KL bus.
    return 1.0 + Math.max(0, lines.filter((l) => l.mode === "bus").length - 1) * 1.0;
  }
  if (lines.some((l) => l.mode === "erl")) return 55;
  const base = 0.9 + distanceKm * 0.12;
  return Math.min(7.5, Math.max(1.2, Math.round(base * 10) / 10));
}

function buildJourney(
  statePath: { stopId: string; lineId: string }[],
  meta: Map<string, Edge>,
  request: PlanRequest,
  originLegKm: number,
  destinationLegKm: number,
  lineDistanceKm: number
): Journey {
  const legs: JourneyLeg[] = [];
  let t = new Date(request.departure);

  const firstStop = stopById.get(statePath[0].stopId);
  if (firstStop && originLegKm > 0.02) {
    const mins = walkMinutes(originLegKm);
    legs.push({
      mode: "walk",
      routeLabel: "Walk",
      colour: "#71808A",
      from: { id: "origin", name: request.origin.name, lat: request.origin.lat, lng: request.origin.lng },
      to: { id: firstStop.id, name: firstStop.name, lat: firstStop.lat, lng: firstStop.lng },
      departure: new Date(t),
      arrival: new Date(t.getTime() + mins * 60_000),
      minutes: mins,
      stops: [],
      distanceKm: originLegKm,
    });
    t = new Date(t.getTime() + mins * 60_000);
  }

  let currentRide: JourneyLeg | null = null;

  // Wait on the platform before the first service.
  const firstLine = statePath[0]?.lineId !== "walk" ? lineById.get(statePath[0]?.lineId) : undefined;
  if (firstLine) t = new Date(t.getTime() + waitSeconds(firstLine) * 1000);

  for (let i = 0; i < statePath.length; i++) {
    const state = statePath[i];
    const stop = stopById.get(state.stopId);
    if (!stop) continue;
    if (i === 0) continue;

    const edge = meta.get(`${statePath[i - 1].stopId}::${statePath[i - 1].lineId}->${state.stopId}::${state.lineId}`);
    const prevStop = stopById.get(statePath[i - 1].stopId);
    if (!edge || !prevStop) continue;

    if (edge.kind === "walk") {
      if (currentRide) {
        legs.push(currentRide);
        currentRide = null;
      }
      const mins = walkMinutes(edge.walkKm);
      legs.push({
        mode: "walk",
        routeLabel: "Walk",
        colour: "#71808A",
        from: { id: prevStop.id, name: prevStop.name, lat: prevStop.lat, lng: prevStop.lng },
        to: { id: stop.id, name: stop.name, lat: stop.lat, lng: stop.lng },
        departure: new Date(t),
        arrival: new Date(t.getTime() + mins * 60_000),
        minutes: mins,
        stops: [],
        distanceKm: edge.walkKm,
      });
      t = new Date(t.getTime() + mins * 60_000);
      continue;
    }

    // Wait time happens before riding or boarding. On a transfer, the
    // edge also carries the interchange walking penalty.
    if (edge.wait > 0) t = new Date(t.getTime() + edge.wait * 1000);
    if (edge.kind === "board" && edge.seconds > edge.wait) {
      t = new Date(t.getTime() + (edge.seconds - edge.wait) * 1000);
    }

    if (edge.kind === "ride" && edge.lineId) {
      const line = lineById.get(edge.lineId);
      if (!line) continue;
      if (currentRide && currentRide.lineId === line.id) {
        currentRide.stops.push({ id: stop.id, name: stop.name });
        currentRide.arrival = new Date(t.getTime() + edge.seconds * 1000);
        currentRide.minutes += Math.round(edge.seconds / 60);
        currentRide.distanceKm += haversineKm(prevStop, stop);
        t = new Date(t.getTime() + edge.seconds * 1000);
      } else {
        if (currentRide) legs.push(currentRide);
        currentRide = {
          mode: line.mode,
          lineId: line.id,
          routeLabel: line.shortName,
          colour: line.colour,
          from: { id: prevStop.id, name: prevStop.name, lat: prevStop.lat, lng: prevStop.lng },
          to: { id: stop.id, name: stop.name, lat: stop.lat, lng: stop.lng },
          departure: new Date(t),
          arrival: new Date(t.getTime() + edge.seconds * 1000),
          minutes: Math.max(1, Math.round(edge.seconds / 60)),
          stops: [{ id: stop.id, name: stop.name }],
          distanceKm: haversineKm(prevStop, stop),
        };
        t = new Date(t.getTime() + edge.seconds * 1000);
      }
    }
  }
  if (currentRide) legs.push(currentRide);

  const lastStop = stopById.get(statePath[statePath.length - 1].stopId);
  if (lastStop && destinationLegKm > 0.02) {
    const mins = walkMinutes(destinationLegKm);
    legs.push({
      mode: "walk",
      routeLabel: "Walk",
      colour: "#71808A",
      from: { id: lastStop.id, name: lastStop.name, lat: lastStop.lat, lng: lastStop.lng },
      to: {
        id: "destination",
        name: request.destination.name,
        lat: request.destination.lat,
        lng: request.destination.lng,
      },
      departure: new Date(t),
      arrival: new Date(t.getTime() + mins * 60_000),
      minutes: mins,
      stops: [],
      distanceKm: destinationLegKm,
    });
    t = new Date(t.getTime() + mins * 60_000);
  }

  const durationMins = Math.max(1, Math.round((t.getTime() - request.departure.getTime()) / 60_000));
  const rideLines = legs
    .filter((l) => l.mode !== "walk" && l.lineId)
    .map((l) => lineById.get(l.lineId!)!)
    .filter(Boolean);
  const uniqueRides = rideLines.filter((l, i) => i === 0 || rideLines[i - 1].id !== l.id);
  const fare = lowestFare(uniqueRides, lineDistanceKm, request.modes);

  return {
    id: `${uniqueRides.map((l) => l.id).join("-") || "walk"}-${request.departure.getTime()}-${legs.length}`,
    legs,
    departure: new Date(request.departure),
    arrival: t,
    durationMins,
    transfers: Math.max(0, uniqueRides.length - 1),
    walkKm: legs.filter((l) => l.mode === "walk").reduce((sum, l) => sum + l.distanceKm, 0),
    fareEstimate: fare,
    fareReliable: uniqueRides.every((l) => ["kj", "kg", "py", "ag", "sp", "mr"].includes(l.id)),
  };
}

function directWalk(request: PlanRequest): Journey | null {
  const km = haversineKm(request.origin, request.destination);
  if (km > 2.6) return null;
  const mins = walkMinutes(km);
  const arrival = new Date(request.departure.getTime() + mins * 60_000);
  return {
    id: `walk-${request.departure.getTime()}`,
    legs: [
      {
        mode: "walk",
        routeLabel: "Walk",
        colour: "#71808A",
        from: { id: "origin", name: request.origin.name, lat: request.origin.lat, lng: request.origin.lng },
        to: {
          id: "destination",
          name: request.destination.name,
          lat: request.destination.lat,
          lng: request.destination.lng,
        },
        departure: new Date(request.departure),
        arrival,
        minutes: mins,
        stops: [],
        distanceKm: km,
      },
    ],
    departure: new Date(request.departure),
    arrival,
    durationMins: mins,
    transfers: 0,
    walkKm: km,
    fareEstimate: 0,
    fareReliable: true,
  };
}

function runDijkstra(request: PlanRequest, transferPenalty: number, bannedLines: Set<string>) {
  const enabledLines = networkLines.filter(
    (line) => request.modes.includes(line.mode) && !bannedLines.has(line.id)
  );
  const enabledIds = new Set(enabledLines.map((l) => l.id));

  const originCandidates = allStops
    .map((stop) => ({ stop, km: haversineKm(request.origin, stop) }))
    .filter((c) => c.km <= (request.maxWalkKm ?? 1.4))
    .sort((a, b) => a.km - b.km)
    .slice(0, 10);

  if (!originCandidates.length) {
    const nearest = allStops
      .map((stop) => ({ stop, km: haversineKm(request.origin, stop) }))
      .sort((a, b) => a.km - b.km)[0];
    if (nearest) originCandidates.push(nearest);
  }

  const destinationCandidates = allStops
    .map((stop) => ({ stop, km: haversineKm(request.destination, stop) }))
    .filter((c) => c.km <= (request.maxWalkKm ?? 1.4))
    .sort((a, b) => a.km - b.km)
    .slice(0, 10);

  if (!destinationCandidates.length) {
    const nearest = allStops
      .map((stop) => ({ stop, km: haversineKm(request.destination, stop) }))
      .sort((a, b) => a.km - b.km)[0];
    if (nearest) destinationCandidates.push(nearest);
  }

  const destinationById = new Map(destinationCandidates.map((c) => [c.stop.id, c.km]));

  const dist = new Map<string, number>();
  const prev = new Map<string, string>();
  const meta = new Map<string, Edge>();
  const queue: { key: string; cost: number }[] = [];

  for (const candidate of originCandidates) {
    // Start waiting at the stop; boarding cost is added when selecting a line.
    const cost = walkSeconds(candidate.km);
    for (const line of enabledLines) {
      if (!candidate.stop.lines.includes(line.id)) continue;
      const key = stateKey(candidate.stop.id, line.id);
      const withWait = cost + waitSeconds(line);
      if (withWait < (dist.get(key) ?? Infinity)) {
        dist.set(key, withWait);
        queue.push({ key, cost: withWait });
        meta.set(`start->${key}`, {
          key,
          seconds: waitSeconds(line),
          wait: waitSeconds(line),
          walkKm: candidate.km,
          kind: "board",
          lineId: line.id,
        });
      }
    }
  }

  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const current = queue.shift()!;
    if (current.cost > (dist.get(current.key) ?? Infinity)) continue;
    const [stopId, lineId] = parseKey(current.key);
    if (lineId !== "walk" && !enabledIds.has(lineId)) continue;

    for (const edge of neighbourState(stopId, lineId)) {
      if (edge.lineId && edge.kind !== "walk" && !enabledIds.has(edge.lineId)) continue;
      let cost = current.cost + edge.seconds;
      // Changing services costs a transfer penalty; walking to a stop does not.
      if (edge.kind === "board" && lineId !== "walk") cost += Math.max(TRANSFER_SEC, transferPenalty);
      const existing = dist.get(edge.key) ?? Infinity;
      if (cost < existing) {
        dist.set(edge.key, cost);
        prev.set(edge.key, current.key);
        meta.set(`${current.key}->${edge.key}`, edge);
        queue.push({ key: edge.key, cost });
      }
    }
  }

  let bestKey: string | null = null;
  let bestCost = Infinity;
  let bestFinalWalkKm = 0;
  for (const [key, cost] of dist) {
    const [stopId] = parseKey(key);
    const finalKm = destinationById.get(stopId);
    if (finalKm === undefined) continue;
    const total = cost + walkSeconds(finalKm);
    if (total < bestCost) {
      bestCost = total;
      bestKey = key;
      bestFinalWalkKm = finalKm;
    }
  }

  if (!bestKey) return { bestKey: null, bestCost, prev, meta, bestFinalWalkKm, originCandidates };

  const path: { stopId: string; lineId: string }[] = [];
  let cursor: string | undefined = bestKey;
  while (cursor) {
    const [stopId, lineId] = parseKey(cursor);
    path.unshift({ stopId, lineId });
    cursor = prev.get(cursor);
  }

  return { bestKey, bestCost, prev, meta, path, bestFinalWalkKm, originCandidates };
}

export function planJourneys(request: PlanRequest): Journey[] {
  const journeys: Journey[] = [];
  const seen = new Set<string>();

  const direct = directWalk(request);
  if (direct) {
    journeys.push(direct);
    seen.add(direct.legs.map((l) => l.routeLabel).join("|"));
  }

  const initial = runDijkstra(request, TRANSFER_SEC, new Set());
  if (initial.bestKey && initial.path) {
    const firstStop = stopById.get(initial.path[0].stopId);
    const approxKm = initial.path.reduce((sum, state, i) => {
      if (i === 0) return sum;
      const prevState = initial.path![i - 1];
      const edge = initial.meta.get(`${prevState.stopId}::${prevState.lineId}->${state.stopId}::${state.lineId}`);
      if (edge?.kind !== "ride") return sum;
      const a = stopById.get(prevState.stopId);
      const b = stopById.get(state.stopId);
      return sum + (a && b ? haversineKm(a, b) : 0);
    }, 0);
    const journey = buildJourney(
      initial.path,
      initial.meta,
      request,
      firstStop ? haversineKm(request.origin, firstStop) : 0,
      initial.bestFinalWalkKm,
      approxKm
    );
    const signature = journey.legs.map((l) => l.lineId ?? "walk").join("|");
    if (!seen.has(signature)) {
      journeys.push(journey);
      seen.add(signature);
    }

    // Alternative: avoid the primary line to surface a different corridor.
    const primaryLine = initial.path.find((p) => p.lineId !== "walk")?.lineId;
    if (primaryLine) {
      const alt = runDijkstra(request, TRANSFER_SEC, new Set([primaryLine]));
      if (alt.bestKey && alt.path) {
        const altFirst = stopById.get(alt.path[0].stopId);
        const altJourney = buildJourney(
          alt.path,
          alt.meta,
          request,
          altFirst ? haversineKm(request.origin, altFirst) : 0,
          alt.bestFinalWalkKm,
          approxKm * 0.9
        );
        const altSig = altJourney.legs.map((l) => l.lineId ?? "walk").join("|");
        if (!seen.has(altSig) && altJourney.durationMins <= journey.durationMins + 35) {
          journeys.push(altJourney);
          seen.add(altSig);
        }
      }
    }
  }

  return journeys.sort((a, b) => a.durationMins - b.durationMins).slice(0, 3);
}

export function planEndpointFromStop(stopId: string): JourneyEndpoint | null {
  const stop = stopById.get(stopId);
  if (!stop) return null;
  return { name: stop.name, lat: stop.lat, lng: stop.lng, stopId: stop.id };
}

export function planEndpointFromPlace(place: { name: string; lat: number; lng: number }): JourneyEndpoint {
  return { name: place.name, lat: place.lat, lng: place.lng };
}
