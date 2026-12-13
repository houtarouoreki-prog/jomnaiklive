import { Link } from "react-router-dom";
import clsx from "clsx";
import {
  Accessibility,
  Bookmark,
  BookmarkCheck,
  Navigation,
  TrainFront,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { formatKm, haversineKm } from "@/lib/geo";
import type { Stop } from "@/lib/types";
import { RoutePill, StatusPill } from "@/components/ui/Badges";
import { ArrivalsList } from "@/components/arrivals/ArrivalsList";
import { useStopRoutes } from "@/hooks/useTransport";

export function StopDetails({
  stop,
  onClose,
  className,
  showFooter = true,
}: {
  stop: Stop;
  onClose?: () => void;
  className?: string;
  showFooter?: boolean;
}) {
  const { location, savedPlaces, addSavedPlace, removeSavedPlace, pushToast } = useApp();
  const distanceKm = haversineKm(location, stop);
  const { data: fetchedRoutes } = useStopRoutes(stop.id);
  const lines = fetchedRoutes?.length ? fetchedRoutes : (stop.routes ?? []);
  const saved = savedPlaces.find(
    (place) => place.kind === "favourite" && (place.stopId === stop.id || place.name === stop.name)
  );

  const toggleSaved = () => {
    if (saved) {
      removeSavedPlace(saved.id);
      pushToast("Removed from saved places");
    } else {
      addSavedPlace({
        kind: "favourite",
        label: stop.name,
        name: stop.name,
        lat: stop.lat,
        lng: stop.lng,
        mode: stop.modes[0],
        stopId: stop.id,
      });
      pushToast("Saved to your places");
    }
  };

  return (
    <div className={clsx("flex h-full flex-col", className)}>
      <div className="border-b border-line px-5 pb-4 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl bg-live-soft text-live-ink">
              {stop.kind === "rail" ? <TrainFront className="size-5" /> : <Navigation className="size-5" />}
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                {stop.kind === "rail" ? "Train station" : "Bus stop"}
                {stop.platformCode ? ` · ${stop.platformCode}` : ""}
              </p>
              <h2 className="mt-0.5 truncate text-[19px] font-bold tracking-[-0.02em] text-ink">
                {stop.name}
              </h2>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted">
                <span>{formatKm(distanceKm)} away</span>
                <span aria-hidden>·</span>
                <span>~{Math.max(1, Math.round((distanceKm / 4.7) * 60))} min walk</span>
                {stop.accessible && (
                  <span className="inline-flex items-center gap-1 text-green-700 dark:text-green">
                    <Accessibility className="size-3.5" /> Step-free
                  </span>
                )}
              </div>
              <p className="mt-1 text-[10.5px] text-muted">{stop.town}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            <button
              onClick={toggleSaved}
              aria-label={saved ? "Remove from saved places" : "Save this stop"}
              aria-pressed={Boolean(saved)}
              className={clsx(
                "flex size-9 items-center justify-center rounded-lg border transition-colors",
                saved
                  ? "border-green/30 bg-live-soft text-live-ink"
                  : "border-line text-muted hover:border-line-strong hover:text-ink"
              )}
            >
              {saved ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
            </button>
            {onClose && (
              <button
                onClick={onClose}
                aria-label="Close station details"
                className="flex size-9 items-center justify-center rounded-lg border border-line text-muted hover:text-ink"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
        </div>

        <div className="mt-3.5 flex flex-wrap gap-1.5">
          {lines.map((line) => (
            <span
              key={line.id}
              className="inline-flex items-center gap-1.5 rounded-md border border-line bg-surface-2 py-1 pl-1 pr-2 text-[11px] font-medium text-ink"
            >
              <RoutePill label={line.shortName} colour={line.colour} size="sm" />
              <span className="max-w-[180px] truncate">{line.name}</span>
            </span>
          ))}
          {!lines.length && (
            <span className="text-[11px] text-muted">No route membership recorded for this stop.</span>
          )}
        </div>

        <div className="mt-3.5 grid grid-cols-2 gap-2">
          <Link
            to={`/planner?to=${stop.lat},${stop.lng}&name=${encodeURIComponent(stop.name)}`}
            className="pressable inline-flex h-9 items-center justify-center gap-2 rounded-lg bg-brand px-3 text-[12.5px] font-semibold text-white hover:bg-brand-600"
          >
            <Navigation className="size-3.5" /> Plan a trip here
          </Link>
          <Link
            to={lines[0] ? `/routes/${encodeURIComponent(lines[0].id)}` : "/routes"}
            className="pressable inline-flex h-9 items-center justify-center gap-2 rounded-lg border border-line-strong px-3 text-[12.5px] font-semibold text-ink hover:border-green/50 hover:text-green-700 dark:hover:text-green"
          >
            <TrainFront className="size-3.5" /> View routes
          </Link>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-5 py-4 scrollbar-thin">
        <div className="mb-1 flex items-center justify-between">
          <h3 className="text-[13px] font-bold tracking-tight text-ink">Scheduled departures</h3>
          {stop.modes[0] && <StatusPill status="normal" className="bg-surface-2 text-muted" />}
        </div>
        <p className="mb-2 text-[11.5px] leading-relaxed text-muted">
          Timetable departures from the official GTFS feed. No live arrival prediction is shown
          because the realtime feeds do not publish trip updates.
        </p>
        <ArrivalsList stopId={stop.id} />
      </div>

      {showFooter && (
        <div className="border-t border-line px-5 py-3">
          <div className="flex items-center justify-between text-[10.5px] text-muted">
            <span>GTFS static timetable</span>
            <span>Times may change</span>
          </div>
        </div>
      )}
    </div>
  );
}
