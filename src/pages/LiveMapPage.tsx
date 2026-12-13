import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import {
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Gauge,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Search,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import {
  TransitMap,
  type MapRouteLine,
  type MapVehicleMarker,
} from "@/components/map/TransitMap";
import { ErrorBlock, LoadingBlock } from "@/components/ui/DataState";
import { ModeIcon } from "@/components/ui/ModeIcon";
import { RoutePill } from "@/components/ui/Badges";
import { modeMeta } from "@/lib/modeMeta";
import {
  useNearbyStops,
  useRoute,
  useRouteShape,
  useRouteStops,
  useStop,
} from "@/hooks/useTransport";
import { useLiveVehicles } from "@/hooks/useRealtime";
import { useMalaysiaTransitVehicles } from "@/hooks/useMalaysiaTransit";
import {
  MALAYSIA_TRANSIT_DEFAULT_AREA,
  isMalaysiaTransitArea,
  malaysiaTransitVehicleToPosition,
} from "@/lib/api/malaysiaTransit";
import { mergeRealtimeVehicles } from "@/lib/api/mergeVehicles";
import { lineColour } from "@/lib/lineColours";
import {
  compassLabel,
  formatAgeShort,
  formatKm,
  freshnessOf,
  haversineKm,
  type FreshnessTone,
} from "@/lib/geo";
import { AREA_CENTRES, areaDisplayName } from "@/lib/transitAreas";
import type { Line, Mode, Stop } from "@/lib/types";
import type { VehiclePosition } from "@/lib/api/types";

interface RouteTarget {
  id: string;
  shortName?: string | null;
  operatorId?: string | null;
}

function vehicleMatchesRoute(vehicle: VehiclePosition, route: RouteTarget): boolean {
  // A known route id is authoritative. Falling back to a shared display name
  // when it differs can put a different operator's bus on the selected line.
  if (vehicle.routeId) return vehicle.routeId === route.id;
  const short = route.shortName?.trim().toLowerCase();
  if (!short) return false;
  if ((vehicle.routeShortName ?? "").trim().toLowerCase() !== short) return false;
  return !route.operatorId || !vehicle.operatorId || vehicle.operatorId === route.operatorId;
}

interface NearbyRoute extends Line {
  distanceKm: number;
  stopName: string;
  liveCount: number;
}

const toneText: Record<FreshnessTone, string> = {
  live: "text-live-ink",
  recent: "text-amber-ink",
  old: "text-muted",
  unknown: "text-muted",
};

const toneDot: Record<FreshnessTone, string> = {
  live: "bg-live",
  recent: "bg-amber",
  old: "bg-red",
  unknown: "bg-muted",
};

/** Re-render once a second so "12s ago" labels stay honest. */
function useTick(intervalMs = 1000) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState !== "hidden") setTick((value) => value + 1);
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat-tile">
      <p className="section-label text-[9.5px]">{label}</p>
      <p className="num mt-1 text-[14px] font-bold leading-none tracking-[-0.02em] text-ink">
        {value}
      </p>
    </div>
  );
}

export function LiveMapPage() {
  const { location, locationStatus, requestLocation, prefs, setSearchOpen } = useApp();
  const [searchParams, setSearchParams] = useSearchParams();
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  // A route can be linked directly (?route=...) so a live route view is
  // shareable and survives a refresh.
  const [selectedRouteId, setSelectedRouteId] = useState<string | null>(() =>
    searchParams.get("route")
  );
  const [selectedVehicleId, setSelectedVehicleId] = useState<string | null>(null);
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const routeParam = searchParams.get("route");
  useTick();

  // Keep the rendered route in sync when a shared URL is opened or browser
  // navigation changes the query string after this page has mounted.
  useEffect(() => {
    if (routeParam === selectedRouteId) return;
    setSelectedRouteId(routeParam);
    setSelectedVehicleId(null);
    setSelectedStopId(null);
  }, [routeParam, selectedRouteId]);

  // One interval drives both feeds and follows the user's refresh preference.
  // 0 means "manual refresh only" when auto-refresh is switched off.
  const pollMs = prefs.autoRefresh
    ? Math.max(10, Math.min(60, prefs.refreshSeconds)) * 1_000
    : 0;

  const nearbyQuery = useNearbyStops({
    lat: location.lat,
    lng: location.lng,
    radiusM: 1600,
    limit: 50,
    modes: prefs.modes,
  });
  const stopQuery = useStop(selectedStopId ?? undefined);
  const routeQuery = useRoute(selectedRouteId ?? undefined);
  const vehiclesQuery = useLiveVehicles(pollMs);
  const transitArea = isMalaysiaTransitArea(prefs.transitArea)
    ? prefs.transitArea
    : MALAYSIA_TRANSIT_DEFAULT_AREA;
  const malaysiaTransitQuery = useMalaysiaTransitVehicles(transitArea, pollMs);

  const nearby = nearbyQuery.data ?? [];
  const malaysiaTransitVehicles = useMemo(
    () =>
      (malaysiaTransitQuery.data?.vehicles ?? []).map((vehicle) =>
        malaysiaTransitVehicleToPosition(
          vehicle,
          malaysiaTransitQuery.data?.updatedAt ?? new Date().toISOString()
        )
      ),
    [malaysiaTransitQuery.data]
  );
  // Merge with an explicit priority, then drop stale snapshots. Old positions
  // are the main reason a bus or train appears in the wrong place.
  const validVehicles = useMemo(
    () =>
      mergeRealtimeVehicles(vehiclesQuery.data, malaysiaTransitVehicles).filter(
        (vehicle) => !vehicle.stale
      ),
    [vehiclesQuery.data, malaysiaTransitVehicles]
  );
  const areaCentre = AREA_CENTRES[transitArea];
  // The header area scopes the "routes around you" view. A route opened from
  // a link is explicit, so it keeps its own vehicles even when it lives in
  // another state (e.g. a Penang bus shared from search).
  const vehicles = useMemo(
    () =>
      validVehicles.filter(
        (vehicle) =>
          Math.abs(vehicle.lat - areaCentre.lat) < 0.75 &&
          Math.abs(vehicle.lng - areaCentre.lng) < 0.75
      ),
    [validVehicles, areaCentre.lat, areaCentre.lng]
  );

  const selectedVehicle =
    validVehicles.find((vehicle) => vehicle.id === selectedVehicleId) ?? null;
  const selectedStop =
    (selectedStopId
      ? nearby.find((item) => item.stop.id === selectedStopId)?.stop
      : undefined) ?? (stopQuery.data?.id === selectedStopId ? stopQuery.data : null);

  // Routes serving stops around the user, ranked by live vehicles then
  // walking distance. This is the primary way to enter the map.
  const nearbyRoutes = useMemo<NearbyRoute[]>(() => {
    const seen = new Map<
      string,
      { line: Line; distanceKm: number; stopName: string }
    >();
    for (const item of nearby) {
      for (const line of item.stop.routes ?? []) {
        const existing = seen.get(line.id);
        if (!existing || item.distanceKm < existing.distanceKm) {
          seen.set(line.id, {
            line,
            distanceKm: item.distanceKm,
            stopName: item.stop.name,
          });
        }
      }
    }
    return [...seen.values()]
      .map(({ line, distanceKm, stopName }) => ({
        ...line,
        distanceKm,
        stopName,
        liveCount: vehicles.filter((vehicle) => vehicleMatchesRoute(vehicle, line))
          .length,
      }))
      .sort(
        (a, b) =>
          b.liveCount - a.liveCount ||
          a.distanceKm - b.distanceKm ||
          a.shortName.localeCompare(b.shortName)
      );
  }, [nearby, vehicles]);

  const nearbyRoute = nearbyRoutes.find((route) => route.id === selectedRouteId);
  const selectedLabel =
    nearbyRoute?.shortName ||
    routeQuery.data?.shortName ||
    selectedRouteId?.split(":").pop() ||
    "Route";
  const selectedName = routeQuery.data?.name || nearbyRoute?.name || "";
  const selectedMode: Mode =
    nearbyRoute?.mode ?? routeQuery.data?.mode ?? "bus";
  const selectedColour = lineColour({
    id: selectedRouteId,
    shortName: selectedLabel,
    mode: selectedMode,
    colour: nearbyRoute?.colour ?? routeQuery.data?.colour,
  });
  const selectedOperator = nearbyRoute?.operator ?? routeQuery.data?.operator ?? "";

  const shapeQuery = useRouteShape(selectedRouteId);
  const mapRoutes = useMemo<MapRouteLine[]>(() => {
    if (!selectedRouteId || !shapeQuery.data || shapeQuery.data.length < 2) return [];
    return [
      {
        id: selectedRouteId,
        label: selectedLabel,
        colour: selectedColour,
        mode: selectedMode,
        points: shapeQuery.data,
      },
    ];
  }, [selectedRouteId, shapeQuery.data, selectedLabel, selectedColour, selectedMode]);

  const routeVehicles = useMemo(() => {
    if (!selectedRouteId) return [];
    return validVehicles.filter((vehicle) =>
      vehicleMatchesRoute(vehicle, {
        id: selectedRouteId,
        shortName: selectedLabel,
        operatorId:
          nearbyRoute?.operatorId ?? routeQuery.data?.operatorId,
      })
    );
  }, [
    validVehicles,
    selectedRouteId,
    selectedLabel,
    nearbyRoute?.operatorId,
    routeQuery.data?.operatorId,
  ]);

  // Stops on the screen: the route's own stops when a route is picked, the
  // surrounding stops otherwise. Never the national network - that turned the
  // map into a wall of numbered bubbles.
  const routeStops = useRouteStops(routeQuery.data);
  const mapStops = useMemo<Stop[]>(() => {
    const routeStopsData = routeStops.data ?? [];
    const stops = selectedRouteId && routeStopsData.length
      ? routeStopsData
      : nearby.map((item) => item.stop);
    if (selectedStop && !stops.some((stop) => stop.id === selectedStop.id)) {
      return [...stops, selectedStop];
    }
    return stops;
  }, [selectedRouteId, routeStops.data, nearby, selectedStop]);

  // Nearest stop on the selected route, measured from the current location.
  const routeNearestStop = useMemo(() => {
    const stops = routeStops.data ?? [];
    let best: { stop: Stop; km: number } | null = null;
    for (const stop of stops) {
      const km = haversineKm(location, stop);
      if (!best || km < best.km) best = { stop, km };
    }
    return best;
  }, [routeStops.data, location]);

  const mapVehicles = useMemo<MapVehicleMarker[]>(
    () =>
      (selectedRouteId ? routeVehicles : vehicles).map((vehicle) => ({
        id: vehicle.id,
        label: vehicle.routeShortName ?? vehicle.label,
        lat: vehicle.lat,
        lng: vehicle.lng,
        mode: vehicle.mode,
        colour: vehicle.colour,
        stale: vehicle.stale,
        bearing: vehicle.bearing,
        speed: vehicle.speed,
        reportedAt: vehicle.reportedAt,
        receivedAt: vehicle.receivedAt,
        routeLabel: vehicle.routeShortName,
        operatorName: vehicle.operatorName,
        tripId: vehicle.tripId,
        routeId: vehicle.routeId,
      })),
    [selectedRouteId, routeVehicles, vehicles]
  );

  const displayVehicles = selectedRouteId ? routeVehicles : vehicles;
  const newestUpdate = displayVehicles.reduce<string | null>((latest, vehicle) => {
    const stamp = vehicle.reportedAt ?? vehicle.receivedAt;
    if (!latest) return stamp;
    return new Date(stamp) > new Date(latest) ? stamp : latest;
  }, null);
  const freshness = freshnessOf(newestUpdate);

  const writeRouteParam = (routeId: string | null) => {
    const next = new URLSearchParams(searchParams);
    if (routeId) next.set("route", routeId);
    else next.delete("route");
    setSearchParams(next, { replace: true });
  };

  const clearSelection = () => {
    setSelectedVehicleId(null);
    setSelectedStopId(null);
    setSelectedRouteId(null);
    writeRouteParam(null);
  };

  const selectRoute = (routeId: string) => {
    setSelectedRouteId(routeId);
    setSelectedVehicleId(null);
    setSelectedStopId(null);
    setSheetExpanded(true);
    writeRouteParam(routeId);
  };

  const refreshAll = () => {
    vehiclesQuery.refresh();
    malaysiaTransitQuery.refresh();
    if (location.source === "gps") requestLocation();
  };

  const locationDetail =
    location.source === "gps"
      ? [
          location.accuracy ? `±${Math.round(location.accuracy)} m` : "GPS",
          location.fixAt ? `fixed ${formatAgeShort(location.fixAt)}` : null,
        ]
          .filter(Boolean)
          .join(" · ")
      : location.source === "manual"
        ? "Manually set"
        : "Default area";

  const focus = selectedStop
    ? { lat: selectedStop.lat, lng: selectedStop.lng, zoom: 16, key: selectedStop.id }
    : {
        lat: location.lat,
        lng: location.lng,
        zoom: 12.5,
        // Follow the active area/location so the header and the map never
        // disagree about which city is on screen.
        key: `${location.lat.toFixed(3)}:${location.lng.toFixed(3)}`,
      };
  const fitPoints = useMemo(() => {
    if (mapRoutes[0]?.points.length) return mapRoutes[0].points;
    // While the shape is still loading (or where a feed has no shape), frame
    // the route's own vehicles/stops so a shared link never opens on an empty
    // patch of map in another state.
    if (!selectedRouteId) return null;
    if (routeVehicles.length >= 2) {
      return routeVehicles.map((vehicle) => ({ lat: vehicle.lat, lng: vehicle.lng }));
    }
    const routeStopPoints = (routeStops.data ?? []).map((stop) => ({
      lat: stop.lat,
      lng: stop.lng,
    }));
    return routeStopPoints.length >= 2 ? routeStopPoints : null;
  }, [mapRoutes, selectedRouteId, routeVehicles, routeStops.data]);

  const backButton = (label: string, onClick: () => void) => (
    <button
      onClick={onClick}
      className="inline-flex items-center gap-1 text-[12.5px] font-semibold text-muted transition-colors hover:text-ink"
    >
      <ChevronLeft className="size-4" /> {label}
    </button>
  );

  const panel = selectedVehicle ? (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-line px-4 py-2.5">
        {backButton(selectedRouteId ? "Back to route" : "Back to routes", () =>
          setSelectedVehicleId(null)
        )}
        <span className="inline-flex items-center gap-1 rounded-full bg-live-soft px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em] text-live-ink">
          <Radio className="size-3" />
          {selectedVehicle.source === "malaysia-transit" ? "Provider live" : "GTFS live"}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3.5 scrollbar-thin">
        <div className="flex items-center gap-3">
          <RoutePill
            label={selectedVehicle.routeShortName ?? selectedVehicle.label}
            colour={selectedVehicle.colour}
            size="lg"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[15px] font-extrabold tracking-[-0.02em] text-ink">
              {selectedVehicle.rawVehicleId
                ? `Vehicle ${selectedVehicle.rawVehicleId}`
                : selectedVehicle.label}
            </p>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-muted">
              <ModeIcon mode={selectedVehicle.mode} className="size-3.5" />
              {modeMeta[selectedVehicle.mode].label}
              {" · "}
              {selectedVehicle.operatorName ?? selectedVehicle.operatorId}
            </p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-2 gap-1.5">
          <Stat
            label="Speed"
            value={
              selectedVehicle.speed === null || selectedVehicle.speed === undefined
                ? "—"
                : `${Math.round(selectedVehicle.speed * 3.6)} km/h`
            }
          />
          <Stat label="Heading" value={compassLabel(selectedVehicle.bearing) ?? "—"} />
          <Stat
            label="Reported"
            value={formatAgeShort(selectedVehicle.reportedAt ?? selectedVehicle.receivedAt)}
          />
          <Stat
            label="Route"
            value={selectedVehicle.routeShortName ?? selectedVehicle.routeId?.split(":").pop() ?? "—"}
          />
        </div>

        <dl className="mt-3 divide-y divide-line/70 rounded-xl border border-line px-3">
          {[
            ["Vehicle ID", selectedVehicle.rawVehicleId ?? selectedVehicle.id.split(":").pop() ?? selectedVehicle.id],
            ["Position", `${selectedVehicle.lat.toFixed(5)}, ${selectedVehicle.lng.toFixed(5)}`],
            [
              "Trip",
              selectedVehicle.tripId
                ? selectedVehicle.tripId.split(":").pop() ?? selectedVehicle.tripId
                : "Not resolved",
            ],
            [
              "Received",
              formatAgeShort(selectedVehicle.receivedAt),
            ],
          ].map(([label, value]) => (
            <div key={label} className="flex items-baseline justify-between gap-3 py-2">
              <dt className="text-[10.5px] font-semibold uppercase tracking-[0.05em] text-muted">
                {label}
              </dt>
              <dd className="num min-w-0 truncate text-right text-[11.5px] font-semibold text-ink">
                {value}
              </dd>
            </div>
          ))}
        </dl>

        <p className="mt-3 rounded-xl bg-surface-2 px-3 py-2.5 text-[11px] leading-relaxed text-muted">
          {selectedVehicle.source === "malaysia-transit"
            ? "Position published by the MalaysiaTransit provider."
            : "Position published by the official GTFS-Realtime feed."}{" "}
          Only current, non-stale positions are drawn.
        </p>

        {selectedVehicle.routeId && (
          <Link
            to={`/routes/${encodeURIComponent(selectedVehicle.routeId)}`}
            className="mt-2 flex items-center justify-between rounded-xl border border-line px-3.5 py-2.5 text-[12px] font-semibold text-ink hover:border-line-strong"
          >
            Route timetable and stops
            <ArrowRight className="size-3.5" />
          </Link>
        )}
      </div>
    </div>
  ) : selectedStop ? (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
        {backButton("Back", () => setSelectedStopId(null))}
        <Link
          to={`/stop/${encodeURIComponent(selectedStop.id)}`}
          className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-green hover:underline"
        >
          Stop details <ArrowRight className="size-3.5" />
        </Link>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <StopDetailsPanel stop={selectedStop} />
      </div>
    </div>
  ) : selectedRouteId ? (
    <div className="flex h-full flex-col">
      <div className="border-b border-line px-4 pb-3 pt-3">
        {backButton("All nearby routes", clearSelection)}
        <div className="mt-2.5 flex items-start gap-3">
          <RoutePill label={selectedLabel} colour={selectedColour} size="lg" />
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[16px] font-extrabold tracking-[-0.02em] text-ink">
              {selectedName || `Route ${selectedLabel}`}
            </h2>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[11.5px] text-muted">
              <ModeIcon mode={selectedMode} className="size-3.5" />
              {modeMeta[selectedMode].label}
              {selectedOperator ? ` · ${selectedOperator}` : ""}
            </p>
          </div>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1.5">
          <Stat label="Live" value={String(routeVehicles.length)} />
          <Stat
            label="Stops"
            value={String(routeQuery.data?.stopCount ?? routeStops.data?.length ?? "—")}
          />
          <Stat
            label="Nearest"
            value={routeNearestStop ? formatKm(routeNearestStop.km) : "—"}
          />
        </div>
        {routeNearestStop && (
          <p className="mt-1.5 truncate px-0.5 text-[11px] text-muted">
            Closest stop: <span className="font-semibold text-ink">{routeNearestStop.stop.name}</span>
          </p>
        )}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-3.5 scrollbar-thin">
        <div className="flex items-center justify-between px-1">
          <p className="section-label">Live vehicles</p>
          {routeVehicles.length > 0 && (
            <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-live-ink">
              <span className="live-dot size-1.5 rounded-full bg-live" />
              updating
            </span>
          )}
        </div>

        {routeVehicles.length ? (
          <div className="mt-2 space-y-1.5">
            {routeVehicles.map((vehicle) => {
              const tone = freshnessOf(vehicle.reportedAt ?? vehicle.receivedAt);
              return (
                <button
                  key={vehicle.id}
                  type="button"
                  onClick={() => setSelectedVehicleId(vehicle.id)}
                  className="pressable flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 text-left hover:border-line-strong"
                >
                  <span
                    className="flex size-9 shrink-0 items-center justify-center rounded-lg text-white"
                    style={{ backgroundColor: vehicle.colour }}
                  >
                    <ModeIcon mode={vehicle.mode} className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold text-ink">
                      {vehicle.rawVehicleId
                        ? `Vehicle ${vehicle.rawVehicleId}`
                        : vehicle.operatorName ?? "Live vehicle"}
                    </span>
                    <span className="mt-0.5 flex items-center gap-1.5 truncate text-[11px] text-muted">
                      <span className={clsx("font-semibold", toneText[tone])}>
                        {formatAgeShort(vehicle.reportedAt ?? vehicle.receivedAt)}
                      </span>
                      {vehicle.speed !== null && vehicle.speed !== undefined && (
                        <span className="inline-flex items-center gap-1">
                          · <Gauge className="size-3" />
                          {Math.round(vehicle.speed * 3.6)} km/h
                        </span>
                      )}
                      {compassLabel(vehicle.bearing) && (
                        <span className="inline-flex items-center gap-1">
                          · <Navigation className="size-3" />
                          {compassLabel(vehicle.bearing)}
                        </span>
                      )}
                    </span>
                  </span>
                  <ChevronRight className="size-4 shrink-0 text-muted/60" />
                </button>
              );
            })}
          </div>
        ) : (
          <div className="mt-2 rounded-xl border border-dashed border-line bg-surface-2 px-4 py-5">
            <p className="text-[13px] font-semibold text-ink">No live vehicles right now</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              The route is still scheduled, but no current position is published. We never invent
              an arrival time.
            </p>
          </div>
        )}

        <Link
          to={`/routes/${encodeURIComponent(selectedRouteId)}`}
          className="mt-3 flex items-center justify-between rounded-xl border border-line px-3.5 py-2.5 text-[12px] font-semibold text-ink hover:border-line-strong"
        >
          Route timetable and stops
          <ArrowRight className="size-3.5" />
        </Link>
      </div>
    </div>
  ) : (
    <div className="flex h-full flex-col">
      <div className="border-b border-line px-4 pb-3 pt-3.5">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="eyebrow">Live map</p>
            <h2 className="mt-1 text-[23px] font-extrabold tracking-[-0.035em] text-ink">
              Near you
            </h2>
            <p className="mt-1 flex items-center gap-1.5 text-[12px] text-muted">
              <MapPin className="size-3.5 shrink-0 text-green" />
              <span className="truncate">{location.label}</span>
            </p>
          </div>
          <button
            onClick={refreshAll}
            disabled={locationStatus === "requesting"}
            aria-label="Refresh live positions and my location"
            className="flex size-9 shrink-0 items-center justify-center rounded-xl border border-line text-muted transition-colors hover:border-line-strong hover:text-ink disabled:cursor-wait"
          >
            <RefreshCw
              className={clsx(
                "size-4",
                (locationStatus === "requesting" ||
                  vehiclesQuery.isRefreshing ||
                  malaysiaTransitQuery.isRefreshing) &&
                  "animate-spin"
              )}
            />
          </button>
        </div>

        <div className="mt-3 flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2">
          <span
            className={clsx("live-dot size-1.5 rounded-full", toneDot[freshness])}
          />
          <span className="text-[11.5px] font-semibold text-ink">
            {vehicles.length} live
          </span>
          <span className="text-[11px] text-muted">
            · {newestUpdate ? formatAgeShort(newestUpdate) : "waiting for data"}
          </span>
          <span className="ml-auto shrink-0 text-[10.5px] text-muted">
            {locationDetail}
          </span>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 scrollbar-thin">
        {malaysiaTransitQuery.error && (
          <p className="mb-2 rounded-lg bg-amber/10 px-2.5 py-2 text-[11px] leading-relaxed text-amber-ink">
            Provider positions are temporarily unavailable. Scheduled routes still work.
          </p>
        )}

        <div className="flex items-center justify-between px-1">
          <p className="section-label">Routes around you</p>
          <span className="text-[10.5px] font-medium text-muted">
            {nearbyRoutes.length} route{nearbyRoutes.length === 1 ? "" : "s"}
          </span>
        </div>

        {nearbyQuery.loading && !nearbyQuery.data ? (
          <div className="mt-2">
            <LoadingBlock rows={4} />
          </div>
        ) : nearbyQuery.error ? (
          <div className="mt-2">
            <ErrorBlock message={nearbyQuery.error} onRetry={nearbyQuery.reload} />
          </div>
        ) : nearbyRoutes.length ? (
          <div className="mt-2 space-y-1.5">
            {nearbyRoutes.slice(0, sheetExpanded ? 40 : 12).map((route) => (
              <button
                key={route.id}
                type="button"
                onClick={() => selectRoute(route.id)}
                className="pressable group flex w-full items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 text-left hover:border-line-strong"
              >
                <RoutePill
                  label={route.shortName}
                  colour={route.colour}
                  size="sm"
                  className="min-w-10"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-ink">
                    {route.name}
                  </span>
                  <span className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-muted">
                    <span className="truncate">{route.stopName}</span>
                    <span className="shrink-0">· {formatKm(route.distanceKm)}</span>
                  </span>
                </span>
                {route.liveCount ? (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-live-soft px-2 py-0.5 text-[10.5px] font-bold text-live-ink">
                    <span className="size-1.5 rounded-full bg-live" />
                    {route.liveCount}
                  </span>
                ) : (
                  <span className="shrink-0 rounded-full bg-surface-3 px-2 py-0.5 text-[10px] font-semibold text-muted">
                    Scheduled
                  </span>
                )}
                <ChevronRight className="size-4 shrink-0 text-muted/50 transition-transform group-hover:translate-x-0.5" />
              </button>
            ))}
          </div>
        ) : (
          <div className="mt-2 rounded-xl border border-dashed border-line bg-surface-2 px-4 py-5">
            <p className="text-[13px] font-semibold text-ink">No routes nearby</p>
            <p className="mt-1 text-[12px] leading-relaxed text-muted">
              Move the pin closer to a stop, or pick a different area from the header.
            </p>
          </div>
        )}

        <Link
          to="/nearby"
          className="mt-3 flex items-center justify-between rounded-xl border border-line px-3.5 py-2.5 text-[12px] font-semibold text-ink hover:border-line-strong"
        >
          Browse every stop nearby
          <ArrowRight className="size-3.5" />
        </Link>

        <p className="mt-3 px-1 text-[10.5px] leading-relaxed text-muted">
          Live positions from official GTFS-Realtime and MalaysiaTransit. Stale, invalid and
          out-of-area positions are hidden.
        </p>
      </div>
    </div>
  );

  return (
    <div className="relative h-[calc(100dvh-120px)] lg:grid lg:h-[calc(100dvh-64px)] lg:grid-cols-[1fr_380px]">
      <h1 className="sr-only">Live transit map</h1>

      <div className="relative h-full">
        <TransitMap
          stops={mapStops}
          vehicles={mapVehicles}
          routes={mapRoutes}
          compactVehicles={!selectedRouteId}
          selectedStopId={selectedStopId}
          selectedRouteId={selectedRouteId}
          selectedVehicleId={selectedVehicleId}
          onSelectStop={(stop) => {
            setSelectedStopId(stop.id);
            setSelectedRouteId(null);
            setSelectedVehicleId(null);
            setSheetExpanded(true);
            writeRouteParam(null);
          }}
          onSelectRoute={(id) => {
            selectRoute(id);
          }}
          onSelectVehicle={(id) => {
            setSelectedVehicleId(id);
            setSelectedStopId(null);
            setSheetExpanded(true);
          }}
          focus={focus}
          fitPoints={fitPoints}
          bottomOffset={sheetExpanded ? 12 : 210}
        />

        <div className="pointer-events-none absolute left-4 top-4 z-[500] hidden w-[286px] flex-col gap-2 sm:flex">
          <button
            onClick={() => setSearchOpen(true)}
            className="pressable pointer-events-auto flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-3 text-left shadow-[var(--shadow-float)] hover:border-brand/40"
          >
            <Search className="size-4 shrink-0 text-muted" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12.5px] font-semibold text-ink">
                Search stops and routes
              </span>
              <span className="block truncate text-[10.5px] text-muted">
                GTFS · MalaysiaTransit
              </span>
            </span>
            <kbd className="rounded border border-line bg-surface-2 px-1 py-0.5 text-[9px] font-semibold text-muted">
              ⌘K
            </kbd>
          </button>
        </div>

        <button
          onClick={() => setSearchOpen(true)}
          className="pressable absolute inset-x-3 top-3 z-[500] flex items-center gap-2.5 rounded-xl border border-line bg-surface px-3.5 py-2.5 text-left shadow-[var(--shadow-float)] sm:hidden"
        >
          <Search className="size-4 shrink-0 text-muted" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-semibold text-ink">
              Search stops and routes
            </span>
            <span className="block truncate text-[10.5px] text-muted">
              Find a stop, route or place
            </span>
          </span>
          <MapPin className="size-4 shrink-0 text-green" />
        </button>

        <div className="pointer-events-none absolute bottom-5 left-4 z-[500] hidden items-center gap-2 rounded-full border border-line bg-surface/95 px-3 py-1.5 shadow-sm backdrop-blur lg:flex">
          <span
            className={clsx("live-dot size-1.5 rounded-full", toneDot[freshness])}
          />
          <span className="text-[11px] font-semibold text-ink">
            {selectedRouteId
              ? `${routeVehicles.length} live on ${selectedLabel}`
              : `${vehicles.length} live in ${areaDisplayName(transitArea)}`}
          </span>
          <span className="text-[10.5px] text-muted">
            {newestUpdate ? `· ${formatAgeShort(newestUpdate)}` : ""}
          </span>
          <button
            onClick={refreshAll}
            className="pointer-events-auto inline-flex items-center gap-1 text-[10.5px] font-semibold text-green hover:underline"
          >
            <RefreshCw className="size-3" /> Refresh
          </button>
        </div>
      </div>

      <aside className="hidden h-full min-h-0 flex-col overflow-hidden border-l border-line bg-surface lg:flex">
        {panel}
      </aside>

      <div
        className={clsx(
          "absolute inset-x-0 bottom-0 z-[600] flex flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-[0_-12px_40px_rgba(16,18,38,0.22)] transition-[height] duration-300 ease-out lg:hidden",
          sheetExpanded ? "h-[78%]" : "h-[236px]"
        )}
      >
        <button
          onClick={() => setSheetExpanded((value) => !value)}
          aria-label={sheetExpanded ? "Collapse panel" : "Expand panel"}
          className="relative flex h-8 w-full shrink-0 items-center justify-center"
        >
          <span className="h-1 w-9 rounded-full bg-line-strong" />
          <ChevronDown
            className={clsx(
              "absolute right-4 size-4 text-muted transition-transform",
              sheetExpanded && "rotate-180"
            )}
          />
        </button>
        <div className="min-h-0 flex-1 overflow-hidden">{panel}</div>
      </div>
    </div>
  );
}

/* Kept local so the live panel never pulls the full stop page chrome in. */
function StopDetailsPanel({ stop }: { stop: Stop }) {
  return (
    <div className="p-3.5">
      <p className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-muted">
        {stop.kind === "rail" ? "Station" : "Bus stop"}
      </p>
      <h2 className="mt-0.5 text-[17px] font-extrabold tracking-[-0.02em] text-ink">
        {stop.name}
      </h2>
      <p className="mt-0.5 text-[11.5px] text-muted">{stop.town}</p>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {(stop.routes ?? []).slice(0, 12).map((line) => (
          <RoutePill
            key={line.id}
            label={line.shortName}
            colour={lineColour({
              id: line.id,
              shortName: line.shortName,
              mode: line.mode,
              colour: line.colour,
            })}
            size="sm"
          />
        ))}
      </div>
      <Link
        to={`/stop/${encodeURIComponent(stop.id)}`}
        className="mt-3 flex items-center justify-between rounded-xl border border-line px-3.5 py-2.5 text-[12px] font-semibold text-ink hover:border-line-strong"
      >
        Live arrivals, timetable and map
        <ArrowRight className="size-3.5" />
      </Link>
    </div>
  );
}
