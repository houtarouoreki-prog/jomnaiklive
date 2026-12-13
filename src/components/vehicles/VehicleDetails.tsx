import { Link } from "react-router-dom";
import { ArrowUpRight, Gauge, Navigation, Radio, TrainFront, X } from "lucide-react";
import type { VehiclePosition } from "@/lib/api/types";
import { modeMeta } from "@/lib/modeMeta";
import { formatRelative } from "@/lib/geo";
import { ModeIcon } from "@/components/ui/ModeIcon";

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 py-1.5">
      <span className="text-[10.5px] font-medium uppercase tracking-[0.05em] text-muted">{label}</span>
      <span className="min-w-0 truncate text-right text-[11.5px] font-semibold text-ink">{value}</span>
    </div>
  );
}

export function VehicleDetails({
  vehicle,
  onClose,
}: {
  vehicle: VehiclePosition;
  onClose: () => void;
}) {
  const time = vehicle.reportedAt ?? vehicle.receivedAt;
  const speedKmh = vehicle.speed === null ? null : vehicle.speed * 3.6;
  const isMalaysiaTransit = vehicle.source === "malaysia-transit";
  return (
    <div className="surface-card overflow-hidden">
      <div className="h-1 w-full" style={{ backgroundColor: vehicle.colour }} />
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2.5">
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-lg"
              style={{ backgroundColor: `${vehicle.colour}1A`, color: vehicle.colour }}
            >
              <ModeIcon mode={vehicle.mode} className="size-4.5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13px] font-bold text-ink">{vehicle.label}</p>
              <p className="text-[10.5px] text-muted">
                {modeMeta[vehicle.mode].label} · {vehicle.operatorName ?? vehicle.operatorId}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Close vehicle details"
            className="flex size-7 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-surface-3 hover:text-ink"
          >
            <X className="size-3.5" />
          </button>
        </div>

        {vehicle.stale && (
          <p className="mt-3 rounded-lg border border-amber/35 bg-amber/[0.07] px-2.5 py-2 text-[10.5px] leading-relaxed text-amber-ink">
            This position is from an older snapshot and is not part of the latest successful feed.
          </p>
        )}

        <div className="mt-3 divide-y divide-line/70">
          <Row
            label="Vehicle ID"
            value={vehicle.rawVehicleId ?? vehicle.id.split(":").pop() ?? vehicle.id}
          />
          {isMalaysiaTransit ? (
            <Row
              label="Route"
              value={vehicle.routeShortName ?? vehicle.routeId ?? "Not reported"}
            />
          ) : vehicle.routeId ? (
            <div className="flex items-center justify-between gap-3 py-1.5">
              <span className="text-[10.5px] font-medium uppercase tracking-[0.05em] text-muted">Route</span>
              <Link
                to={`/routes/${encodeURIComponent(vehicle.routeId)}`}
                className="inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-green-700 hover:underline dark:text-green"
              >
                {vehicle.routeShortName ?? vehicle.routeId}
                <ArrowUpRight className="size-3" />
              </Link>
            </div>
          ) : (
            <Row label="Route" value="Not reported" />
          )}
          <Row label="Trip" value={vehicle.tripId ? (vehicle.tripId.split(":").pop() ?? vehicle.tripId) : "Not resolved"} />
          <Row label="Position" value={`${vehicle.lat.toFixed(5)}, ${vehicle.lng.toFixed(5)}`} />
          <Row
            label="Speed"
            value={speedKmh === null ? "Not reported" : `${speedKmh.toFixed(0)} km/h`}
          />
          <Row
            label="Bearing"
            value={vehicle.bearing === null ? "Not reported" : `${Math.round(vehicle.bearing)}°`}
          />
          <Row label="Reported" value={time ? formatRelative(time) : "Not reported"} />
        </div>

        <div className="mt-3 flex items-center justify-between rounded-lg bg-surface-2 px-2.5 py-2 text-[10px] text-muted">
          <span className="inline-flex items-center gap-1">
            {vehicle.stale ? <Gauge className="size-3" /> : <Radio className="size-3 text-green" />}
            {vehicle.stale
              ? "Stale snapshot"
              : isMalaysiaTransit
                ? "MalaysiaTransit live position"
                : "Official GTFS-RT vehicle position"}
          </span>
          <span className="inline-flex items-center gap-1">
            <Navigation className="size-3" />
            {vehicle.mode === "bus" ? "Bus" : <TrainFront className="size-3" />}
          </span>
        </div>
      </div>
    </div>
  );
}
