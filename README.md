# JomNaikLive

Move smarter. Move together. A map-first Malaysian public transport app built on the official
[data.gov.my](https://developer.data.gov.my/realtime-api/gtfs-static) GTFS feeds.

## What is real

- **Static network:** every documented GTFS Static feed is ingested into Supabase: KTMB, Prasarana
  Rapid Rail KL, Rapid Bus KL, Rapid Bus Penang, MRT feeder buses, and the ten BAS.MY regions
  (including both Seremban operators).
- **Realtime:** all documented vehicle-position feeds are ingested, except `rapid-rail-kl`, which the
  official documentation says has no stable realtime feed. Trip updates and service alerts are not
  published upstream (2026 pipeline) and are never invented.
- **Scheduled departures and route schedules** come from `stop_times`, `calendar`,
  `calendar_dates`, and `frequencies`.
- **MalaysiaTransit arrival estimates (optional):** when `MALAYSIA_TRANSIT_API_KEY` is configured,
  the planner also proxies MalaysiaTransit stop search, live vehicle positions and arrival estimates
  for all 14 published service areas (Penang is the default). The key stays server-side. For the
  operators MalaysiaTransit covers, its positions replace the official GTFS-RT rows on the map;
  every other operator keeps the data.gov.my feed. Estimates are labelled as MalaysiaTransit
  estimates and are never mixed into the GTFS or provider scheduled-departures boards. Provider stop
  pages also show the provider's own scheduled departures (bus terminals and KTM stations) and link
  to a GTFS stop only when the provider id resolves to an exact row in the official stops table.
  The proxy is rate-limited per client IP (120 requests/minute) and caches upstream responses.
- **Journey planning** runs a Connection Scan Algorithm over the imported GTFS timetable in
  `server/src/planner`. There is no bundled demo network. Fares and live arrival predictions are
  not fabricated.

## Services

| Service | Command | Port |
| --- | --- | --- |
| Web app (Vite) | `npm run dev` | 5173 |
| Journey planner API | `npm run planner` | 8787 |
| Continuous ingestion worker | `npm run ingest:worker` | — |
| Edge API proxy (Worker) | `npm run worker:dev` | 8788 |

The Vite dev server proxies `/api` to the planner. In production the same Express app is served as a
Vercel function at `api/index.ts`: `vercel.json` rewrites every `/api/*` path there and restores the
original path, so the deployed site answers `/api/health`, `/api/transit/malaysia/*` and
`/api/journeys` at its own origin with no `VITE_PLANNER_URL` needed. The planner's cold start loads
the whole-country timetable (about two minutes); the function is configured with a 300 s budget, and
later searches on the same instance take a few seconds. To point the frontend at a separate planner
instead, set `VITE_PLANNER_URL` at build time.

### Environment

Copy `.env.example` to `.env` and fill in the Supabase URL, publishable/anon key, service-role key,
and optionally `VITE_GEOAPIFY_KEY` for the production basemap and place autocomplete in planner
search (`VITE_MAPTILER_KEY` is still accepted as a fallback). The service-role key
is only read by the backend/CLI and is never part of a `VITE_` variable. `MALAYSIA_TRANSIT_API_KEY`
is also server-side only; never rename it with a `VITE_` prefix.

### Database

Apply the migrations in `supabase/migrations` with `npx supabase db push`. They are additive; the
transport database is not rebuilt.

## Ingestion

```bash
npm run ingest:static     # one pass over every static feed (SHA-256 unchanged detection)
npm run ingest:realtime   # one pass over every realtime feed
npm run ingest:worker     # production scheduler
```

The worker:

- holds `server/data/ingest-worker.lock` so two workers cannot overlap;
- refreshes static feeds daily at **04:00 Asia/Kuala_Lumpur** (official recommendation), plus a
  startup catch-up for feeds older than 24 hours;
- rotates one realtime feed every 20 seconds (≈3 upstream requests/minute, under the documented
  4/minute limit), so each of the 14 feeds refreshes roughly every 4–5 minutes — the fastest cadence
  the public API permits;
- records every success, skip, and failure in `ingestion_runs` and `feed_status`;
- never deletes published data when a feed fails: promotion is atomic and rolls back.

See `deploy/` for systemd templates. On Vercel nothing runs the scheduler, so
`.github/workflows/ingest-realtime.yml` runs one realtime pass every five minutes on GitHub's
scheduler, using the `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` repository secrets. Without it,
`feed_status.last_success` ages past ten minutes and the sidebar reports stale feeds.

## Planner notes

The planner reads the published timetable from Supabase and warms the national graph in the
background at startup. Warm searches complete in about a second; a cold graph load takes minutes on
the full nationwide feed, which is why the service prewarms and keeps the graph for the service day.

## Edge API proxy (Cloudflare Worker)

`worker/` is a Cloudflare Worker that answers `/api/*` at the edge and forwards to the planner. It
exists because the Vercel deployment builds only the Vite frontend, which leaves `/api` unanswered
in production.

```bash
npm run typecheck:worker
npm run worker:dev      # local wrangler dev on :8788
npm run worker:deploy   # deploy to https://jomnaiklive.<subdomain>.workers.dev
```

- Set the upstream with `wrangler deploy --var PLANNER_ORIGIN:https://planner.example.com` (or in the
dashboard). Until it is set every call returns `503 upstream_not_configured`.
- Cacheable GETs are stored in R2 through the `API_CACHE` binding; lifetimes per route live in
  `worker/src/index.ts` — realtime 8 s, arrivals 20 s, status 60 s, stop search 1 h, health 30 s.
  `POST /api/journeys` is always forwarded, never cached.
- Responses report `x-edge-cache: HIT | MISS | BYPASS`, and CORS echoes the calling origin.
- The R2 cache is **currently off**: R2 is not enabled on the account, so the binding is empty and
every request reports `BYPASS`. To turn it on, enable R2 in the Cloudflare dashboard, run
  `npx wrangler r2 bucket create jomnaik-api-cache`, restore the `r2_buckets` entry in
  `worker/wrangler.jsonc`, then redeploy.
- Point the frontend at the Worker by setting `VITE_PLANNER_URL` in the Vercel project.

## Checks

```bash
npx tsc -b --noEmit
npm run typecheck:server
npm run build

# With the planner running and MALAYSIA_TRANSIT_API_KEY set:
npm run smoke:mt
```

`smoke:mt` checks the live provider through the proxy: all 14 areas, Penang realtime, stop search
with GTFS cross-links, arrival estimates, origin-terminal departures, KTM departures, and the 400
validation paths.
