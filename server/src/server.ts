/**
 * Long-running planner service.
 *
 * The HTTP surface lives in `app.ts` and is shared with the Vercel function in
 * `api/`, so the deployed frontend and local development answer `/api/*`
 * identically. This file only adds what a persistent process needs: a listener
 * and a background timetable warm-up.
 */
import { config } from "./config.js";
import app from "./app.js";
import { addDays, describeNetwork, getNetwork, kualaLumpurDate } from "./planner/network.js";

const server = app.listen(config.port, config.host, () => {
  console.log(
    `[planner] listening on http://${config.host}:${config.port} (GTFS timetable routing)`
  );
  void warmTimetable();
});

/**
 * The timetable graph spans the whole country. Loading it takes tens of
 * seconds on a cold start, so build it in the background immediately and keep
 * it for the rest of the service day. Warm searches complete in milliseconds.
 */
async function warmTimetable() {
  const started = Date.now();
  try {
    const now = new Date();
    const anchor = kualaLumpurDate(now);
    const hour = Number(
      new Intl.DateTimeFormat("en-GB", {
        timeZone: "Asia/Kuala_Lumpur",
        hour: "2-digit",
        hour12: false,
      }).format(now)
    );
    const dates = [addDays(anchor, -1), anchor];
    if (hour >= 20 || hour <= 4) dates.push(addDays(anchor, 1));
    console.log(`[planner] warming timetable graph for ${dates.join(", ")}…`);
    const network = await getNetwork(anchor, dates);
    console.log(
      `[planner] timetable ready in ${Date.now() - started} ms · ${JSON.stringify(describeNetwork(network))}`
    );
  } catch (error) {
    console.error(
      `[planner] could not warm timetable: ${error instanceof Error ? error.message : String(error)}`
    );
  }
}

function shutdown() {
  console.log("[planner] shutting down");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 5000).unref();
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
