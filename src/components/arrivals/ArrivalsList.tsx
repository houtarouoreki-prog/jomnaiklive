import clsx from "clsx";
import { Clock3, Info } from "lucide-react";
import type { Arrival, Mode } from "@/lib/types";
import { useApp } from "@/context/AppContext";
import { RoutePill, SourceBadge } from "@/components/ui/Badges";
import { formatClock } from "@/lib/geo";
import { useScheduledArrivals } from "@/hooks/useTransport";
import { ErrorBlock, LoadingBlock } from "@/components/ui/DataState";

function ArrivalRow({ arrival, dense }: { arrival: Arrival; dense?: boolean }) {
  return (
    <li className={clsx("flex items-center gap-3", dense ? "py-2" : "py-2.5")}>
      <RoutePill label={arrival.routeLabel} colour={arrival.colour} size={dense ? "sm" : "md"} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-semibold leading-tight text-ink">
          to {arrival.destination}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="truncate text-[10.5px] font-medium text-muted">{arrival.operator}</span>
          <SourceBadge source="scheduled" status="normal" delayMinutes={0} />
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="num flex items-baseline justify-end gap-1 leading-none">
          <span className="text-[18px] font-bold tracking-tight text-ink">
            {arrival.minutes <= 0 ? "Now" : arrival.minutes}
          </span>
          {arrival.minutes > 0 && <span className="text-[10px] font-medium text-muted">min</span>}
        </p>
        <p className="num mt-1 text-[10.5px] text-muted">{formatClock(arrival.expectedAt)}</p>
      </div>
    </li>
  );
}

export function ArrivalsList({
  stopId,
  dense,
  limit,
  modes,
  liveOnly,
  emptyHint,
}: {
  stopId: string;
  dense?: boolean;
  limit?: number;
  modes?: Mode[];
  liveOnly?: boolean;
  emptyHint?: string;
}) {
  const { prefs } = useApp();
  const { data, error, loading, reload } = useScheduledArrivals(stopId);

  if (liveOnly ?? prefs.liveOnly) {
    return (
      <div className="flex flex-col items-start gap-2 rounded-xl border border-dashed border-line bg-surface-2 px-4 py-5">
        <span className="flex size-8 items-center justify-center rounded-full bg-surface-3 text-muted">
          <Info className="size-4" />
        </span>
        <p className="text-[13px] font-semibold text-ink">Live arrival predictions are unavailable</p>
        <p className="text-[12px] leading-relaxed text-muted">
          The official GTFS Realtime feeds publish vehicle positions only. Turn off “Live arrivals
          only” in Settings to see scheduled departures from GTFS static data.
        </p>
      </div>
    );
  }

  if (loading && !data) return <LoadingBlock rows={4} />;
  if (error) return <ErrorBlock message={error} onRetry={reload} />;

  const activeModes = modes ?? prefs.modes;
  const arrivals = (data ?? [])
    .filter((arrival) => activeModes.includes(arrival.mode))
    .slice(0, limit ?? 12);

  if (!arrivals.length) {
    return (
      <div className="rounded-xl border border-dashed border-line bg-surface-2 px-4 py-5">
        <p className="text-[13px] font-semibold text-ink">No upcoming scheduled departures</p>
        <p className="mt-1 text-[12px] leading-relaxed text-muted">
          {emptyHint ??
            "No scheduled services are due in the next two hours in the official GTFS timetable."}
        </p>
      </div>
    );
  }

  return (
    <div>
      <ul className="divide-y divide-line/80" aria-live="polite" aria-label="Scheduled departures">
        {arrivals.map((arrival) => (
          <ArrivalRow key={arrival.id} arrival={arrival} dense={dense} />
        ))}
      </ul>
      <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-muted">
        <Clock3 className="mt-0.5 size-3 shrink-0" />
        Scheduled times from GTFS static data, not live predictions or official trip updates.
      </p>
    </div>
  );
}
