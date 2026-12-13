import clsx from "clsx";
import { CircleAlert, Loader2, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./Button";

export function LoadingBlock({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <div className={clsx("space-y-2", className)} aria-busy="true" aria-live="polite">
      {Array.from({ length: rows }).map((_, index) => (
        <div key={index} className="skeleton h-14 w-full rounded-xl" />
      ))}
    </div>
  );
}

export function ErrorBlock({
  message,
  onRetry,
  title = "Could not load data",
  className,
}: {
  message: string;
  onRetry?: () => void;
  title?: string;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "rounded-xl border border-red/25 bg-red/[0.05] px-4 py-4",
        className
      )}
      role="alert"
    >
      <div className="flex items-start gap-2.5">
        <CircleAlert className="mt-0.5 size-4 shrink-0 text-red" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-semibold text-ink">{title}</p>
          <p className="mt-0.5 break-words text-[11.5px] leading-relaxed text-muted">{message}</p>
        </div>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-3" onClick={onRetry}>
          <RefreshCw className="size-3.5" /> Try again
        </Button>
      )}
    </div>
  );
}

export function EmptyBlock({
  title,
  hint,
  action,
  className,
}: {
  title: string;
  hint?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={clsx(
        "rounded-xl border border-dashed border-line bg-surface-2 px-4 py-6 text-center",
        className
      )}
    >
      <p className="text-[13px] font-semibold text-ink">{title}</p>
      {hint && <p className="mx-auto mt-1 max-w-sm text-[11.5px] leading-relaxed text-muted">{hint}</p>}
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  );
}

export function InlineLoader({ label = "Loading" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-muted">
      <Loader2 className="size-3.5 animate-spin" /> {label}
    </span>
  );
}
