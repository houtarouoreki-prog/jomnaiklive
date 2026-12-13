import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, MapPin, Navigation, Radio } from "lucide-react";
import {
  MALAYSIA_TRANSIT_AREAS,
  type MalaysiaTransitArea,
} from "@/lib/api/malaysiaTransit";
import {
  useMalaysiaTransitArrivals,
  useMalaysiaTransitStatus,
} from "@/hooks/useMalaysiaTransit";
import { MalaysiaTransitArrivals, MalaysiaTransitArrivalsFooter } from "@/components/malaysiaTransit/MalaysiaTransitArrivals";
import { MalaysiaTransitDepartures } from "@/components/malaysiaTransit/MalaysiaTransitDepartures";
import { RoutePill } from "@/components/ui/Badges";
import { ModeIcon } from "@/components/ui/ModeIcon";
import { ErrorBlock, LoadingBlock } from "@/components/ui/DataState";

const AREA_SET = new Set<string>(MALAYSIA_TRANSIT_AREAS);

export function MalaysiaTransitStopPage() {
  const { area = "", stopId = "" } = useParams();
  const navigate = useNavigate();
  const validArea = AREA_SET.has(area);
  const arrivalsQuery = useMalaysiaTransitArrivals(
    validArea ? stopId : undefined,
    (validArea ? area : "penang") as MalaysiaTransitArea
  );
  const statusQuery = useMalaysiaTransitStatus(
    (validArea ? area : "penang") as MalaysiaTransitArea
  );
  const data = arrivalsQuery.data;

  if (!validArea) {
    return (
      <div className="surface-card mx-auto mt-6 max-w-lg px-6 py-12 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-surface-3 text-muted">
          <MapPin className="size-5" />
        </span>
        <h1 className="mt-3 text-[18px] font-bold text-ink">Unknown MalaysiaTransit area</h1>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
          The area in this link is not one of the provider service areas this app supports.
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

  if (arrivalsQuery.loading && !data) {
    return (
      <div className="mx-auto w-full max-w-[1200px]">
        <LoadingBlock rows={4} />
      </div>
    );
  }

  if (arrivalsQuery.error && !data) {
    return (
      <div className="mx-auto mt-6 max-w-lg">
        <ErrorBlock message={arrivalsQuery.error} onRetry={arrivalsQuery.refresh} />
      </div>
    );
  }

  if (!data) {
    return (
      <div className="surface-card mx-auto mt-6 max-w-lg px-6 py-12 text-center">
        <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-surface-3 text-muted">
          <MapPin className="size-5" />
        </span>
        <h1 className="mt-3 text-[18px] font-bold text-ink">Stop not found</h1>
        <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">
          MalaysiaTransit does not publish this stop, or the link is out of date.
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

  const lat = data.location?.lat ?? null;
  const lng = data.location?.lng ?? null;

  return (
    <div className="mx-auto w-full max-w-[1200px]">
      <div className="mb-4 flex items-center justify-between">
        <button
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 text-[12px] font-medium text-muted hover:text-ink"
        >
          <ArrowLeft className="size-3.5" /> Back
        </button>
        {lat !== null && lng !== null && (
          <Link
            to={`/planner?to=${lat},${lng}&name=${encodeURIComponent(data.stopName)}`}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-green-700 hover:underline dark:text-green"
          >
            <Navigation className="size-3.5" /> Plan a trip to {data.stopName}
          </Link>
        )}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="surface-card overflow-hidden">
          <div className="border-b border-line px-5 pb-4 pt-4">
            <div className="flex items-start gap-3">
              <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-live-soft text-live-ink">
                <Radio className="size-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[11.5px] font-semibold uppercase tracking-[0.08em] text-muted">
                  MalaysiaTransit stop{data.stopCode ? ` · ${data.stopCode}` : ""}
                </p>
                <h1 className="mt-1 truncate text-[22px] font-extrabold tracking-[-0.03em] text-ink sm:text-[26px]">
                  {data.stopName}
                </h1>
                <p className="mt-1 text-[11.5px] capitalize text-muted">
                  {data.area.replace(/-/g, " ")}
                  {data.isOriginTerminal ? " · origin terminal" : ""}
                  {data.gtfsStopId ? (
                    <>
                      {" · "}
                      <Link
                        to={`/stop/${encodeURIComponent(data.gtfsStopId)}`}
                        className="font-semibold text-green-700 hover:underline dark:text-green"
                      >
                        matched GTFS stop
                      </Link>
                    </>
                  ) : null}
                </p>
              </div>
            </div>

            {data.routes.length > 0 && (
              <div className="mt-3.5 flex flex-wrap gap-1.5">
                {data.routes.map((route) => (
                  <span
                    key={route.id}
                    className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2 py-1 pl-1 pr-2 text-[11px] font-medium text-ink"
                  >
                    <RoutePill label={route.shortName ?? route.id} colour={route.colour} size="sm" />
                    {route.longName && route.longName !== route.shortName && (
                      <span className="max-w-[180px] truncate">{route.longName}</span>
                    )}
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="px-5 py-4">
            <div className="mb-1 flex items-center justify-between">
              <h2 className="text-[13px] font-bold tracking-tight text-ink">
                Live arrival estimates
              </h2>
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-green-700 dark:text-green">
                <Radio className="size-3" /> MalaysiaTransit
              </span>
            </div>
            <p className="mb-3 text-[11.5px] leading-relaxed text-muted">
              Estimated from live vehicle positions by MalaysiaTransit. These are not official GTFS
              trip updates, and they are kept separate from scheduled departures.
            </p>

            {arrivalsQuery.error && (
              <p className="mb-3 rounded-lg border border-amber/35 bg-amber/[0.07] px-2.5 py-2 text-[10.5px] leading-relaxed text-amber-ink">
                The latest refresh failed ({arrivalsQuery.error}). Showing the last estimates
                received.
              </p>
            )}

            <MalaysiaTransitArrivals arrivals={data.arrivals} />

            <MalaysiaTransitDepartures
              departures={data.departures}
              ktmDepartures={data.ktmDepartures}
            />

            <div className="mt-3 border-t border-line pt-3">
              <MalaysiaTransitArrivalsFooter
                updatedAt={data.updatedAt}
                onRefresh={arrivalsQuery.refresh}
                loading={arrivalsQuery.loading}
              />
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="surface-card p-4">
            <h2 className="text-[13px] font-bold tracking-tight text-ink">Providers in this area</h2>
            <div className="mt-2.5 space-y-2">
              {statusQuery.data?.providers.map((provider) => (
                <div key={provider.id} className="flex items-center gap-2.5">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted">
                    <ModeIcon mode={provider.mode} className="size-3.5" />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-ink">
                    {provider.name}
                  </span>
                  <span
                    className={
                      provider.available
                        ? "text-[10.5px] font-semibold text-green-700 dark:text-green"
                        : "text-[10.5px] font-semibold text-amber"
                    }
                  >
                    {provider.available ? "Available" : "Degraded"}
                  </span>
                </div>
              ))}
              {!statusQuery.data?.providers.length && (
                <p className="text-[11.5px] text-muted">
                  {statusQuery.error
                    ? "Provider status is unavailable right now."
                    : "Loading provider status…"}
                </p>
              )}
            </div>
          </div>

          <p className="px-1 text-[10.5px] leading-relaxed text-muted">
            Live estimates and stop data come from MalaysiaTransit (TechMavie Digital). They are
            additive to the official GTFS static timetable and data.gov.my realtime feeds used
            elsewhere in JomNaikLive. This page uses MalaysiaTransit ids; a GTFS stop is linked only
            when the provider id resolves to an exact row in the official stops table.
          </p>
        </div>
      </div>
    </div>
  );
}
