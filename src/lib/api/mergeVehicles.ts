import type { VehiclePosition } from "./types";

/**
 * Merge the two realtime sources with an explicit, explainable priority.
 *
 * MalaysiaTransit is activated for the selected service area, and only for the
 * operators it actually returned vehicles for. Provider ids are mapped onto
 * GTFS operator ids on the server, so KTMB/SRT vehicles de-duplicate correctly.
 * For those operators the MalaysiaTransit position wins. Every other operator
 * keeps the official data.gov.my GTFS-Realtime record, so the two sources
 * complement rather than replace each other.
 *
 * If MalaysiaTransit returns no vehicles (provider outage, missing key or an
 * empty area) the GTFS rows are returned unchanged, so an upstream failure can
 * never blank the map.
 */
export function mergeRealtimeVehicles(
  gtfsVehicles: VehiclePosition[],
  malaysiaTransitVehicles: VehiclePosition[]
): VehiclePosition[] {
  if (!malaysiaTransitVehicles.length) return gtfsVehicles;

  const coveredOperators = new Set(
    malaysiaTransitVehicles.map((vehicle) => vehicle.operatorId).filter(Boolean)
  );
  const seen = new Set(
    malaysiaTransitVehicles.map(
      (vehicle) => `${vehicle.operatorId}:${vehicle.rawVehicleId ?? vehicle.id}`
    )
  );

  const gtfsOnly = gtfsVehicles.filter((vehicle) => {
    // MalaysiaTransit owns the positions of the operators it covers.
    if (coveredOperators.has(vehicle.operatorId)) return false;
    const key = `${vehicle.operatorId}:${vehicle.rawVehicleId ?? vehicle.id}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  return [...gtfsOnly, ...malaysiaTransitVehicles];
}
