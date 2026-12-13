import type { TransportMode } from "../config.js";

export interface PlannerPoint {
  lat: number;
  lng: number;
  name?: string;
}

export interface PlannerRequest {
  origin: PlannerPoint;
  destination: PlannerPoint;
  departure: string;
  arriveBy?: boolean;
  modes?: TransportMode[];
  maxWalkM?: number;
}

export interface PlannerStop {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface PlanLeg {
  mode: TransportMode;
  routeId?: string;
  routeLabel?: string;
  routeName?: string;
  colour: string;
  operator?: string;
  headsign?: string;
  /** GTFS trip used for this leg, when known (for real shape geometry). */
  tripId?: string;
  from: PlannerStop & { name: string };
  to: PlannerStop & { name: string };
  departure: string;
  arrival: string;
  minutes: number;
  stops: PlannerStop[];
  walkM: number;
  /**
   * Polyline for the map: the GTFS trip alignment between the stops when it
   * can be loaded, otherwise a straight line between them.
   */
  shape: [number, number][];
}

export interface PlannedJourney {
  id: string;
  departure: string;
  arrival: string;
  durationMins: number;
  transfers: number;
  walkM: number;
  legs: PlanLeg[];
  source: "gtfs-static";
  hasRealtime: false;
}

export interface PlannedResponse {
  journeys: PlannedJourney[];
  meta: {
    generatedAt: string;
    request: {
      departure: string;
      arriveBy: boolean;
      modes: TransportMode[];
      maxWalkM: number;
    };
    stopsConsidered: number;
  };
  message?: string;
}
