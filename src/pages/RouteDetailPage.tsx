import { useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import clsx from "clsx";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Clock3,
  MapPin,
  Radio,
  Route as RouteIcon,
  TrainFront,
  TriangleAlert,
} from "lucide-react";
import {
  useAlerts,
  useRoute,
  useRouteSchedule,
  useRouteShape,
  useRouteStops,
} from "@/hooks/useTransport";
import { useLiveVehicles } from "@/hooks/useRealtime";
import { haversineKm, formatRelative } from "@/lib/geo";
import { RoutePill } from "@/components/ui/Badges";
import { ModeIcon } from "@/components/ui/ModeIcon";
import { Button } from "@/components/ui/Button";
import { TransitMap, type MapRouteLine } from "@/components/map/TransitMap";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "@/components/ui/DataState";

export function RouteDetailPage() {
  const { lineId = "" } = useParams();
  const navigate = useNavigate();
  const routeQuery = useRoute(lineId);
  const route = routeQuery.data;
  const stopsQuery = useRouteStops(route);
  const shapeQuery = useRouteShape(route?.id ?? null);
  const scheduleQuery = useRouteSchedule(route?.id);
  const vehiclesQuery = useLiveVehicles();
  const alertsQuery = useAlerts();

  const stops = stopsQuery.data ?? [];
  const shape = shapeQuery.data ?? [];
  const routeVehicles = (vehiclesQuery.data ?? []).filter(
    (vehicle) => vehicle.routeId === route?.id
  );
  const activeVehicles = routeVehicles.filter((vehicle) => !vehicle.stale);

  const distanceKm = useMemo(() => {
    if (shape.length > 1) {
      return shape.reduce((sum, point, index) => {
        if (index === 0) return 0;
        const previous = shape[index - 1];
        return sum + haversineKm({ lat: previous.lat, lng: previous.lng }, { lat: point.lat, lng: point.lng });
      }, 0);
    }
    return stops.reduce((sum, stop, index) => {
      if (index === 0) return 0;
      return sum + haversineKm(stops[index - 1], stop);
    }, 0);
  }, [shape, stops]);

  if (routeQuery.loading && !route) {
    return (
      <div className="mx-auto w-full max-w-[1000px]">
        <LoadingBlock rows={4} />
      </div>
    );
  }

  if (routeQuery.error) {
    return (
      <div className="mx-auto mt-6 max-w-lg">
        <ErrorBlock message={routeQuery.error} onRetry={routeQuery.reload} />
      </div>
    );
  }

  if (!route) {
    return (
      <div className="surface-card mx-auto mt-6 max-w-lg px-6 py-12 text-center">
        <h1 className="text-[18px] font-bold text-ink">Route not found</h1>
        <p className="mt-1.5 text-[12.5px] text-muted">
          This route is not present in the official GTFS data.
        </p>
        <Link
          to="/routes"
          className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-brand px-4 text-[12.5px] font-semibold text-white"
        >
          <ArrowLeft className="size-3.5" /> All routes
        </Link>
      </div>
    );
  }

  const alerts = (alertsQuery.data ?? []).filter(
    (alert) => alert.active && alert.affects.lines?.includes(route.id)
  );
  const lastStop = stops[stops.length - 1];
  const direction = stopsQuery.data?.length ? "Representative direction" : null;
  const mapRoutes: MapRouteLine[] = shape.length
    ? [{ id: route.id, label: route.shortName, colour: route.colour, mode: route.mode, points: shape }]
    : [];
  const dayLabels: Record<string, string> = {
    mon: "Mon", tue: "Tue", wed: "Wed", thu: "Thu", fri: "Fri", sat: "Sat", sun: "Sun",
  };

  return (
    <div className="mx-auto w-full max-w-[1000px]">
      <button
        onClick={() => navigate(-1)}
        className="mb-4 inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-ink"
      >
        <ArrowLeft className="size-3.5" /> Back
      </button>

      <div className="surface-card overflow-hidden">
        <div className="h-1.5 w-full" style={{ backgroundColor: route.colour }} />
        <div className="p-5 sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-3.5">
              <RoutePill
                label={route.shortName}
                colour={route.colour}
                size="lg"
                className="mt-0.5 size-12 text-[15px]"
              />
              <div className="min-w-0">
                <p className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-muted">
                  {route.operator}
                </p>
                <h1 className="mt-0.5 text-[24px] font-extrabold tracking-[-0.03em] text-ink">
                  {route.name}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[10.5px] font-medium text-muted">
                    <ModeIcon mode={route.mode} className="size-3" /> {route.mode.toUpperCase()}
                  </span>
                  <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[10.5px] font-medium text-muted">
                    GTFS route {route.sourceId ?? route.id}
                  </span>
                  {route.hasRealtime ? (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-green-700 dark:text-green">
                      <Radio className="size-3" /> {activeVehicles.length} live vehicle
                      {activeVehicles.length === 1 ? "" : "s"}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10.5px] font-medium text-muted">
                      <Clock3 className="size-3" /> Scheduled only
                    </span>
                  )}
                </div>
              </div>
            </div>
            <Link
              to={
                lastStop
                  ? `/planner?to=${lastStop.lat},${lastStop.lng}&name=${encodeURIComponent(lastStop.name)}`
                  : "/planner"
              }
              className="pressable inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-line-strong px-3 text-[12px] font-semibold text-ink hover:border-green/50 hover:text-green-700 dark:hover:text-green"
            >
              Plan a trip <ArrowUpRight className="size-3.5" />
            </Link>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-line pt-4 sm:grid-cols-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-muted">Stops</p>
              <p className="num mt-0.5 text-[16px] font-bold text-ink">
                {stops.length || route.stopCount || 0}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-muted">Length</p>
              <p className="num mt-0.5 text-[16px] font-bold text-ink">
                {distanceKm > 0 ? distanceKm.toFixed(1) : "—"}{" "}
                {distanceKm > 0 && <span className="text-[11px] font-medium text-muted">km</span>}
              </p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-muted">
                Shape points
              </p>
              <p className="num mt-0.5 text-[16px] font-bold text-ink">{shape.length || "—"}</p>
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.07em] text-muted">Direction</p>
              <p className="mt-1 text-[11.5px] font-semibold text-ink">{direction ?? "Not available"}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_300px]">
        <section className="surface-card overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-5 py-3.5">
            <div>
              <h2 className="text-[13px] font-bold tracking-tight text-ink">Stops in sequence</h2>
              <p className="mt-0.5 text-[10.5px] text-muted">
                Derived from GTFS stop_times for a representative trip.
              </p>
            </div>
            {lastStop && (
              <span className="hidden text-[10.5px] text-muted sm:block">
                towards {lastStop.name}
              </span>
            )}
          </div>

          {stopsQuery.loading && !stopsQuery.data ? (
            <div className="p-5">
              <LoadingBlock rows={5} />
            </div>
          ) : stopsQuery.error ? (
            <div className="p-5">
              <ErrorBlock message={stopsQuery.error} onRetry={stopsQuery.reload} />
            </div>
          ) : stops.length === 0 ? (
            <div className="p-5">
              <EmptyBlock
                title="No ordered stop sequence available"
                hint="The GTFS feed did not include stop_times for a representative trip on this route."
              />
            </div>
          ) : (
            <ol className="relative px-5 py-4">
              <span
                className="absolute bottom-6 left-[27px] top-6 w-[2px] rounded-full"
                style={{ backgroundColor: `${route.colour}55` }}
              />
              {stops.map((stop, index) => (
                <li key={stop.id} className="relative">
                  <Link
                    to={`/stop/${encodeURIComponent(stop.id)}`}
                    className="group flex items-start gap-3.5 rounded-lg py-1.5 pl-0 pr-2 hover:bg-surface-2"
                  >
                    <span
                      className={clsx(
                        "relative z-[1] mt-1 size-4 shrink-0 rounded-full border-[3px] bg-surface",
                        index === 0 || index === stops.length - 1 ? "size-4" : ""
                      )}
                      style={{ borderColor: route.colour }}
                    />
                    <span className="min-w-0 flex-1 pb-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="text-[12.5px] font-semibold text-ink group-hover:text-green-700 dark:group-hover:text-green">
                          {stop.name}
                        </span>
                        {index === 0 && (
                          <span className="rounded bg-mint px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-live-ink">
                            Origin
                          </span>
                        )}
                        {index === stops.length - 1 && (
                          <span className="rounded bg-navy px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wide text-white">
                            Terminus
                          </span>
                        )}
                      </span>
                      <span className="mt-0.5 block text-[10.5px] text-muted">
                        Stop {index + 1} · {stop.id.split(":").pop()}
                      </span>
                    </span>
                    <ArrowRight className="mt-1 size-3.5 shrink-0 text-muted/40" />
                  </Link>
                </li>
              ))}
            </ol>
          )}
        </section>

        <aside className="space-y-3">
          <div className="surface-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-[12px] font-bold text-ink">Route shape</h2>
              <RouteIcon className="size-3.5 text-muted" />
            </div>
            <div className="h-[240px]">
              {shape.length > 1 || stops.length > 1 ? (
                <TransitMap
                  stops={stops}
                  routes={mapRoutes}
                  fitPoints={shape.length > 1 ? shape : stops}
                  compactControls
                  className="h-full"
                />
              ) : (
                <div className="flex h-full items-center justify-center px-4 text-center text-[11.5px] text-muted">
                  No shape geometry is available for this route.
                </div>
              )}
            </div>
            <p className="border-t border-line px-4 py-2.5 text-[10px] leading-relaxed text-muted">
              Geometry from GTFS shapes.txt when supplied by the operator.
            </p>
          </div>

          <div className="surface-card overflow-hidden">
            <div className="flex items-center justify-between border-b border-line px-4 py-3">
              <h2 className="text-[12px] font-bold text-ink">Scheduled service</h2>
              <Clock3 className="size-3.5 text-muted" />
            </div>
            <div className="p-4">
              {scheduleQuery.loading && !scheduleQuery.data ? (
                <LoadingBlock rows={2} />
              ) : scheduleQuery.error ? (
                <ErrorBlock message={scheduleQuery.error} onRetry={scheduleQuery.reload} />
              ) : (scheduleQuery.data ?? []).length ? (
                <div className="space-y-3">
                  {(scheduleQuery.data ?? []).map((entry) => (
                    <div key={entry.direction_id} className="rounded-lg bg-surface-2 p-3">
                      <p className="line-clamp-2 text-[11.5px] font-semibold text-ink">
                        {entry.headsign ?? `Direction ${entry.direction_id}`}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between text-[11px]">
                        <span className="num text-muted">First</span>
                        <span className="num font-semibold text-ink">
                          {entry.first_departure ?? "—"}
                        </span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[11px]">
                        <span className="num text-muted">Last</span>
                        <span className="num font-semibold text-ink">
                          {entry.last_departure ?? "—"}
                        </span>
                      </div>
                      <p className="mt-1.5 text-[10px] leading-relaxed text-muted">
                        {(entry.days ?? "").split(",").filter(Boolean).map((day) => dayLabels[day] ?? day).join(" · ") || "Operating days not published"}
                        {entry.frequency_based ? " · frequency-based" : ` · ${entry.trip_count} scheduled trips`}
                      </p>
                    </div>
                  ))}
                  <p className="text-[10px] leading-relaxed text-muted">
                    From GTFS calendar.txt, calendar_dates.txt and frequencies.txt. Times may pass
                    midnight; service exceptions are respected.
                  </p>
                </div>
              ) : (
                <p className="text-[11px] leading-relaxed text-muted">
                  No published timetable rows were found for this route.
                </p>
              )}
            </div>
          </div>

          <div className="surface-card p-4">
            <h2 className="text-[12px] font-bold uppercase tracking-[0.08em] text-muted">
              Live vehicles on this route
            </h2>
            {routeVehicles.length ? (
              <div className="mt-2.5 space-y-1.5">
                {routeVehicles.slice(0, 6).map((vehicle) => (
                  <div
                    key={vehicle.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-surface-2 px-2.5 py-2"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-[11.5px] font-semibold text-ink">{vehicle.label}</p>
                      <p className="text-[10px] text-muted">
                        {vehicle.reportedAt ? formatRelative(vehicle.reportedAt) : "reported time absent"}
                      </p>
                    </div>
                    <span
                      className={clsx(
                        "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide",
                        vehicle.stale
                          ? "bg-amber/15 text-amber-ink"
                          : "bg-live-soft text-live-ink"
                      )}
                    >
                      {vehicle.stale ? "Stale" : "Live"}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
                {route.hasRealtime
                  ? "No vehicle from the latest snapshots is currently reporting this route."
                  : "This operator does not publish a stable realtime vehicle-position feed."}
              </p>
            )}
          </div>

          {alerts.length > 0 && (
            <div className="rounded-xl border border-amber/35 bg-amber/[0.06] p-4">
              <h2 className="text-[12px] font-bold text-ink">On this route</h2>
              {alerts.map((alert) => (
                <div key={alert.id} className="mt-2">
                  <p className="text-[11.5px] font-semibold text-ink">{alert.title}</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-muted">{alert.detail}</p>
                  <p className="mt-1 text-[10px] text-muted">
                    Updated {formatRelative(alert.updatedAt)}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="surface-card p-4">
            <h2 className="flex items-center gap-1.5 text-[12px] font-bold text-ink">
              <TriangleAlert className="size-3.5 text-amber" /> Data limitations
            </h2>
            <p className="mt-1.5 text-[11px] leading-relaxed text-muted">
              GTFS static does not include an official headway or service-status field. Departures
              are shown from stop_times, and live arrival predictions are unavailable because the
              feeds do not publish trip updates.
            </p>
            <Button
              variant="secondary"
              size="sm"
              className="mt-2.5 w-full"
              onClick={() => navigate("/")}
            >
              <MapPin className="size-3.5" /> View live map
            </Button>
          </div>

          <div className="flex items-center gap-2 px-1 text-[10px] text-muted">
            <TrainFront className="size-3" />
            Source: data.gov.my GTFS · CC BY 4.0
          </div>
        </aside>
      </div>
    </div>
  );
}
