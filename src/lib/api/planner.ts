import type { Journey, JourneyLeg, Mode } from "@/lib/types";
import { lineColour } from "@/lib/lineColours";

export interface PlannerLegResponse {
  mode: Mode;
  routeId?: string;
  routeLabel?: string;
  routeName?: string;
  colour: string;
  operator?: string;
  headsign?: string;
  from: { id: string; name: string; lat: number; lng: number };
  to: { id: string; name: string; lat: number; lng: number };
  departure: string;
  arrival: string;
  minutes: number;
  stops: { id: string; name: string; lat: number; lng: number }[];
  walkM: number;
  shape: [number, number][];
}

export interface PlannerJourneyResponse {
  id: string;
  departure: string;
  arrival: string;
  durationMins: number;
  transfers: number;
  walkM: number;
  legs: PlannerLegResponse[];
  source: "gtfs-static";
  hasRealtime: false;
}

export interface PlannerResponse {
  journeys: PlannerJourneyResponse[];
  message?: string;
  error?: string;
  meta?: {
    generatedAt: string;
    durationMs?: number;
    stopsConsidered: number;
    request: {
      departure: string;
      arriveBy: boolean;
      modes: Mode[];
      maxWalkM: number;
    };
  };
}

export interface PlannerQuery {
  origin: { lat: number; lng: number; name: string };
  destination: { lat: number; lng: number; name: string };
  departure: Date;
  arriveBy: boolean;
  modes: Mode[];
  maxWalkM?: number;
}

function baseUrl(): string {
  const configured = import.meta.env.VITE_PLANNER_URL as string | undefined;
  return (configured ?? "").replace(/\/$/, "");
}

export async function requestJourneys(
  query: PlannerQuery,
  signal?: AbortSignal
): Promise<PlannerResponse> {
  const response = await fetch(`${baseUrl()}/api/journeys`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    signal,
    body: JSON.stringify({
      origin: query.origin,
      destination: query.destination,
      departure: query.departure.toISOString(),
      arriveBy: query.arriveBy,
      modes: query.modes.filter((mode) => mode !== "walk"),
      maxWalkM: query.maxWalkM ?? 1500,
    }),
  });

  let payload: PlannerResponse;
  try {
    payload = (await response.json()) as PlannerResponse;
  } catch {
    throw new Error(
      "The journey planner is not responding. Start it with `npm run planner` and try again."
    );
  }
  if (!response.ok) {
    throw new Error(payload.error ?? `Planner returned HTTP ${response.status}`);
  }
  return payload;
}

export function toJourney(item: PlannerJourneyResponse): Journey {
  const legs: JourneyLeg[] = item.legs.map((leg) => ({
    mode: leg.mode,
    lineId: leg.routeId,
    routeLabel: leg.routeLabel ?? "Walk",
    colour:
      leg.mode === "walk"
        ? leg.colour || "#71808A"
        : lineColour({
            id: leg.routeId,
            shortName: leg.routeLabel,
            mode: leg.mode,
            colour: leg.colour,
          }),
    from: leg.from,
    to: leg.to,
    departure: new Date(leg.departure),
    arrival: new Date(leg.arrival),
    minutes: leg.minutes,
    stops: leg.stops.map((stop) => ({ id: stop.id, name: stop.name })),
    distanceKm: leg.walkM / 1000,
    shape: leg.shape,
    operator: leg.operator,
    routeName: leg.routeName,
    headsign: leg.headsign,
  }));
  return {
    id: item.id,
    legs,
    departure: new Date(item.departure),
    arrival: new Date(item.arrival),
    durationMins: item.durationMins,
    transfers: item.transfers,
    walkKm: item.walkM / 1000,
    fareReliable: false,
  };
}
