import GtfsRealtime from "gtfs-realtime-bindings";
import { config, OPERATORS, type OperatorConfig } from "../config.js";
import { fetchBinary, realtimeLimiter } from "../http.js";
import { getSupabaseAdmin } from "../supabaseAdmin.js";

const { transit_realtime: transitRealtime } = GtfsRealtime;

type Logger = (message: string) => void;
type VehicleRow = Record<string, string | number | boolean | null>;

export interface RealtimeLoadResult {
  operatorId: string;
  vehicles: number;
  skipped: boolean;
  durationMs: number;
}

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const maybeLong = value as { toNumber?: () => number; toString?: () => string };
  if (typeof maybeLong.toNumber === "function") {
    const parsed = maybeLong.toNumber();
    return Number.isFinite(parsed) ? parsed : null;
  }
  const parsed = Number(String(value));
  return Number.isFinite(parsed) ? parsed : null;
};

async function knownIds(
  table: "routes" | "trips",
  ids: string[]
): Promise<Set<string>> {
  const known = new Set<string>();
  if (!ids.length) return known;
  const db = getSupabaseAdmin();
  for (let offset = 0; offset < ids.length; offset += 200) {
    const chunk = ids.slice(offset, offset + 200);
    const { data, error } = await db.from(table).select("id").in("id", chunk);
    if (error) throw new Error(`could not resolve ${table}: ${error.message}`);
    for (const row of (data ?? []) as { id: string }[]) known.add(row.id);
  }
  return known;
}

/**
 * Fetches one operator's GTFS Realtime vehicle-position feed, decodes the
 * protobuf, marks the previous snapshot stale, and upserts the current one.
 *
 * Only fields actually present upstream are stored. Trip updates and service
 * alerts are not part of the official feed (documented as coming in 2026), so
 * this module never invents them.
 */
export async function loadOperatorRealtime(
  operator: OperatorConfig,
  options: { log?: Logger } = {}
): Promise<RealtimeLoadResult> {
  const started = Date.now();
  const log = options.log ?? console.log;

  if (!operator.realtimeUrl) {
    log(`[realtime] ${operator.id}: no stable vehicle-position feed offered`);
    return { operatorId: operator.id, vehicles: 0, skipped: true, durationMs: 0 };
  }

  const db = getSupabaseAdmin();

  try {
    const buffer = await fetchBinary(operator.realtimeUrl, {
      timeoutMs: 30_000,
      retries: 1,
      onAttempt: () => realtimeLimiter.acquire(),
    });

    const feed = transitRealtime.FeedMessage.decode(new Uint8Array(buffer));
    const entities = feed.entity ?? [];
    const headerTimestamp = toNumber(feed.header?.timestamp);
    const receivedAt = new Date().toISOString();
    const prefix = `${operator.id}:`;

    const rawRows = entities
      .map((entity) => {
        const vehicle = entity.vehicle;
        const position = vehicle?.position;
        if (!vehicle || !position) return null;

        const rawId = vehicle.vehicle?.id ?? entity.id;
        const lat = toNumber(position.latitude);
        const lon = toNumber(position.longitude);
        if (!rawId || lat === null || lon === null) return null;
        // Ignore vehicles without a real fix, and anything outside Malaysia.
        if (Math.abs(lat) < 0.2 && Math.abs(lon) < 0.2) return null;
        if (lat < 0.3 || lat > 7.7 || lon < 99 || lon > 120) return null;

        const reportedSeconds = toNumber(vehicle.timestamp) ?? headerTimestamp;
        return {
          rawId,
          tripId: vehicle.trip?.tripId ?? null,
          routeId: vehicle.trip?.routeId ?? null,
          label:
            vehicle.vehicle?.label?.trim() ||
            vehicle.vehicle?.licensePlate?.trim() ||
            rawId,
          lat,
          lon,
          bearing: toNumber(position.bearing),
          speed: toNumber(position.speed),
          reportedAt: reportedSeconds ? new Date(reportedSeconds * 1000).toISOString() : null,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);

    const routeIds = [
      ...new Set(rawRows.flatMap((row) => (row.routeId ? [`${prefix}${row.routeId}`] : []))),
    ];
    const tripIds = [
      ...new Set(rawRows.flatMap((row) => (row.tripId ? [`${prefix}${row.tripId}`] : []))),
    ];
    const knownRoutes = await knownIds("routes", routeIds);
    const knownTrips = await knownIds("trips", tripIds);

    // Some feeds publish legacy route ids that do not exist in the static
    // schedule (data.gov.my documents this for Rapid Bus Penang, E004). The
    // static trip always knows its route, so use that as the reliable link
    // between a live vehicle and the route the app draws.
    const tripRoutes = new Map<string, string>();
    const knownTripIds = [...knownTrips];
    for (let offset = 0; offset < knownTripIds.length; offset += 200) {
      const chunk = knownTripIds.slice(offset, offset + 200);
      const { data, error } = await db
        .from("trips")
        .select("id,route_id")
        .in("id", chunk);
      if (error) throw new Error(`could not resolve trip routes: ${error.message}`);
      for (const row of (data ?? []) as { id: string; route_id: string | null }[]) {
        if (row.route_id) tripRoutes.set(row.id, row.route_id);
      }
    }

    // The new snapshot replaces the previous one; anything absent becomes stale.
    const { error: staleError } = await db
      .from("live_vehicles")
      .update({ stale: true })
      .eq("operator_id", operator.id);
    if (staleError) {
      throw new Error(`could not mark previous vehicles stale: ${staleError.message}`);
    }

    const rows: VehicleRow[] = rawRows.map((row) => {
      const routeId = row.routeId ? `${prefix}${row.routeId}` : null;
      const tripId = row.tripId ? `${prefix}${row.tripId}` : null;
      const knownTrip = tripId && knownTrips.has(tripId) ? tripId : null;
      const resolvedRoute =
        routeId && knownRoutes.has(routeId)
          ? routeId
          : knownTrip
            ? (tripRoutes.get(knownTrip) ?? null)
            : null;
      return {
        vehicle_id: `${prefix}${row.rawId}`,
        operator_id: operator.id,
        route_id: resolvedRoute,
        trip_id: knownTrip,
        label: row.label,
        lat: row.lat,
        lon: row.lon,
        bearing: row.bearing,
        speed: row.speed,
        reported_at: row.reportedAt,
        received_at: receivedAt,
        stale: false,
      };
    });

    const batchSize = Math.max(100, config.ingestBatchSize);
    for (let offset = 0; offset < rows.length; offset += batchSize) {
      const { error } = await db
        .from("live_vehicles")
        .upsert(rows.slice(offset, offset + batchSize), { onConflict: "vehicle_id" });
      if (error) throw new Error(`vehicle upsert failed: ${error.message}`);
    }

    const durationMs = Date.now() - started;
    const { error: statusError } = await db.from("feed_status").upsert(
      {
        operator_id: operator.id,
        feed_type: "vehicle-positions",
        last_success: receivedAt,
        last_error: null,
        last_error_at: null,
        entity_count: rows.length,
        last_duration_ms: durationMs,
        updated_at: receivedAt,
      },
      { onConflict: "operator_id" }
    );
    if (statusError) log(`[realtime] ${operator.id}: feed status update failed: ${statusError.message}`);

    log(`[realtime] ${operator.id}: ${rows.length} vehicles (${durationMs} ms)`);
    return { operatorId: operator.id, vehicles: rows.length, skipped: false, durationMs };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    log(`[realtime] ${operator.id} failed: ${message}`);
    await db
      .from("feed_status")
      .upsert(
        {
          operator_id: operator.id,
          feed_type: "vehicle-positions",
          last_error: message.slice(0, 1000),
          last_error_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
        { onConflict: "operator_id" }
      )
      .then(({ error: statusError }) => {
        if (statusError) log(`[realtime] ${operator.id}: could not record error: ${statusError.message}`);
      });
    throw error;
  }
}

/** Polls every operator that has a documented realtime feed, one at a time. */
export async function loadAllRealtime(
  options: { log?: Logger; operators?: OperatorConfig[] } = {}
): Promise<RealtimeLoadResult[]> {
  const log = options.log ?? console.log;
  const results: RealtimeLoadResult[] = [];
  for (const operator of options.operators ?? OPERATORS) {
    if (!operator.realtimeUrl) {
      results.push({
        operatorId: operator.id,
        vehicles: 0,
        skipped: true,
        durationMs: 0,
      });
      continue;
    }
    try {
      results.push(await loadOperatorRealtime(operator, { log }));
    } catch {
      // Error already logged and recorded in feed_status; continue with others.
    }
  }
  return results;
}
