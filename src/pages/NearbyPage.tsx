import { useState } from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import {
  CircleAlert,
  Crosshair,
  LocateFixed,
  MapPin,
  RefreshCw,
  Search,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import type { Mode } from "@/lib/types";
import { NearbyStopCard } from "@/components/stops/NearbyStopCard";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/layout/PageHeader";
import { LocationDialog } from "@/components/location/LocationDialog";
import { ModeIcon } from "@/components/ui/ModeIcon";
import { modeMeta } from "@/lib/modeMeta";
import { formatKm } from "@/lib/geo";
import { useNearbyStops } from "@/hooks/useTransport";
import { EmptyBlock, ErrorBlock, LoadingBlock } from "@/components/ui/DataState";

const radiusOptions = [
  { km: 0.5, label: "500 m" },
  { km: 1, label: "1 km" },
  { km: 2, label: "2 km" },
];

const filterModes: Mode[] = ["mrt", "lrt", "monorail", "ktm", "erl", "ferry", "bus"];

export function NearbyPage() {
  const {
    location,
    locationStatus,
    locationError,
    requestLocation,
    setSearchOpen,
  } = useApp();
  const navigate = useNavigate();
  const [radius, setRadius] = useState(1);
  const [activeModes, setActiveModes] = useState<Mode[]>(filterModes);
  const [locationOpen, setLocationOpen] = useState(false);

  const { data, error, loading, reload } = useNearbyStops({
    lat: location.lat,
    lng: location.lng,
    radiusM: radius * 1000,
    limit: 100,
    modes: activeModes,
  });
  const results = data ?? [];
  const rail = results.filter((item) => item.stop.kind === "rail");
  const bus = results.filter((item) => item.stop.kind === "bus");

  const toggleMode = (mode: Mode) => {
    setActiveModes((prev) =>
      prev.includes(mode) ? prev.filter((item) => item !== mode) : [...prev, mode]
    );
  };

  return (
    <div className="mx-auto w-full max-w-[1200px]">
      <PageHeader
        eyebrow="Around you"
        title="Nearby transport"
        description="Stops and stations within walking distance, ordered by how close they are to your current location."
        actions={
          <>
            <Button variant="secondary" size="md" onClick={() => setLocationOpen(true)}>
              <MapPin className="size-4 text-green" /> Change location
            </Button>
            <Button size="md" onClick={requestLocation} disabled={locationStatus === "requesting"}>
              <LocateFixed className={clsx("size-4", locationStatus === "requesting" && "animate-pulse")} />
              {locationStatus === "requesting" ? "Locating…" : "Refresh"}
            </Button>
          </>
        }
      />

      {(locationStatus === "denied" || locationStatus === "unavailable") && (
        <div className="mb-4 flex items-start gap-3 rounded-xl border border-amber/35 bg-amber/[0.07] px-4 py-3">
          <CircleAlert className="mt-0.5 size-4 shrink-0 text-amber" />
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold text-ink">
              Using an approximate area instead of your device location
            </p>
            <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
              {locationError ?? "Location is unavailable right now."} Distances are measured from{" "}
              {location.label}. You can set a location manually.
            </p>
          </div>
          <button
            onClick={() => setLocationOpen(true)}
            className="shrink-0 text-[11.5px] font-semibold text-green-700 hover:underline dark:text-green"
          >
            Set location
          </button>
        </div>
      )}

      {/* Location + filters */}
      <div className="surface-card mb-5 p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="relative flex size-10 shrink-0 items-center justify-center rounded-xl bg-live-soft text-live-ink">
              <Crosshair className="size-5" />
            </span>
            <div className="min-w-0">
              <p className="truncate text-[13.5px] font-semibold text-ink">{location.label}</p>
              <p className="text-[11px] text-muted">
                {location.source === "gps"
                  ? location.accuracy
                    ? `GPS estimate · within ${Math.round(location.accuracy)} m`
                    : "Approximate device location"
                  : location.source === "manual"
                    ? "Manually selected location"
                    : "Default location — set yours for accurate distances"}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 rounded-lg bg-surface-2 p-1">
            {radiusOptions.map((option) => (
              <button
                key={option.km}
                onClick={() => setRadius(option.km)}
                aria-pressed={radius === option.km}
                className={clsx(
                  "rounded-md px-3 py-1.5 text-[11.5px] font-semibold transition-colors",
                  radius === option.km
                    ? "bg-surface text-ink shadow-sm"
                    : "text-muted hover:text-ink"
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line pt-3">
          <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted">
            Modes
          </span>
          {filterModes.map((mode) => {
            const on = activeModes.includes(mode);
            return (
              <button
                key={mode}
                onClick={() => toggleMode(mode)}
                aria-pressed={on}
                className={clsx(
                  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  on
                    ? "border-green/40 bg-live-soft text-live-ink"
                    : "border-line text-muted hover:text-ink"
                )}
              >
                <ModeIcon mode={mode} className="size-3" />
                {modeMeta[mode].label}
              </button>
            );
          })}
          <button
            onClick={() => setSearchOpen(true)}
            className="ml-auto inline-flex items-center gap-1.5 text-[11.5px] font-semibold text-green-700 hover:underline dark:text-green"
          >
            <Search className="size-3.5" /> Search all stops
          </button>
        </div>
      </div>

      <div className="mb-3 flex items-center justify-between">
        <p className="text-[12px] text-muted">
          <span className="font-semibold text-ink">{results.length}</span> stops within{" "}
          {formatKm(radius)}
        </p>
        <button
          onClick={reload}
          className="inline-flex items-center gap-1.5 text-[11.5px] font-medium text-muted hover:text-ink"
        >
          <RefreshCw className={clsx("size-3.5", loading && "animate-spin")} />
          Refresh
        </button>
      </div>

      {error ? (
        <ErrorBlock message={error} onRetry={reload} />
      ) : loading && !data ? (
        <LoadingBlock rows={5} />
      ) : results.length === 0 ? (
        <div className="surface-card flex flex-col items-center px-6 py-14 text-center">
          <span className="flex size-12 items-center justify-center rounded-full bg-surface-3 text-muted">
            <MapPin className="size-5" />
          </span>
          <h2 className="mt-3 text-[16px] font-bold text-ink">Nothing nearby with these filters</h2>
          <p className="mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-muted">
            Try a wider radius, turn on more transport modes, or set a different location.
          </p>
          <div className="mt-4 flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setRadius(2)}>
              Search 2 km
            </Button>
            <Button size="sm" onClick={() => setLocationOpen(true)}>
              Change location
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="min-w-0">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[13px] font-bold tracking-tight text-ink">
                Rail stations{" "}
                <span className="ml-1 rounded-full bg-surface-3 px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                  {rail.length}
                </span>
              </h2>
              <span className="text-[10.5px] text-muted">GTFS stop data</span>
            </div>
            <div className="space-y-2">
              {rail.map((item) => (
                <NearbyStopCard
                  key={item.stop.id}
                  item={item}
                  onClick={() => navigate(`/stop/${encodeURIComponent(item.stop.id)}`)}
                />
              ))}
              {!rail.length && (
                <EmptyBlock
                  title={`No rail stations within ${formatKm(radius)}`}
                  hint="Widen the radius or enable more modes."
                />
              )}
            </div>
          </section>

          <section className="min-w-0">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-[13px] font-bold tracking-tight text-ink">
                Bus stops{" "}
                <span className="ml-1 rounded-full bg-surface-3 px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                  {bus.length}
                </span>
              </h2>
              <span className="text-[10.5px] text-muted">Scheduled timetable</span>
            </div>
            <div className="space-y-2">
              {bus.map((item) => (
                <NearbyStopCard
                  key={item.stop.id}
                  item={item}
                  onClick={() => navigate(`/stop/${encodeURIComponent(item.stop.id)}`)}
                />
              ))}
              {!bus.length && (
                <EmptyBlock
                  title={`No bus stops within ${formatKm(radius)}`}
                  hint="Widen the radius or enable more modes."
                />
              )}
            </div>
          </section>
        </div>
      )}

      <p className="mt-6 text-[10.5px] leading-relaxed text-muted">
        Walking times assume 4.7 km/h and straight-line distance. Stops within {formatKm(radius)} are
        shown as the crow flies — actual walking routes may be longer.
      </p>

      <LocationDialog open={locationOpen} onClose={() => setLocationOpen(false)} />
    </div>
  );
}
