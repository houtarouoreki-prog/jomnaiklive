import { useEffect, useState } from "react";
import clsx from "clsx";
import { Check, Crosshair, LocateFixed, MapPin, Search, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { places } from "@/data/places";
import { formatAgeShort } from "@/lib/geo";
import { Button } from "@/components/ui/Button";
import { ModeIcon } from "@/components/ui/ModeIcon";
import { useCatalogSearch } from "@/hooks/useTransport";

export function LocationDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    location,
    locationStatus,
    locationError,
    locationWatching,
    requestLocation,
    setManualLocation,
    pushToast,
  } = useApp();
  const [query, setQuery] = useState("");
  const { results: catalog } = useCatalogSearch(query, 8);

  useEffect(() => {
    if (open) setQuery("");
  }, [open]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const term = query.trim().toLowerCase();
  const results = query.trim()
    ? [
        ...catalog.filter((result) => result.type === "stop"),
        ...places
          .filter(
            (place) =>
              place.name.toLowerCase().includes(term) || place.area.toLowerCase().includes(term)
          )
          .slice(0, 3)
          .map((place) => ({ type: "place" as const, place, score: 40 })),
      ]
    : [];

  const apply = (lat: number, lng: number, label: string) => {
    setManualLocation({ lat, lng, label });
    pushToast(`Location set to ${label}`);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-end justify-center bg-navy/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Set your location"
        className="animate-sheet flex max-h-[88vh] w-full flex-col overflow-hidden rounded-t-2xl bg-surface shadow-[0_30px_80px_rgba(12,29,40,0.35)] sm:max-w-[460px] sm:rounded-2xl sm:border sm:border-line"
      >
        <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-4">
          <div>
            <p className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-muted">
              Location
            </p>
            <h2 className="mt-0.5 text-[18px] font-bold tracking-tight text-ink">Where are you?</h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close location dialog"
            className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-3 hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        <div className="overflow-y-auto px-5 py-4 scrollbar-thin">
          <div className="rounded-xl border border-line bg-surface-2 p-3.5">
            <div className="flex items-start gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-live-soft text-live-ink">
                <MapPin className="size-4.5" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold text-ink">{location.label}</p>
                <p className="mt-0.5 text-[11.5px] text-muted">
                  {location.source === "gps"
                    ? [
                        location.accuracy
                          ? `±${Math.round(location.accuracy)} m`
                          : "Device location",
                        location.fixAt ? `fixed ${formatAgeShort(location.fixAt)}` : null,
                        locationWatching ? "tracking" : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")
                    : location.source === "manual"
                      ? "Manually selected place"
                      : "Default city centre · set your own location"}
                </p>
              </div>
            </div>
            {locationError && (
              <p className="mt-2.5 rounded-lg bg-amber/10 px-2.5 py-2 text-[11.5px] leading-relaxed text-amber-ink">
                {locationError}
              </p>
            )}
            <Button
              onClick={requestLocation}
              size="sm"
              variant="secondary"
              className="mt-3 w-full"
              disabled={locationStatus === "requesting"}
            >
              <LocateFixed className={clsx("size-4", locationStatus === "requesting" && "animate-pulse")} />
              {locationStatus === "requesting" ? "Getting your location…" : "Use my current location"}
            </Button>
          </div>

          <div className="relative mt-4">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search for an area or station"
              aria-label="Search for a location"
              className="h-10 w-full rounded-xl border border-line bg-surface pl-9 pr-3 text-[13px] font-medium text-ink outline-none placeholder:text-muted/80 focus:border-green/60"
            />
          </div>

          {results.length > 0 ? (
            <ul className="mt-2 space-y-0.5">
              {results.map((result) => {
                const lat = result.type === "stop" ? result.stop.lat : result.place.lat;
                const lng = result.type === "stop" ? result.stop.lng : result.place.lng;
                const name = result.type === "stop" ? result.stop.name : result.place.name;
                return (
                  <li key={`${result.type}-${name}`}>
                    <button
                      onClick={() => apply(lat, lng, name)}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-surface-2"
                    >
                      <span className="flex size-7 items-center justify-center rounded-md bg-surface-3 text-muted">
                        {result.type === "stop" ? (
                          <ModeIcon mode={result.stop.modes[0] ?? "bus"} className="size-3.5" />
                        ) : (
                          <MapPin className="size-3.5" />
                        )}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">
                        {name}
                      </span>
                      <Crosshair className="size-3.5 text-muted" />
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <>
              <p className="mb-2 mt-4 text-[10.5px] font-bold uppercase tracking-[0.09em] text-muted">
                Popular areas
              </p>
              <div className="grid grid-cols-2 gap-1.5">
                {places.slice(0, 8).map((place) => (
                  <button
                    key={place.id}
                    onClick={() => apply(place.lat, place.lng, place.name)}
                    className="pressable flex items-center gap-2 rounded-lg border border-line px-2.5 py-2 text-left hover:border-green/40 hover:bg-mint/40 dark:hover:bg-brand/10"
                  >
                    <MapPin className="size-3.5 shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-ink">
                      {place.name}
                    </span>
                    {location.label === place.name && <Check className="size-3.5 text-green" />}
                  </button>
                ))}
              </div>
            </>
          )}

          <p className="mt-4 text-[11px] leading-relaxed text-muted">
            We show an approximate position, never a precise live fix without permission. You can
            change this at any time.
          </p>
        </div>
      </div>
    </div>
  );
}
