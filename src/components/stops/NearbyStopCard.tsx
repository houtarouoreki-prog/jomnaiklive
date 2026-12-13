import clsx from "clsx";
import { Accessibility, ChevronRight, Navigation } from "lucide-react";
import type { NearbyResult } from "@/lib/api/transport";
import { formatKm } from "@/lib/geo";
import { RoutePill } from "@/components/ui/Badges";
import { ModeIcon } from "@/components/ui/ModeIcon";
import { modeMeta } from "@/lib/modeMeta";

export function NearbyStopCard({
  item,
  onClick,
  selected,
  compact,
}: {
  item: NearbyResult;
  onClick?: () => void;
  selected?: boolean;
  compact?: boolean;
}) {
  const routes = item.stop.routes ?? [];
  const primary = routes[0];
  const mode = item.stop.modes[0] ?? "bus";

  return (
    <button
      type="button"
      onClick={onClick}
      className={clsx(
        "pressable group flex w-full min-w-0 items-center gap-3 overflow-hidden rounded-xl border bg-surface px-3.5 py-3 text-left",
        selected
          ? "border-green/50 bg-mint/30 dark:bg-brand/10"
          : "border-line hover:border-line-strong hover:shadow-[0_10px_28px_-22px_rgba(17,42,52,0.5)]",
        compact ? "" : "sm:px-4 sm:py-3.5"
      )}
    >
      <span
        className="flex size-10 shrink-0 items-center justify-center rounded-xl"
        style={{
          backgroundColor: primary ? `${primary.colour}18` : `${modeMeta[mode].colour}18`,
          color: primary?.colour ?? modeMeta[mode].colour,
        }}
      >
        <ModeIcon mode={mode} className="size-[18px]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[13.5px] font-semibold text-ink">{item.stop.name}</span>
          {item.stop.accessible && (
            <Accessibility className="size-3 shrink-0 text-green" aria-label="Step-free access" />
          )}
        </span>
        <span className="mt-1 flex min-w-0 items-center gap-1.5 overflow-hidden">
          {routes.slice(0, 3).map((route) => (
            <RoutePill key={route.id} label={route.shortName} colour={route.colour} size="sm" />
          ))}
          {routes.length > 3 && (
            <span className="text-[10px] font-medium text-muted">+{routes.length - 3}</span>
          )}
          <span className="truncate text-[11px] text-muted">
            {routes.length ? `${routes.length} route${routes.length === 1 ? "" : "s"}` : item.stop.town}
          </span>
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className="block text-[12px] font-semibold text-ink">{formatKm(item.distanceKm)}</span>
        <span className="mt-0.5 flex items-center justify-end gap-0.5 text-[10.5px] text-muted">
          <Navigation className="size-2.5" />
          {item.walkMins} min
        </span>
      </span>
      <ChevronRight className="size-3.5 shrink-0 text-muted/50 transition-transform group-hover:translate-x-0.5" />
    </button>
  );
}
