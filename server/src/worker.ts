import { closeSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { config, OPERATORS, type OperatorConfig } from "./config.js";
import { loadOperatorRealtime } from "./gtfs/realtime.js";
import { loadOperatorStatic } from "./gtfs/static.js";
import { getSupabaseAdmin } from "./supabaseAdmin.js";

/**
 * Continuous ingestion worker.
 *
 * - Realtime: one operator feed per tick, round-robin, at most 3 requests per
 *   minute (the official limit is 4). With 14 documented realtime feeds each
 *   feed is refreshed roughly every 4-5 minutes, which is the fastest cadence
 *   the public API permits; this is reported honestly in the UI.
 * - Static: once per day at 04:00 Asia/Kuala_Lumpur, matching the official
 *   recommendation. A single process lock prevents overlapping workers.
 * - Every attempt is recorded in ingestion_runs; failures never touch the
 *   published dataset.
 */

const LOCK_PATH = fileURLToPath(new URL("../data/ingest-worker.lock", import.meta.url));

function acquireLock(): boolean {
  mkdirSync(dirname(LOCK_PATH), { recursive: true });
  try {
    const fd = openSync(LOCK_PATH, "wx");
    writeSync(fd, String(process.pid));
    closeSync(fd);
    return true;
  } catch {
    try {
      const pid = Number(readFileSync(LOCK_PATH, "utf8").trim());
      if (pid && !isProcessAlive(pid)) {
        rmSync(LOCK_PATH, { force: true });
        const fd = openSync(LOCK_PATH, "wx");
        writeSync(fd, String(process.pid));
        closeSync(fd);
        return true;
      }
    } catch {
      // Fall through: another live worker owns the lock.
    }
    return false;
  }
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function releaseLock() {
  try {
    const pid = Number(readFileSync(LOCK_PATH, "utf8").trim());
    if (pid === process.pid) rmSync(LOCK_PATH, { force: true });
  } catch {
    // Nothing to release.
  }
}

async function recordRun(run: {
  kind: "static" | "realtime";
  operatorId: string;
  status: "success" | "skipped" | "failed";
  startedAt: string;
  durationMs: number;
  itemCount?: number;
  message?: string;
}) {
  try {
    await getSupabaseAdmin().from("ingestion_runs").insert({
      kind: run.kind,
      operator_id: run.operatorId,
      status: run.status,
      started_at: run.startedAt,
      finished_at: new Date().toISOString(),
      duration_ms: Math.round(run.durationMs),
      item_count: run.itemCount ?? null,
      message: run.message?.slice(0, 1000) ?? null,
    });
  } catch (error) {
    console.warn(
      `[worker] could not record ${run.kind} run for ${run.operatorId}: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

async function ingestStatic(operator: OperatorConfig) {
  const startedAt = new Date().toISOString();
  const started = Date.now();
  try {
    const result = await loadOperatorStatic(operator, { log: console.log });
    await recordRun({
      kind: "static",
      operatorId: operator.id,
      status: result.skipped ? "skipped" : "success",
      startedAt,
      durationMs: Date.now() - started,
      itemCount: result.counts.stopTimes ?? 0,
      message: result.skipped
        ? "Feed unchanged (SHA-256 match)"
        : `Promoted ${result.counts.stops ?? 0} stops, ${result.counts.routes ?? 0} routes`,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[static] ${operator.id} failed: ${message}`);
    await recordRun({
      kind: "static",
      operatorId: operator.id,
      status: "failed",
      startedAt,
      durationMs: Date.now() - started,
      message,
    });
  }
}

let staticRunning = false;
let lastStaticDate: string | null = null;

function kualaLumpurNow() {
  const shifted = new Date(Date.now() + 8 * 3600 * 1000);
  return {
    date: shifted.toISOString().slice(0, 10),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

async function maybeRunStatic(force = false) {
  if (staticRunning) return;
  const now = kualaLumpurNow();
  if (!force) {
    if (lastStaticDate === now.date) return;
    if (now.hour !== config.staticRefreshHour || now.minute > 20) return;
  }
  staticRunning = true;
  lastStaticDate = now.date;
  console.log(`[static] daily refresh starting for ${OPERATORS.length} feeds`);
  try {
    for (const operator of OPERATORS) {
      // The shared limiter inside fetchBinary enforces 4 requests/minute.
      await ingestStatic(operator);
    }
  } finally {
    staticRunning = false;
    console.log("[static] daily refresh finished");
  }
}

let realtimeIndex = 0;
let realtimeRunning = false;
let realtimeTimer: NodeJS.Timeout | null = null;

async function realtimeTick() {
  if (realtimeRunning) return;
  const feedOperators = OPERATORS.filter((operator) => operator.realtimeUrl);
  if (!feedOperators.length) return;
  const operator = feedOperators[realtimeIndex % feedOperators.length];
  realtimeIndex += 1;
  if (!operator) return;

  realtimeRunning = true;
  const startedAt = new Date().toISOString();
  const started = Date.now();
  try {
    const result = await loadOperatorRealtime(operator, { log: console.log });
    await recordRun({
      kind: "realtime",
      operatorId: operator.id,
      status: result.skipped ? "skipped" : "success",
      startedAt,
      durationMs: Date.now() - started,
      itemCount: result.vehicles,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await recordRun({
      kind: "realtime",
      operatorId: operator.id,
      status: "failed",
      startedAt,
      durationMs: Date.now() - started,
      message,
    });
  } finally {
    realtimeRunning = false;
    realtimeTimer = setTimeout(realtimeTick, config.realtimeIntervalMs);
  }
}

async function main() {
  if (!acquireLock()) {
    // Exit non-zero so the supervisor retries: systemd's Restart=on-failure
    // ignores a clean exit, which let one lock collision stop all ingestion
    // until someone noticed the feeds had gone stale.
    console.error(
      `[worker] another ingestion worker is already running (${LOCK_PATH}). Exiting.`
    );
    process.exit(1);
  }

  console.log(
    `[worker] started · ${OPERATORS.length} static feeds (daily ${String(
      config.staticRefreshHour
    ).padStart(2, "0")}:00 KL) · ${
      OPERATORS.filter((operator) => operator.realtimeUrl).length
    } realtime feeds rotating within 4 req/min`
  );

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);

  // Start realtime polling immediately. The daily static catch-up can take
  // 20+ minutes for 15 feeds; awaiting it first left every live position
  // hours old right after a restart.
  realtimeTick();
  setInterval(() => {
    void maybeRunStatic();
  }, 60_000);

  // Refresh static feeds that are missing or overdue in the background.
  const staleBefore = Date.now() - config.staticRefreshHours * 3600 * 1000;
  try {
    const { data } = await getSupabaseAdmin()
      .from("operators")
      .select("id,last_static_refresh");
    const known = new Set(
      (data ?? [])
        .filter((row: { last_static_refresh: string | null }) => {
          if (!row.last_static_refresh) return false;
          return new Date(row.last_static_refresh).getTime() >= staleBefore;
        })
        .map((row: { id: string }) => row.id)
    );
    const missing = OPERATORS.filter((operator) => !known.has(operator.id));
    if (missing.length) {
      staticRunning = true;
      console.log(`[static] startup catch-up for ${missing.length} feed(s)`);
      for (const operator of missing) await ingestStatic(operator);
      staticRunning = false;
      lastStaticDate = kualaLumpurNow().date;
    }
  } catch (error) {
    console.warn(
      `[static] could not inspect refresh state: ${
        error instanceof Error ? error.message : String(error)
      }`
    );
  }
}

function shutdown() {
  console.log("[worker] stopping");
  if (realtimeTimer) clearTimeout(realtimeTimer);
  releaseLock();
  process.exit(0);
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  releaseLock();
  process.exitCode = 1;
});
