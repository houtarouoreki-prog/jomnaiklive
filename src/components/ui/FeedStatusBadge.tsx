import clsx from "clsx";
import { CircleAlert, Clock3, Radio, WifiOff } from "lucide-react";
import type { FeedFreshness } from "@/lib/api/types";

const meta: Record<
  FeedFreshness,
  { label: string; cls: string; icon: typeof Radio }
> = {
  live: { label: "Live", cls: "bg-live-soft text-live-ink", icon: Radio },
  delayed: { label: "Delayed", cls: "bg-amber/15 text-amber-ink", icon: Clock3 },
  stale: { label: "Stale", cls: "bg-amber/20 text-amber-ink", icon: Clock3 },
  unavailable: { label: "Unavailable", cls: "bg-surface-3 text-muted", icon: WifiOff },
};

export function FeedStatusBadge({
  freshness,
  className,
  showIcon = true,
}: {
  freshness: FeedFreshness;
  className?: string;
  showIcon?: boolean;
}) {
  const { label, cls, icon: Icon } = meta[freshness];
  if (freshness === "unavailable" && !showIcon) {
    return <span className={clsx("text-[10.5px] font-semibold text-muted", className)}>{label}</span>;
  }
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold",
        cls,
        className
      )}
    >
      <Icon className="size-3" />
      {label}
    </span>
  );
}

export function FreshnessNote({
  ageSeconds,
  freshness,
}: {
  ageSeconds: number | null;
  freshness: FeedFreshness;
}) {
  if (freshness === "unavailable" || ageSeconds === null) {
    return <span className="inline-flex items-center gap-1 text-muted"><CircleAlert className="size-3" /> no recent successful update</span>;
  }
  if (ageSeconds < 60) return <span>updated {ageSeconds}s ago</span>;
  const minutes = Math.round(ageSeconds / 60);
  if (minutes < 60) return <span>updated {minutes} min ago</span>;
  return <span>updated {Math.round(minutes / 60)} hr ago</span>;
}
