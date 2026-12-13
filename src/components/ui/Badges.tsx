import clsx from "clsx";
import { CircleAlert, Clock3, TriangleAlert } from "lucide-react";
import type { ArrivalStatus, Mode } from "@/lib/types";
import { ModeIcon } from "./ModeIcon";

export function RoutePill({
  label,
  colour,
  size = "md",
  className,
}: {
  label: string;
  colour: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}) {
  return (
    <span
      className={clsx(
        "inline-flex shrink-0 items-center justify-center rounded-md font-bold tracking-tight text-white",
        size === "sm" && "h-5 min-w-6 px-1.5 text-[10.5px]",
        size === "md" && "h-7 min-w-9 px-2 text-[12px]",
        size === "lg" && "h-9 min-w-11 px-2.5 text-[13.5px]",
        className
      )}
      style={{ backgroundColor: colour }}
    >
      {label}
    </span>
  );
}

export function ModeTag({ mode, className }: { mode: Mode; className?: string }) {
  return (
    <span className={clsx("inline-flex items-center gap-1 text-[11.5px] font-medium text-muted", className)}>
      <ModeIcon mode={mode} className="size-3.5" />
      {mode === "ktm" ? "KTM" : mode === "erl" ? "ERL" : mode === "monorail" ? "Monorail" : mode.toUpperCase()}
    </span>
  );
}

export function SourceBadge({
  source,
  status,
  delayMinutes,
}: {
  source: ArrivalStatus;
  status: "normal" | "delayed" | "suspended";
  delayMinutes: number;
}) {
  if (status === "suspended") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-red">
        <CircleAlert className="size-3" /> Suspended
      </span>
    );
  }
  if (status === "delayed") {
    return (
      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber">
        <TriangleAlert className="size-3" /> ~{delayMinutes} min late
      </span>
    );
  }
  if (source === "live") {
    return (
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-green-700 dark:text-green">
        <span className="live-dot size-1.5 rounded-full bg-live" />
        Live
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted">
      <Clock3 className="size-3" /> Scheduled
    </span>
  );
}

export function StatusPill({
  status,
  className,
}: {
  status: "normal" | "delayed" | "suspended";
  className?: string;
}) {
  const map = {
    normal: { label: "Good service", cls: "bg-live-soft text-live-ink" },
    delayed: { label: "Minor delays", cls: "bg-amber/15 text-amber-ink" },
    suspended: { label: "Part suspended", cls: "bg-red/10 text-red" },
  } as const;
  const { label, cls } = map[status];
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold",
        cls,
        className
      )}
    >
      <span
        className={clsx(
          "size-1.5 rounded-full",
          status === "normal" && "bg-brand",
          status === "delayed" && "bg-amber",
          status === "suspended" && "bg-red"
        )}
      />
      {label}
    </span>
  );
}

export function DemoBadge({ className }: { className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1.5 rounded-full border border-amber/40 bg-amber/10 px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-amber-ink",
        className
      )}
      title="Live vehicle positions and arrival times in this build are simulated, clearly labelled demo data."
    >
      <span className="size-1.5 rounded-full bg-amber" />
      Demo data
    </span>
  );
}
