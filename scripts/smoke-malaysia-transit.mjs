#!/usr/bin/env node
/**
 * Live smoke test for the MalaysiaTransit proxy.
 *
 * Requires a running planner (`npm run planner`) with MALAYSIA_TRANSIT_API_KEY
 * configured. Uses only Node's built-in fetch, so no test dependencies are
 * installed.
 *
 *   npm run smoke:mt
 *   PLANNER_URL=http://127.0.0.1:8787 npm run smoke:mt
 */
const base = (process.env.PLANNER_URL ?? "http://127.0.0.1:8787").replace(/\/$/, "");
const api = `${base}/api/transit/malaysia`;

let failures = 0;
function check(name, condition, detail = "") {
  if (condition) {
    console.log(`ok   ${name}`);
    return;
  }
  failures += 1;
  console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
}

async function json(path) {
  const response = await fetch(`${api}${path}`);
  let body = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { response, body };
}

async function main() {
  const health = await fetch(`${base}/api/health`).then((response) => response.json());
  check("health reports MalaysiaTransit configured", health?.malaysiaTransit?.configured === true);
  check(
    "health lists all 14 areas",
    Array.isArray(health?.malaysiaTransit?.enabledAreas) &&
      health.malaysiaTransit.enabledAreas.length === 14
  );

  const realtime = await json("/realtime?area=penang");
  check("penang realtime is 200", realtime.response.status === 200);
  check(
    "penang realtime has vehicles",
    Array.isArray(realtime.body?.vehicles) && realtime.body.vehicles.length > 0
  );

  const search = await json("/stops/search?q=komtar&area=penang");
  check("komtar search is 200", search.response.status === 200);
  check("komtar search returns stops", (search.body?.stops?.length ?? 0) > 0);
  check(
    "search results carry a GTFS match when available",
    search.body?.stops?.some((stop) => typeof stop.gtfsStopId === "string")
  );

  const arrivals = await json("/stops/12001060/arrivals?area=penang");
  check("Komtar arrivals is 200", arrivals.response.status === 200);
  check(
    "Komtar arrivals are typed",
    Array.isArray(arrivals.body?.arrivals) && arrivals.body.arrivals.length > 0
  );
  check("arrivals expose a typed departures array", Array.isArray(arrivals.body?.departures));

  const terminal = await json("/stops/12002201/arrivals?area=penang");
  check(
    "origin terminal exposes scheduled departures",
    Array.isArray(terminal.body?.departures) && terminal.body.departures.length > 0
  );
  check(
    "departures have nextDepartures times",
    Array.isArray(terminal.body?.departures?.[0]?.nextDepartures) &&
      terminal.body.departures[0].nextDepartures.length > 0
  );

  const ktm = await json("/stops/BUTTERWORTH/arrivals?area=penang");
  check(
    "KTM/ferry terminal exposes ktmDepartures",
    Array.isArray(ktm.body?.ktmDepartures?.routes) && ktm.body.ktmDepartures.routes.length > 0
  );
  check(
    "KTM departures have directions",
    Array.isArray(ktm.body?.ktmDepartures?.routes?.[0]?.directions)
  );

  const badArea = await json("/realtime?area=not-an-area");
  check("invalid area returns 400", badArea.response.status === 400);

  const badStop = await json("/stops/!!!%20bad/arrivals?area=penang");
  check("invalid stop id returns 400", badStop.response.status === 400);

  if (failures) {
    console.error(`\n${failures} smoke check(s) failed.`);
    process.exit(1);
  }
  console.log("\nAll MalaysiaTransit smoke checks passed.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
