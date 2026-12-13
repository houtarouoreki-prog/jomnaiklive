import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, MapPin, Navigation } from "lucide-react";
import { StopDetails } from "@/components/stops/StopDetails";
import { NearbyStopCard } from "@/components/stops/NearbyStopCard";
import { Button } from "@/components/ui/Button";
import { RoutePill } from "@/components/ui/Badges";
import { ErrorBlock, LoadingBlock } from "@/components/ui/DataState";
import { useAlerts, useNearbyStops, useStop, useStopRoutes } from "@/hooks/useTransport";
import { formatRelative } from "@/lib/geo";

export function StopPage() {
  const { stopId = "" } = useParams();
  const navigate = useNavigate();
  const stopQuery = useStop(stopId);
  const routesQuery = useStopRoutes(stopId);
  const alertsQuery = useAlerts();
  const stop = stopQuery.data;

  const nearbyQuery = useNearbyStops({
    lat: stop?.lat ?? 0,
    lng: stop?.lng ?? 0,
    radiusM: 1200,
    limit: 6,
    enabled: Boolean(stop),
  });

  if (stopQuery.loading && !stop) {
    return (
      <div className="mx-auto w-full max-w-[1200px]">
        <LoadingBlock rows={4} />
      </div>
    );
  }

  if (stopQuery.error) {
    return (
      <div className="mx-auto mt-6 max-w-lg">
        <ErrorBlock message={stopQuery.error} onRetry={stopQuery.reload} />
      </div>
    );
  }

  if (!stop) {
    return (
      <div className="surface-card mx-auto mt-6 max-w-lg px-6 py-12 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-surface-3 text-muted">
          <MapPin className="size-5" />
        </span>
        <h1 className="mt-3 text-[18px] font-bold text-ink">Stop not found</h1>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
          This stop is not present in the official GTFS data, or the link is out of date.
        </p>
        <Link
          to="/"
          className="mt-4 inline-flex h-9 items-center gap-2 rounded-lg bg-brand px-4 text-[12.5px] font-semibold text-white hover:bg-brand-600"
        >
          <ArrowLeft className="size-3.5" /> Back to the live map
        </Link>
      </div>
    );
  }

  const nearby = (nearbyQuery.data ?? []).filter((item) => item.stop.id !== stop.id);
  const alerts = (alertsQuery.data ?? []).filter(
    (alert) => alert.active && alert.affects.stops?.includes(stop.id)
  );
  const lines = (routesQuery.data ?? stop.routes ?? []).filter(
    (line, index, all) => all.findIndex((candidate) => candidate.id === line.id) === index
  );

  return (
    <div className="mx-auto w-full max-w-[1200px]">
      <div className="mb-4 flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-ink"
        >
          <ArrowLeft className="size-3.5" /> Back
        </button>
        <Link
          to={`/planner?to=${stop.lat},${stop.lng}&name=${encodeURIComponent(stop.name)}`}
          className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-green-700 hover:underline dark:text-green"
        >
          <Navigation className="size-3.5" /> Plan a trip to {stop.name}
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="surface-card overflow-hidden">
          <StopDetails stop={{ ...stop, routes: lines }} />
        </div>

        <div className="space-y-4">
          {alerts.length > 0 && (
            <div className="rounded-xl border border-amber/35 bg-amber/[0.07] p-4">
              <h2 className="text-[12px] font-bold uppercase tracking-[0.07em] text-amber-ink">
                Service update
              </h2>
              {alerts.map((alert) => (
                <div key={alert.id} className="mt-2 first:mt-2.5">
                  <p className="text-[12.5px] font-semibold text-ink">{alert.title}</p>
                  <p className="mt-1 text-[11.5px] leading-relaxed text-muted">{alert.detail}</p>
                  <p className="mt-1.5 text-[10.5px] text-muted">
                    Updated {formatRelative(alert.updatedAt)}
                  </p>
                </div>
              ))}
            </div>
          )}

          <div className="surface-card p-4">
            <h2 className="text-[13px] font-bold tracking-tight text-ink">Routes at this stop</h2>
            <div className="mt-2.5 space-y-2">
              {lines.map((line) => (
                <Link
                  key={line.id}
                  to={`/routes/${encodeURIComponent(line.id)}`}
                  className="flex items-center gap-2.5 rounded-lg px-1 py-1.5 hover:bg-surface-2"
                >
                  <RoutePill label={line.shortName} colour={line.colour} size="sm" />
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-ink">
                    {line.name}
                  </span>
                  <span className="text-[10.5px] text-muted">{line.stopCount ?? "—"} stops</span>
                </Link>
              ))}
              {!lines.length && (
                <p className="text-[11.5px] text-muted">
                  No route membership is recorded for this stop.
                </p>
              )}
            </div>
          </div>

          <div className="surface-card p-4">
            <h2 className="text-[13px] font-bold tracking-tight text-ink">Nearby</h2>
            <div className="mt-2.5 space-y-1.5">
              {nearby.map((item) => (
                <NearbyStopCard
                  key={item.stop.id}
                  item={item}
                  compact
                  onClick={() => navigate(`/stop/${encodeURIComponent(item.stop.id)}`)}
                />
              ))}
              {!nearby.length && !nearbyQuery.loading && (
                <p className="text-[11.5px] text-muted">No other stops within 1.2 km.</p>
              )}
            </div>
            <Button
              variant="ghost"
              size="sm"
              className="mt-2 w-full"
              onClick={() => navigate("/nearby")}
            >
              See all nearby transport
            </Button>
          </div>

          <p className="px-1 text-[10.5px] leading-relaxed text-muted">
            Stop, route and scheduled departure data comes from the official GTFS static feed
            (data.gov.my, CC BY 4.0). Live arrival predictions are not published upstream.
          </p>
        </div>
      </div>
    </div>
  );
}
