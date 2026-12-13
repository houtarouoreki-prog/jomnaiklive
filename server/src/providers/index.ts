import { OPERATORS } from "../config.js";
import {
  MALAYSIA_TRANSIT_AREAS,
  type MalaysiaTransitArea,
} from "../malaysiaTransit.js";

/**
 * Transport provider registry.
 *
 * The application has two upstream sources with different responsibilities:
 *  - data.gov.my: official GTFS static + GTFS Realtime vehicle positions.
 *  - MalaysiaTransit: third-party middleware over the same official feeds; it
 *    also exposes arrival estimates and provider health.
 *
 * Provider-specific clients stay in their own modules. This file records the
 * shared policy (licence, attribution and which source wins on overlap) so the
 * API and UI do not silently pick a source.
 */

export type TransportSourceId = "data.gov.my" | "malaysia-transit";

export interface TransportSource {
  id: TransportSourceId;
  name: string;
  kind: "official" | "middleware";
  license: string;
  attribution: string;
  /** Realtime vehicle positions are available from this source. */
  realtime: boolean;
}

export const DATA_GOV_MY_OPERATORS = OPERATORS;

export const TRANSPORT_SOURCES: Record<TransportSourceId, TransportSource> = {
  "data.gov.my": {
    id: "data.gov.my",
    name: "data.gov.my",
    kind: "official",
    license: "CC BY 4.0",
    attribution: "Transport data © Government of Malaysia (data.gov.my), CC BY 4.0",
    realtime: true,
  },
  "malaysia-transit": {
    id: "malaysia-transit",
    name: "MalaysiaTransit",
    kind: "middleware",
    license: "Provider terms",
    attribution:
      "Live data via MalaysiaTransit (TechMavie Digital); underlying data © the respective operators.",
    realtime: true,
  },
};

/**
 * Areas where the frontend consumes MalaysiaTransit. All 14 provider areas are
 * enabled; GET /areas was verified on 2026-12-10.
 */
export const MALAYSIA_TRANSIT_ENABLED_AREAS: readonly MalaysiaTransitArea[] =
  MALAYSIA_TRANSIT_AREAS;

export function malaysiaTransitEnabledForArea(area: MalaysiaTransitArea): boolean {
  return MALAYSIA_TRANSIT_ENABLED_AREAS.includes(area);
}

/**
 * When the same raw vehicle id appears in both Supabase (data.gov.my GTFS-RT)
 * and MalaysiaTransit, MalaysiaTransit wins for the operators it actually
 * returned in the selected area. Operators it does not cover stay on the
 * official data.gov.my record.
 */
export function realtimePriorityForArea(
  area: MalaysiaTransitArea
): TransportSourceId {
  return malaysiaTransitEnabledForArea(area) ? "malaysia-transit" : "data.gov.my";
}
