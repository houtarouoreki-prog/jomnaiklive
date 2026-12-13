import { createHash, randomUUID } from "node:crypto";
import { unzipSync } from "fflate";
import { parse } from "csv-parse/sync";
import { config, OPERATORS, type OperatorConfig, type TransportMode } from "../config.js";
import { fetchBinary, staticLimiter } from "../http.js";
import { getSupabaseAdmin } from "../supabaseAdmin.js";

const WANTED_FILES = new Set([
  "agency.txt",
  "stops.txt",
  "routes.txt",
  "trips.txt",
  "stop_times.txt",
  "frequencies.txt",
  "calendar.txt",
  "calendar_dates.txt",
  "shapes.txt",
]);

type Row = Record<string, string>;
type StagingRow = Record<string, string | number | boolean | null>;
type Logger = (message: string) => void;

const num = (value: string | undefined): number | null => {
  if (value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

/** GTFS times are HH:MM:SS and may exceed 24:00:00 for overnight services. */
export function gtfsTimeToSeconds(value: string | undefined): number | null {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/** GTFS dates are YYYYMMDD; Postgres expects YYYY-MM-DD. */
function gtfsDate(value: string | undefined): string | null {
  if (!value) return null;
  const match = /^(\d{4})(\d{2})(\d{2})$/.exec(value.trim());
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

function routeMode(operator: OperatorConfig, row: Row): TransportMode {
  const category = (row.category ?? "").toUpperCase();
  const routeId = (row.route_id ?? "").toUpperCase();
  if (operator.id === "prasarana-rail") {
    if (category === "MRT" || routeId.startsWith("KG") || routeId.startsWith("PY")) return "mrt";
    if (category === "MRL" || routeId === "MR") return "monorail";
    if (category === "BRT") return "bus";
    return "lrt";
  }
  if (operator.id === "ktmb") return "ktm";
  return "bus";
}

function normaliseColour(value: string | undefined, fallback: string): string {
  const colour = (value ?? "").replace("#", "").trim();
  return /^[0-9a-fA-F]{6}$/.test(colour) ? `#${colour.toUpperCase()}` : fallback;
}

function parseCsv(buffer: Buffer): Row[] {
  const text = buffer.toString("utf8").replace(/^\uFEFF/, "");
  if (!text.trim()) return [];
  return parse(text, {
    columns: true,
    skip_empty_lines: true,
    relax_column_count: true,
    relax_quotes: true,
    bom: true,
  }) as Row[];
}

export interface StaticLoadResult {
  operatorId: string;
  hash: string;
  counts: Record<string, number>;
  durationMs: number;
  skipped: boolean;
}

/** Upload a staging table in PostgREST-sized batches. */
async function uploadRows(
  table: string,
  rows: StagingRow[],
  conflict: string,
  log: Logger
): Promise<void> {
  if (!rows.length) return;
  const db = getSupabaseAdmin();
  const batchSize = Math.max(100, config.ingestBatchSize);
  for (let offset = 0; offset < rows.length; offset += batchSize) {
    const batch = rows.slice(offset, offset + batchSize);
    const { error } = await db.from(table).upsert(batch, {
      onConflict: conflict,
      ignoreDuplicates: true,
    });
    if (error) {
      throw new Error(`${table} upload failed at row ${offset}: ${error.message}`);
    }
    if (offset > 0 && offset % (batchSize * 10) === 0) {
      log(`[gtfs] ${table}: ${offset}/${rows.length} staged`);
    }
  }
}

async function discardRun(runId: string, log: Logger): Promise<void> {
  const { error } = await getSupabaseAdmin().rpc("discard_static_feed", { p_run: runId });
  if (error) log(`[gtfs] could not discard staging run ${runId}: ${error.message}`);
}

/**
 * Downloads one operator's GTFS static ZIP, uploads every parsed row into
 * staging tables, then promotes the staged set atomically in Postgres.
 *
 * The previous published dataset stays untouched until promote_static_feed()
 * runs, so a failed upload cannot leave a partially refreshed network.
 */
export async function loadOperatorStatic(
  operator: OperatorConfig,
  options: { force?: boolean; log?: Logger } = {}
): Promise<StaticLoadResult> {
  const started = Date.now();
  const log = options.log ?? console.log;
  const db = getSupabaseAdmin();
  const prefix = `${operator.id}:`;

  const zip = await fetchBinary(operator.staticUrl, {
    timeoutMs: 120_000,
    onAttempt: () => staticLimiter.acquire(),
  });
  const hash = createHash("sha256").update(zip).digest("hex");

  const existing = await db
    .from("operators")
    .select("last_static_hash")
    .eq("id", operator.id)
    .maybeSingle();
  if (existing.error) {
    throw new Error(`could not read operator ${operator.id}: ${existing.error.message}`);
  }
  if (!options.force && existing.data?.last_static_hash === hash) {
    log(`[gtfs] ${operator.id} unchanged (${hash.slice(0, 12)}), skipping`);
    return {
      operatorId: operator.id,
      hash: hash.slice(0, 12),
      counts: {},
      durationMs: Date.now() - started,
      skipped: true,
    };
  }

  const files = unzipSync(zip, {
    filter: (file) => WANTED_FILES.has(file.name.split("/").pop() ?? ""),
  });
  const read = (name: string): Row[] => {
    const entry = files[name] ?? files[`__MACOSX/._${name}`];
    return entry ? parseCsv(Buffer.from(entry)) : [];
  };

  const stops = read("stops.txt");
  const routes = read("routes.txt");
  const trips = read("trips.txt");
  const stopTimes = read("stop_times.txt");
  const frequencies = read("frequencies.txt");
  const shapes = read("shapes.txt");
  const calendars = read("calendar.txt");
  const calendarDates = read("calendar_dates.txt");

  if (!stops.length || !routes.length || !trips.length || !stopTimes.length) {
    throw new Error(`${operator.id}: feed is missing required GTFS files`);
  }

  const runId = randomUUID();
  const now = new Date().toISOString();

  const { error: operatorError } = await db.from("operators").upsert(
    {
      id: operator.id,
      name: operator.name,
      short_name: operator.shortName,
      region: operator.region,
      modes: operator.modes,
      timezone: config.timezone,
      static_url: operator.staticUrl,
      realtime_url: operator.realtimeUrl,
      license: operator.license,
      attribution: config.attribution,
      updated_at: now,
    },
    { onConflict: "id" }
  );
  if (operatorError) {
    throw new Error(`could not upsert operator ${operator.id}: ${operatorError.message}`);
  }

  try {
    const routeRows: StagingRow[] = [];
    for (const row of routes) {
      if (!row.route_id) continue;
      const mode = routeMode(operator, row);
      routeRows.push({
        run_id: runId,
        id: `${prefix}${row.route_id}`,
        operator_id: operator.id,
        source_id: row.route_id,
        short_name: (row.route_short_name ?? row.route_id).trim(),
        long_name: (row.route_long_name ?? row.route_short_name ?? row.route_id).trim(),
        route_type: num(row.route_type),
        mode,
        colour: normaliseColour(row.route_colour, mode === "bus" ? "#006CFF" : "#D50032"),
        text_colour: normaliseColour(row.route_text_color, "#FFFFFF"),
      });
    }
    await uploadRows("staging_routes", routeRows, "run_id,id", log);

    const stopRows: StagingRow[] = [];
    for (const row of stops) {
      const lat = num(row.stop_lat);
      const lon = num(row.stop_lon);
      if (lat === null || lon === null || !row.stop_id) continue;
      stopRows.push({
        run_id: runId,
        id: `${prefix}${row.stop_id}`,
        operator_id: operator.id,
        source_id: row.stop_id,
        name: (row.stop_name ?? row.stop_id).trim(),
        lat,
        lon,
        location_type: num(row.location_type) ?? 0,
        parent_station: row.parent_station ? `${prefix}${row.parent_station}` : null,
        platform_code: row.platform_code ?? null,
      });
    }
    await uploadRows("staging_stops", stopRows, "run_id,id", log);

    const calendarRows: StagingRow[] = [];
    for (const row of calendars) {
      if (!row.service_id) continue;
      calendarRows.push({
        run_id: runId,
        service_id: `${prefix}${row.service_id}`,
        operator_id: operator.id,
        mon: num(row.monday) ?? 0,
        tue: num(row.tuesday) ?? 0,
        wed: num(row.wednesday) ?? 0,
        thu: num(row.thursday) ?? 0,
        fri: num(row.friday) ?? 0,
        sat: num(row.saturday) ?? 0,
        sun: num(row.sunday) ?? 0,
        start_date: gtfsDate(row.start_date),
        end_date: gtfsDate(row.end_date),
      });
    }
    await uploadRows("staging_calendars", calendarRows, "run_id,service_id", log);

    const calendarDateRows: StagingRow[] = [];
    for (const row of calendarDates) {
      if (!row.service_id || !row.date) continue;
      calendarDateRows.push({
        run_id: runId,
        service_id: `${prefix}${row.service_id}`,
        operator_id: operator.id,
        date: gtfsDate(row.date),
        exception_type: num(row.exception_type) ?? 1,
      });
    }
    await uploadRows("staging_calendar_dates", calendarDateRows, "run_id,service_id,date", log);

    let shapePoints = 0;
    const shapeRows: StagingRow[] = [];
    for (const row of shapes) {
      if (!row.shape_id) continue;
      const lat = num(row.shape_pt_lat);
      const lon = num(row.shape_pt_lon);
      const seq = num(row.shape_pt_sequence);
      if (lat === null || lon === null || seq === null) continue;
      shapeRows.push({
        run_id: runId,
        shape_id: `${prefix}${row.shape_id}`,
        seq,
        lat,
        lon,
      });
      shapePoints += 1;
    }
    await uploadRows("staging_shapes", shapeRows, "run_id,shape_id,seq", log);

    const tripRows: StagingRow[] = [];
    for (const row of trips) {
      if (!row.trip_id || !row.route_id) continue;
      tripRows.push({
        run_id: runId,
        id: `${prefix}${row.trip_id}`,
        operator_id: operator.id,
        route_id: `${prefix}${row.route_id}`,
        service_id: `${prefix}${row.service_id}`,
        headsign: row.trip_headsign ?? null,
        direction_id: num(row.direction_id) ?? 0,
        shape_id: row.shape_id ? `${prefix}${row.shape_id}` : null,
      });
    }
    await uploadRows("staging_trips", tripRows, "run_id,id", log);

    const frequencyRows: StagingRow[] = [];
    for (const row of frequencies) {
      if (!row.trip_id) continue;
      const start = gtfsTimeToSeconds(row.start_time);
      const end = gtfsTimeToSeconds(row.end_time);
      const headway = num(row.headway_secs);
      if (start === null || end === null || headway === null || headway <= 0) continue;
      frequencyRows.push({
        run_id: runId,
        trip_id: `${prefix}${row.trip_id}`,
        start_s: start,
        end_s: end,
        headway_s: headway,
      });
    }
    await uploadRows("staging_frequencies", frequencyRows, "run_id,trip_id,start_s", log);

    let times = 0;
    const stopTimeRows: StagingRow[] = [];
    for (const row of stopTimes) {
      if (!row.trip_id || !row.stop_id) continue;
      const seq = num(row.stop_sequence);
      if (seq === null) continue;
      const arrival = gtfsTimeToSeconds(row.arrival_time);
      const departure = gtfsTimeToSeconds(row.departure_time) ?? arrival;
      if (arrival === null && departure === null) continue;
      stopTimeRows.push({
        run_id: runId,
        trip_id: `${prefix}${row.trip_id}`,
        stop_id: `${prefix}${row.stop_id}`,
        seq,
        arrival_s: arrival,
        departure_s: departure,
      });
      times += 1;
    }
    await uploadRows("staging_stop_times", stopTimeRows, "run_id,trip_id,seq", log);

    const counts: Record<string, number> = {
      stops: stopRows.length,
      routes: routeRows.length,
      trips: tripRows.length,
      stopTimes: times,
      frequencies: frequencyRows.length,
      shapePoints,
      calendars: calendarRows.length,
      calendarDates: calendarDateRows.length,
      durationMs: Date.now() - started,
    };

    const { data: promoted, error: promoteError } = await db.rpc("promote_static_feed", {
      p_run: runId,
      p_operator: operator.id,
      p_hash: hash,
      p_counts: counts,
    });
    if (promoteError) {
      throw new Error(`promote failed: ${promoteError.message}`);
    }

    log(
      `[gtfs] ${operator.id} promoted: ${counts.stops} stops, ${counts.routes} routes, ` +
        `${counts.stopTimes} stop times, ${counts.frequencies} frequency rows (${counts.durationMs} ms)`
    );
    if (promoted) log(`[gtfs] ${operator.id} published ${JSON.stringify(promoted)}`);

    return {
      operatorId: operator.id,
      hash: hash.slice(0, 12),
      counts,
      durationMs: Date.now() - started,
      skipped: false,
    };
  } catch (error) {
    await discardRun(runId, log);
    throw error;
  }
}

/** Loads every configured operator, one at a time (rate limit: 4/min static). */
export async function loadAllStatic(
  options: { force?: boolean; log?: Logger } = {}
): Promise<StaticLoadResult[]> {
  const log = options.log ?? console.log;
  const results: StaticLoadResult[] = [];
  for (const operator of OPERATORS) {
    try {
      log(`[gtfs] loading ${operator.id} from ${operator.staticUrl}`);
      results.push(await loadOperatorStatic(operator, { ...options, log }));
    } catch (error) {
      log(
        `[gtfs] ${operator.id} failed: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }
  return results;
}

export function nowInKualaLumpur(): Date {
  // Server clock is converted explicitly for service-calendar date comparisons.
  return new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Kuala_Lumpur" }));
}
