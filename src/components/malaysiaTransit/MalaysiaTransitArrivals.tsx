import clsx from "clsx";
import { Clock3, Info, Radio } from "lucide-react";
import type { MalaysiaTransitArrival } from "@/lib/api/malaysiaTransit";
import { useApp } from "@/context/AppContext";
import { RoutePill } from "@/components/ui/Badges";

function confidenceLabel(confidence: string | null): string | null {
  if (!confidence) return null;
  const value = confidence.toLowerCase();
  if (value === "high" || value === "medium" || value === "low") {
    return `${value} confidence`;
  }
  return null;
}

function ArrivalRow({
  arrival,
  dense,
}: {
  arrival: MalaysiaTransitArrival;
  dense?: boolean;
}) {
  const distanceKm =
    arrival.distanceM === null ? null : Math.max(0, arrival.distanceM) / 1000;
  return (
    <li className={clsx("flex items-center gap-3", dense ? "py-2" : "py-2.5")}>
      <RoutePill
        label={arrival.routeShortName}
        colour={arrival.colour}
        size={dense ? "sm" : "md"}
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13.5px] font-semibold leading-tight text-ink">
          to {arrival.destination}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="truncate text-[11px] font-medium text-muted">
            {arrival.providerName}
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-green-700 dark:text-green">
            <Radio className="size-3" />
            {arrival.isRealtime ? "Live estimate" : "Estimate"}
          </span>
          {confidenceLabel(arrival.confidence) && (
            <span className="text-[11px] text-muted">{confidenceLabel(arrival.confidence)}</span>
          )}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="num flex items-baseline justify-end gap-1 leading-none">
          <span className="text-[18px] font-bold tracking-tight text-ink">
            {arrival.etaMinutes === null
              ? "—"
              : arrival.etaMinutes <= 0
                ? "Due"
                : arrival.etaMinutes}
          </span>
          {arrival.etaMinutes !== null && arrival.etaMinutes > 0 && (
            <span className="text-[10px] font-medium text-muted">min</span>
          )}
        </p>
        <p className="mt-1 text-[11px] text-muted">
          {distanceKm === null
            ? "distance not reported"
            : `${distanceKm.toFixed(1)} km away`}
        </p>
      </div>
    </li>
  );
}

/**
 * Arrival estimates supplied by MalaysiaTransit.
 *
 * These are model estimates based on live vehicle positions, not official trip
 * updates and not GTFS scheduled times. The copy and the separate component
 * keep them visibly distinct from the scheduled departures board.
 */
export function MalaysiaTransitArrivals({
  arrivals,
  dense,
  limit,
  emptyHint,
}: {
  arrivals: MalaysiaTransitArrival[];
  dense?: boolean;
  limit?: number;
  emptyHint?: string;
}) {
  const { prefs } = useApp();
  const visible = arrivals
    .filter((arrival) => prefs.modes.includes(arrival.mode))
    .slice(0, limit ?? 12);

  if (!visible.length) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-surface-2 px-4 py-5">
        <p className="text-[13px] font-semibold text-ink">No live arrival estimates right now</p>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">
          {emptyHint ??
            "MalaysiaTransit has not published an approaching vehicle for this stop. Estimates appear when a vehicle is in service towards it."}
        </p>
      </div>
    );
  }

  return (
    <div>
      <ul className="divide-y divide-line/80" aria-live="polite" aria-label="MalaysiaTransit arrival estimates">
        {visible.map((arrival) => (
          <ArrivalRow key={arrival.id} arrival={arrival} dense={dense} />
        ))}
      </ul>
      <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-muted">
        <Info className="mt-0.5 size-3 shrink-0" />
        Live arrival estimates calculated by MalaysiaTransit from vehicle positions. These are not
        official trip updates and can differ from the GTFS timetable.
      </p>
    </div>
  );
}

export function MalaysiaTransitArrivalsFooter({
  updatedAt,
  onRefresh,
  loading,
}: {
  updatedAt: string | null;
  onRefresh: () => void;
  loading: boolean;
}) {
  return (
    <div className="flex items-center justify-between text-[10px] text-muted">
      <span className="inline-flex items-center gap-1">
        <Clock3 className="size-3" />
        {updatedAt ? `Updated ${new Date(updatedAt).toLocaleTimeString("en-MY")}` : "Waiting for data"}
      </span>
      <button
        onClick={onRefresh}
        disabled={loading}
        className="inline-flex items-center gap-1 font-semibold text-green-700 hover:underline disabled:opacity-50 dark:text-green"
      >
        Refresh estimates
      </button>
    </div>
  );
}
