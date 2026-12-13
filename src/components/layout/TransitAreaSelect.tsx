import { MapPinned } from "lucide-react";
import clsx from "clsx";
import { useApp } from "@/context/AppContext";
import {
  MALAYSIA_TRANSIT_AREAS,
  isMalaysiaTransitArea,
} from "@/lib/api/malaysiaTransit";
import { AREA_CENTRES, areaDisplayName } from "@/lib/transitAreas";

/**
 * Global service-area switcher for the MalaysiaTransit proxy. Keeping it in
 * the shell means search, the live map and provider stop pages all follow the
 * same area without hunting through settings.
 */
export function TransitAreaSelect({ className }: { className?: string }) {
  const { prefs, setPrefs, setManualLocation } = useApp();

  return (
    <label
      title="MalaysiaTransit service area (realtime estimates)"
      className={clsx(
        "relative hidden h-9 items-center gap-1.5 rounded-xl border border-line bg-surface pl-2.5 pr-1.5 text-[12px] font-semibold text-ink transition-colors hover:border-line-strong xl:flex",
        className
      )}
    >
      <MapPinned className="size-3.5 shrink-0 text-green" aria-hidden />
      <span className="sr-only">MalaysiaTransit service area</span>
      <select
        value={prefs.transitArea}
        onChange={(event) => {
          if (!isMalaysiaTransitArea(event.target.value)) return;
          const area = event.target.value;
          // Keep the map, nearby list and live API on the same city. Changing
          // only the API area used to leave the map in another state. Set the
          // location first, then the explicit area (so it always wins over the
          // nearest-city guess inside setManualLocation).
          const centre = AREA_CENTRES[area];
          setManualLocation({ lat: centre.lat, lng: centre.lng, label: centre.label });
          setPrefs({ transitArea: area });
        }}
        className="max-w-[132px] cursor-pointer appearance-none bg-transparent py-1 pr-4 text-[12px] font-semibold capitalize text-ink outline-none"
      >
        {MALAYSIA_TRANSIT_AREAS.map((area) => (
          <option key={area} value={area}>
            {areaDisplayName(area)}
          </option>
        ))}
      </select>
      <span
        aria-hidden
        className="pointer-events-none absolute right-2 text-[9px] text-muted"
      >
        ▾
      </span>
    </label>
  );
}
