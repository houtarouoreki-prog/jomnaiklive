import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import {
  ArrowRight,
  Building2,
  CircleAlert,
  CircleCheck,
  Radio,
  Search,
  TrainFront,
} from "lucide-react";
import { modeMeta } from "@/lib/modeMeta";
import { RoutePill } from "@/components/ui/Badges";
import { ModeIcon } from "@/components/ui/ModeIcon";
import { FeedStatusBadge } from "@/components/ui/FeedStatusBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "@/components/ui/DataState";
import { useLiveFeedStatus } from "@/hooks/useRealtime";
import { useOperators, useRouteModeCounts, useRoutes } from "@/hooks/useTransport";

export function RoutesPage() {
  const [filter, setFilter] = useState<"all" | "rail" | "bus">("all");
  const [operatorId, setOperatorId] = useState<string>("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const pageSize = 24;

  useEffect(() => {
    const id = window.setTimeout(() => {
      setQuery(search);
      setPage(0);
    }, 250);
    return () => window.clearTimeout(id);
  }, [search]);

  useEffect(() => {
    setPage(0);
  }, [filter, operatorId]);

  const operatorsQuery = useOperators();
  const routesQuery = useRoutes({
    operatorId: operatorId || null,
    group: filter,
    query,
    page,
    pageSize,
  });
  const feedQuery = useLiveFeedStatus();

  const routes = routesQuery.data?.routes ?? [];
  const total = routesQuery.data?.total ?? 0;
  const operators = operatorsQuery.data ?? [];
  const modeCounts = useRouteModeCounts().data ?? {};

  const hasMore = (page + 1) * pageSize < total;

  return (
    <div className="mx-auto w-full max-w-[1200px]">
      <PageHeader
        eyebrow="Network"
        title="Routes & lines"
        description={`${total ? `${total.toLocaleString()} official GTFS routes` : "Official GTFS routes"} from data.gov.my. Live vehicle tracking appears only where the operator publishes a realtime feed.`}
        actions={
          <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
            {(["all", "rail", "bus"] as const).map((option) => (
              <button
                key={option}
                onClick={() => setFilter(option)}
                aria-pressed={filter === option}
                className={clsx(
                  "rounded-lg px-3.5 py-2 text-[12px] font-semibold capitalize transition-colors",
                  filter === option ? "bg-navy text-white" : "text-muted hover:text-ink"
                )}
              >
                {option === "all" ? "All routes" : option === "rail" ? "Rail" : "Bus"}
              </button>
            ))}
          </div>
        }
      />

      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search route number or name"
            aria-label="Search routes"
            className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-[12.5px] font-medium text-ink outline-none placeholder:text-muted/80 focus:border-green/50"
          />
        </div>
        <select
          value={operatorId}
          onChange={(event) => setOperatorId(event.target.value)}
          aria-label="Filter by operator"
          className="h-10 rounded-xl border border-line bg-surface px-3 text-[12px] font-medium text-ink outline-none focus:border-green/50"
        >
          <option value="">All operators</option>
          {operators.map((operator) => (
            <option key={operator.id} value={operator.id}>
              {operator.shortName}
            </option>
          ))}
        </select>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div>
          {routesQuery.error ? (
            <ErrorBlock message={routesQuery.error} onRetry={routesQuery.reload} />
          ) : routesQuery.loading && !routesQuery.data ? (
            <LoadingBlock rows={6} />
          ) : routes.length === 0 ? (
            <EmptyBlock
              title="No routes match these filters"
              hint="Try clearing the search or choosing another operator and mode."
            />
          ) : (
            <>
              <div className="mb-2.5 flex items-center justify-between">
                <h2 className="text-[13px] font-bold tracking-tight text-ink">
                  {filter === "bus" ? "Bus routes" : filter === "rail" ? "Rail lines" : "Routes"}
                </h2>
                <span className="text-[10.5px] text-muted">
                  Showing {routes.length} of {total}
                </span>
              </div>
              <div className="grid gap-2.5 sm:grid-cols-2">
                {routes.map((route) =>
                  route.mode === "bus" ? (
                    <Link
                      key={route.id}
                      to={`/routes/${encodeURIComponent(route.id)}`}
                      className="pressable group flex items-center gap-3 rounded-xl border border-line bg-surface p-3.5 hover:border-line-strong"
                    >
                      <RoutePill label={route.shortName} colour={route.colour} size="lg" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13.5px] font-semibold text-ink">{route.name}</p>
                        <p className="mt-0.5 truncate text-[11.5px] text-muted">
                          {route.operator} · {route.stopCount ?? 0} stops
                        </p>
                        <div className="mt-1.5 flex items-center gap-2">
                          {route.hasRealtime ? (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-green-700 dark:text-green">
                              <Radio className="size-3" /> Vehicle positions
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted">Scheduled only</span>
                          )}
                        </div>
                      </div>
                      <ArrowRight className="size-4 shrink-0 text-muted/50 transition-transform group-hover:translate-x-0.5" />
                    </Link>
                  ) : (
                    <Link
                      key={route.id}
                      to={`/routes/${encodeURIComponent(route.id)}`}
                      className="pressable group relative overflow-hidden rounded-xl border border-line bg-surface p-4 hover:border-line-strong"
                    >
                      <span
                        className="absolute inset-x-0 top-0 h-1"
                        style={{ backgroundColor: route.colour }}
                      />
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <RoutePill label={route.shortName} colour={route.colour} size="lg" />
                          <div className="min-w-0">
                            <p className="truncate text-[13.5px] font-bold leading-tight text-ink">
                              {route.name}
                            </p>
                            <p className="mt-0.5 truncate text-[11.5px] text-muted">
                              {route.operator}
                            </p>
                          </div>
                        </div>
                        <ArrowRight className="mt-1 size-4 shrink-0 text-muted/50 transition-transform group-hover:translate-x-0.5" />
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11.5px] text-muted">
                        <span className="num inline-flex items-center gap-1">
                          <TrainFront className="size-3" /> {route.stopCount ?? 0} stops
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <ModeIcon mode={route.mode} className="size-3" />{" "}
                          {modeMeta[route.mode].label}
                        </span>
                        {route.hasRealtime ? (
                          <span className="inline-flex items-center gap-1 font-semibold text-green-700 dark:text-green">
                            <Radio className="size-3" /> Live vehicles
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1">Scheduled only</span>
                        )}
                      </div>
                    </Link>
                  )
                )}
              </div>
              {hasMore && (
                <button
                  onClick={() => setPage((value) => value + 1)}
                  disabled={routesQuery.loading}
                  className="mt-4 h-9 w-full rounded-lg border border-line bg-surface text-[11.5px] font-semibold text-ink hover:border-line-strong disabled:opacity-60"
                >
                  {routesQuery.loading ? "Loading…" : "Load more routes"}
                </button>
              )}
            </>
          )}

          <section className="surface-card mt-6 p-4 sm:p-5">
            <h2 className="text-[13px] font-bold tracking-tight text-ink">
              Operators &amp; data sources
            </h2>
            <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
              Every documented data.gov.my GTFS feed is integrated under CC BY 4.0: KTMB,
              Prasarana rail and three bus categories, and nine BAS.MY regions. Only some operators
              publish a stable vehicle-position feed; none publish trip updates or official alerts.
            </p>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {operators.map((operator) => {
                const feed = feedQuery.data.find((item) => item.operator_id === operator.id);
                return (
                  <div key={operator.id} className="rounded-xl border border-line bg-surface-2 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate text-[12.5px] font-bold text-ink">{operator.shortName}</p>
                      {feed ? (
                        <FeedStatusBadge freshness={feed.freshness} />
                      ) : operator.hasRealtime ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-muted">
                          <CircleAlert className="size-3" /> No status yet
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-muted">
                          <CircleCheck className="size-3" /> Schedules only
                        </span>
                      )}
                    </div>
                    <p className="mt-1 text-[10.5px] text-muted">
                      {operator.region} · {operator.modes.map((mode) => modeMeta[mode].label).join(", ")}
                    </p>
                    <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                      {operator.hasRealtime
                        ? `${feed?.entity_count ?? 0} vehicle positions in the latest snapshot.`
                        : "No stable realtime vehicle-position feed is published."}
                    </p>
                  </div>
                );
              })}
              {!operators.length && (
                <p className="text-[11.5px] text-muted">
                  {operatorsQuery.loading ? "Loading operators…" : "No operators found."}
                </p>
              )}
            </div>
          </section>
        </div>

        <aside className="space-y-3 lg:sticky lg:top-24 lg:self-start">
          <div className="surface-card p-4">
            <h2 className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted">
              Transport modes
            </h2>
            <div className="mt-2.5 space-y-2.5">
              {(["mrt", "lrt", "monorail", "ktm", "erl", "bus"] as const).map((mode) => (
                <div key={mode} className="flex items-center gap-2.5">
                  <span
                    className="flex size-7 items-center justify-center rounded-md"
                    style={{ backgroundColor: `${modeMeta[mode].colour}1A`, color: modeMeta[mode].colour }}
                  >
                    <ModeIcon mode={mode} className="size-3.5" />
                  </span>
                  <span className="flex-1 text-[12px] font-medium text-ink">{modeMeta[mode].label}</span>
                  <span className="text-[10.5px] text-muted">
                    {modeCounts[mode] ?? 0} routes
                  </span>
                </div>
              ))}
            </div>
          </div>
          <div className="surface-card p-4">
            <h2 className="flex items-center gap-2 text-[12px] font-bold text-ink">
              <Building2 className="size-3.5 text-muted" /> About this data
            </h2>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
              Routes, stops and timetables are ingested from official GTFS static feeds. Vehicle
              positions come from the official GTFS Realtime feeds where available. No live arrival
              prediction or fare data is invented.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
