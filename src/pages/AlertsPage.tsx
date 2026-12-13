import { useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import {
  Bell,
  BellOff,
  CircleAlert,
  CircleCheck,
  Construction,
  Info,
  TriangleAlert,
  WifiOff,
} from "lucide-react";
import { RoutePill } from "@/components/ui/Badges";
import { formatRelative } from "@/lib/geo";
import type { Severity } from "@/lib/types";
import { useAlerts } from "@/hooks/useTransport";
import { PageHeader } from "@/components/layout/PageHeader";
import { ErrorBlock, LoadingBlock } from "@/components/ui/DataState";

const severityMeta: Record<
  Severity,
  { label: string; icon: typeof Info; cls: string; bar: string }
> = {
  info: { label: "Notice", icon: Info, cls: "text-blue", bar: "#3978B8" },
  minor: { label: "Minor", icon: Info, cls: "text-amber", bar: "#EE9B2F" },
  major: { label: "Major", icon: TriangleAlert, cls: "text-amber-ink", bar: "#D97A1B" },
  critical: { label: "Critical", icon: CircleAlert, cls: "text-red", bar: "#D94A63" },
};

const categoryLabel: Record<string, string> = {
  delay: "Delay",
  suspension: "Service suspended",
  diversion: "Diversion",
  closure: "Closure",
  maintenance: "Maintenance",
  notice: "Notice",
};

export function AlertsPage() {
  const [filter, setFilter] = useState<"active" | "past" | "all">("active");
  const alertsQuery = useAlerts();
  const alerts = alertsQuery.data ?? [];
  const activeAlerts = alerts.filter((alert) => alert.active);
  const pastAlerts = alerts.filter((alert) => !alert.active);
  const critical = activeAlerts.filter(
    (alert) => alert.severity === "critical" || alert.severity === "major"
  ).length;
  const visible = filter === "active" ? activeAlerts : filter === "past" ? pastAlerts : alerts;

  return (
    <div className="mx-auto w-full max-w-[900px]">
      <PageHeader
        eyebrow="Network status"
        title="Service alerts"
        description="Alerts stored in the JomNaikLive database. Official GTFS Realtime service alerts are not published by the Malaysian feeds yet."
        actions={
          <div className="flex items-center gap-1 rounded-xl border border-line bg-surface p-1">
            {[
              { key: "active", label: "Active" },
              { key: "past", label: "Past" },
              { key: "all", label: "All" },
            ].map((option) => (
              <button
                key={option.key}
                onClick={() => setFilter(option.key as typeof filter)}
                aria-pressed={filter === option.key}
                className={clsx(
                  "rounded-lg px-3.5 py-2 text-[12px] font-semibold transition-colors",
                  filter === option.key ? "bg-navy text-white" : "text-muted hover:text-ink"
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        }
      />

      <div className="mb-5 flex items-start gap-3 rounded-xl border border-line bg-surface-2 px-4 py-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface text-muted">
          <WifiOff className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[12px] font-semibold text-ink">No official alert feed connected</p>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
            The data.gov.my GTFS Realtime documentation lists trip updates and service alerts as
            planned for 2026. JomNaikLive will only show alerts that actually exist in the database
            and never invents disruptions.
          </p>
        </div>
      </div>

      <div className="mb-5 grid grid-cols-3 gap-2.5">
        <div className="surface-card px-3.5 py-3">
          <p className="num text-[20px] font-extrabold leading-none text-ink">{activeAlerts.length}</p>
          <p className="mt-1 text-[10.5px] font-medium text-muted">Active alerts</p>
        </div>
        <div className="surface-card px-3.5 py-3">
          <p className="num text-[20px] font-extrabold leading-none text-ink">{critical}</p>
          <p className="mt-1 text-[10.5px] font-medium text-muted">Major or critical</p>
        </div>
        <div className="surface-card px-3.5 py-3">
          <p className="num text-[20px] font-extrabold leading-none text-ink">{pastAlerts.length}</p>
          <p className="mt-1 text-[10.5px] font-medium text-muted">Resolved recently</p>
        </div>
      </div>

      {alertsQuery.error ? (
        <ErrorBlock message={alertsQuery.error} onRetry={alertsQuery.reload} />
      ) : alertsQuery.loading && !alertsQuery.data ? (
        <LoadingBlock rows={3} />
      ) : visible.length === 0 ? (
        <div className="surface-card flex flex-col items-center px-6 py-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-live-soft text-live-ink">
            {filter === "past" ? <BellOff className="size-5" /> : <CircleCheck className="size-5" />}
          </span>
          <h2 className="mt-3 text-[15px] font-bold text-ink">
            {filter === "past" ? "No resolved alerts" : "No alerts in the database"}
          </h2>
          <p className="mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-muted">
            {filter === "past"
              ? "Resolved disruptions will be listed here for reference."
              : "No operator or manual alert rows currently exist. Live service status is not available from the official realtime feeds."}
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {visible.map((alert) => {
            const severity = severityMeta[alert.severity];
            const SeverityIcon = severity.icon;
            const lines = alert.affects.lines ?? [];
            const stops = alert.affects.stops ?? [];
            return (
              <article
                key={alert.id}
                className={clsx(
                  "relative overflow-hidden rounded-xl border bg-surface p-4 pl-5",
                  alert.active ? "border-line" : "border-line opacity-75"
                )}
              >
                <span
                  className="absolute inset-y-0 left-0 w-[3px]"
                  style={{ backgroundColor: severity.bar }}
                />
                <div className="flex items-start gap-3">
                  <span
                    className={clsx(
                      "mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2",
                      severity.cls
                    )}
                  >
                    <SeverityIcon className="size-4" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={clsx(
                          "rounded-full bg-surface-2 px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.05em]",
                          severity.cls
                        )}
                      >
                        {severity.label}
                      </span>
                      <span className="text-[9.5px] font-semibold uppercase tracking-[0.05em] text-muted">
                        {categoryLabel[alert.category]}
                      </span>
                      {!alert.active && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2 py-0.5 text-[9.5px] font-semibold text-muted">
                          <CircleCheck className="size-2.5" /> Resolved
                        </span>
                      )}
                    </div>
                    <h2 className="mt-1.5 text-[14px] font-bold leading-snug text-ink">{alert.title}</h2>
                    <p className="mt-1 text-[12px] leading-relaxed text-muted">{alert.detail}</p>

                    {(lines.length > 0 || stops.length > 0) && (
                      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                        {lines.map((id) => (
                          <Link
                            key={id}
                            to={`/routes/${encodeURIComponent(id)}`}
                            className="inline-flex items-center gap-1 rounded-md border border-line px-1.5 py-0.5 hover:border-line-strong"
                          >
                            <RoutePill label={id.split(":").pop() ?? id} colour="#2F6F9F" size="sm" />
                          </Link>
                        ))}
                        {stops.map((id) => (
                          <Link
                            key={id}
                            to={`/stop/${encodeURIComponent(id)}`}
                            className="rounded-md border border-line px-2 py-0.5 text-[10px] font-medium text-muted hover:text-ink"
                          >
                            {id.split(":").pop()}
                          </Link>
                        ))}
                      </div>
                    )}

                    <div className="mt-2.5 flex flex-wrap items-center gap-3 text-[10px] text-muted">
                      <span>Updated {formatRelative(alert.updatedAt)}</span>
                      <span className="inline-flex items-center gap-1">
                        {alert.category === "delay" ? (
                          <Bell className="size-2.5" />
                        ) : (
                          <Construction className="size-2.5" />
                        )}
                        Database alert
                      </span>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
