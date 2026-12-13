import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import maplibregl from "maplibre-gl";
import type { FeatureCollection, Geometry, LineString, Point, Polygon } from "geojson";
import clsx from "clsx";
import { Layers, LocateFixed, Minus, Plus, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import type { GeoPoint, Mode, Stop } from "@/lib/types";
import { modeMeta } from "@/lib/modeMeta";
import { basemapStyle } from "@/lib/geocode";
import { compassLabel, formatAgeShort } from "@/lib/geo";
import { labelElement, userElement, vehicleElement } from "./mapIcons";

export interface MapVehicleMarker {
  id: string;
  label: string;
  lat: number;
  lng: number;
  mode: Mode;
  colour: string;
  stale: boolean;
  bearing?: number | null;
  speed?: number | null;
  reportedAt?: string | null;
  receivedAt?: string;
  routeLabel?: string | null;
  operatorName?: string | null;
  tripId?: string | null;
  routeId?: string | null;
}

export interface MapRouteLine {
  id: string;
  label?: string;
  colour: string;
  mode: Mode;
  points: GeoPoint[];
}

interface TransitMapProps {
  stops?: Stop[];
  vehicles?: MapVehicleMarker[];
  routes?: MapRouteLine[];
  selectedStopId?: string | null;
  selectedRouteId?: string | null;
  selectedVehicleId?: string | null;
  onSelectStop?: (stop: Stop) => void;
  onSelectRoute?: (routeId: string) => void;
  onSelectVehicle?: (vehicleId: string) => void;
  onToggleMode?: (mode: Mode) => void;
  focus?: { lat: number; lng: number; zoom?: number; key?: string | number } | null;
  fitPoints?: GeoPoint[] | null;
  modes?: Mode[];
  bottomOffset?: number;
  className?: string;
  compactControls?: boolean;
  /** Draw vehicles as small dots until the user focuses a route. */
  compactVehicles?: boolean;
}

const basemap = (dark: boolean) => basemapStyle(dark);

/**
 * Map paint colours for the active theme. One palette covers lines, stops,
 * selection and the location accuracy ring so the map matches the rest of
 * the interface instead of carrying its own one-off colours.
 */
function mapPalette(dark: boolean) {
  return {
    accent: dark ? "#6b5cf2" : "#5b4be1",
    accentSoft: dark ? "#8f83ff" : "#8f83ff",
    casing: dark ? "#0d0f1e" : "#ffffff",
    stationFill: dark ? "#171a2c" : "#ffffff",
    stationCore: dark ? "#eef0fb" : "#14162b",
    stationStroke: dark ? "#5b6384" : "#a7abc7",
    clusterFill: dark ? "#232840" : "#ece9ff",
    clusterStroke: dark ? "#3a4062" : "#ffffff",
    clusterText: dark ? "#b1a7ff" : "#3f31bf",
  };
}

const ROUTE_SOURCE = "jnl-rail-lines";
const BUS_SOURCE = "jnl-bus-routes";
const STATIONS_SOURCE = "jnl-stations";
const SELECTED_STOP_SOURCE = "jnl-selected-stop";
const SELECTED_ROUTE_SOURCE = "jnl-selected-route";
const ACCURACY_SOURCE = "jnl-location-accuracy";

interface RouteProperties {
  id: string;
  colour: string;
  label: string;
}

interface StationProperties {
  id: string;
  name: string;
  colour: string;
  kind: "rail" | "bus";
  selected: boolean;
}

type RouteData = FeatureCollection<LineString, RouteProperties>;
type StationData = FeatureCollection<Point, StationProperties>;
type AccuracyData = FeatureCollection<Polygon>;

interface MapData {
  rail: RouteData;
  bus: RouteData;
  stations: StationData;
  accuracy: AccuracyData;
}

const emptyCollection = <G extends Geometry | null, P>(): FeatureCollection<G, P> => ({
  type: "FeatureCollection",
  features: [],
});

const EMPTY_ACCURACY: AccuracyData = { type: "FeatureCollection", features: [] };

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string
  );

function vehiclePopupHtml(vehicle: MapVehicleMarker): string {
  const time = vehicle.reportedAt ?? vehicle.receivedAt;
  const speedKmh =
    vehicle.speed === null || vehicle.speed === undefined ? null : Math.round(vehicle.speed * 3.6);
  const heading = compassLabel(vehicle.bearing);
  const detailLines = [
    vehicle.routeLabel ? `Route ${escapeHtml(vehicle.routeLabel)}` : null,
    vehicle.operatorName ? escapeHtml(vehicle.operatorName) : null,
    speedKmh === null ? null : `${speedKmh} km/h`,
    heading ? `heading ${heading}` : null,
    vehicle.stale ? "Stale position" : time ? formatAgeShort(time) : null,
  ].filter(Boolean);
  return (
    `<div class="font-semibold">${escapeHtml(vehicle.label)}</div>` +
    (detailLines.length ? `<div class="jnl-popup-note">${detailLines.join(" · ")}</div>` : "")
  );
}

function addAppLayers(map: maplibregl.Map, isDark: boolean, data: MapData) {
  if (map.getLayer("jnl-accuracy-line")) return;
  const palette = mapPalette(isDark);

  if (!map.getSource(ROUTE_SOURCE)) {
    map.addSource(ROUTE_SOURCE, { type: "geojson", data: data.rail });
  }
  if (!map.getSource(BUS_SOURCE)) {
    map.addSource(BUS_SOURCE, { type: "geojson", data: data.bus });
  }
  if (!map.getSource(STATIONS_SOURCE)) {
    map.addSource(STATIONS_SOURCE, {
      type: "geojson",
      data: data.stations,
      // Stops are only ever drawn for the current area or a single route now,
      // so clustering just produces confusing numbered bubbles.
      cluster: false,
    });
  }
  if (!map.getSource(ACCURACY_SOURCE)) {
    map.addSource(ACCURACY_SOURCE, { type: "geojson", data: data.accuracy });
  }
  if (!map.getSource(SELECTED_STOP_SOURCE)) {
    map.addSource(SELECTED_STOP_SOURCE, { type: "geojson", data: emptyCollection() });
  }
  if (!map.getSource(SELECTED_ROUTE_SOURCE)) {
    map.addSource(SELECTED_ROUTE_SOURCE, { type: "geojson", data: emptyCollection() });
  }

  map.addLayer({
    id: "jnl-rail-hit",
    type: "line",
    source: ROUTE_SOURCE,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": palette.accent, "line-width": 16, "line-opacity": 0.01 },
  });

  map.addLayer({
    id: "jnl-bus-hit",
    type: "line",
    source: BUS_SOURCE,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": palette.accent, "line-width": 14, "line-opacity": 0.01 },
  });

  map.addLayer({
    id: "jnl-rail-casing",
    type: "line",
    source: ROUTE_SOURCE,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": palette.casing,
      "line-width": ["interpolate", ["linear"], ["zoom"], 9, 5, 14, 9],
      "line-opacity": 0.7,
    },
  });

  map.addLayer({
    id: "jnl-rail",
    type: "line",
    source: ROUTE_SOURCE,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["get", "colour"],
      "line-width": ["interpolate", ["linear"], ["zoom"], 9, 3, 14, 5],
      "line-opacity": 0.95,
    },
  });

  map.addLayer({
    id: "jnl-bus-routes",
    type: "line",
    source: BUS_SOURCE,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["get", "colour"],
      "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2, 14, 3.5],
      "line-opacity": 0.75,
    },
  });

  map.addLayer({
    id: "jnl-accuracy-fill",
    type: "fill",
    source: ACCURACY_SOURCE,
    paint: { "fill-color": palette.accent, "fill-opacity": 0.09 },
  });

  map.addLayer({
    id: "jnl-accuracy-line",
    type: "line",
    source: ACCURACY_SOURCE,
    paint: { "line-color": palette.accent, "line-opacity": 0.4, "line-width": 1 },
  });

  map.addLayer({
    id: "jnl-selected-route-casing",
    type: "line",
    source: SELECTED_ROUTE_SOURCE,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: { "line-color": palette.casing, "line-width": 11, "line-opacity": 0.9 },
  });

  map.addLayer({
    id: "jnl-selected-route",
    type: "line",
    source: SELECTED_ROUTE_SOURCE,
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": ["get", "colour"],
      "line-width": 6,
      "line-opacity": 1,
    },
  });

  map.addLayer({
    id: "jnl-clusters",
    type: "circle",
    source: STATIONS_SOURCE,
    filter: ["has", "point_count"],
    paint: {
      "circle-color": palette.clusterFill,
      "circle-opacity": 0.95,
      "circle-radius": ["step", ["get", "point_count"], 10, 30, 13, 150, 16, 800, 20],
      "circle-stroke-width": 1.5,
      "circle-stroke-color": palette.clusterStroke,
    },
  });

  map.addLayer({
    id: "jnl-cluster-count",
    type: "symbol",
    source: STATIONS_SOURCE,
    filter: ["has", "point_count"],
    layout: {
      "text-field": ["get", "point_count_abbreviated"],
      "text-size": 9.5,
      "text-font": ["Open Sans Semibold", "Arial Unicode MS Bold"],
    },
    paint: { "text-color": palette.clusterText },
  });

  map.addLayer({
    id: "jnl-station-halo",
    type: "circle",
    source: SELECTED_STOP_SOURCE,
    paint: {
      "circle-radius": 18,
      "circle-color": palette.accent,
      "circle-opacity": 0.2,
      "circle-stroke-width": 1,
      "circle-stroke-color": palette.accent,
      "circle-stroke-opacity": 0.4,
    },
  });

  map.addLayer({
    id: "jnl-stations",
    type: "circle",
    source: STATIONS_SOURCE,
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-radius": [
        "interpolate",
        ["linear"],
        ["zoom"],
        10,
        ["case", ["==", ["get", "kind"], "bus"], 1.8, 3],
        15,
        ["case", ["==", ["get", "kind"], "bus"], 3.2, 6],
      ],
      "circle-color": [
        "case",
        ["==", ["get", "selected"], true],
        palette.stationCore,
        palette.stationFill,
      ],
      "circle-stroke-width": [
        "case",
        ["==", ["get", "selected"], true],
        3,
        ["case", ["==", ["get", "kind"], "bus"], 1.2, 2],
      ],
      "circle-stroke-color": [
        "case",
        ["==", ["get", "selected"], true],
        palette.accent,
        palette.stationStroke,
      ],
    },
  });

  map.addLayer({
    id: "jnl-station-hits",
    type: "circle",
    source: STATIONS_SOURCE,
    filter: ["!", ["has", "point_count"]],
    paint: {
      "circle-radius": 14,
      "circle-color": "#FFFFFF",
      "circle-opacity": 0.01,
      "circle-stroke-width": 0,
    },
  });
}

function circlePolygon(lat: number, lng: number, radiusMetres: number): AccuracyData {
  const radius = Math.max(20, Math.min(radiusMetres, 900));
  const dLat = radius / 111_320;
  const dLng = radius / (111_320 * Math.cos((lat * Math.PI) / 180) || 1);
  const ring: [number, number][] = [];
  for (let i = 0; i <= 48; i += 1) {
    const angle = (i / 48) * Math.PI * 2;
    ring.push([lng + Math.cos(angle) * dLng, lat + Math.sin(angle) * dLat]);
  }
  return {
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        properties: {},
        geometry: { type: "Polygon", coordinates: [ring] },
      },
    ],
  };
}

function Toggle({
  checked,
  onChange,
  label,
  hint,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
}) {
  return (
    <button
      type="button"
      onClick={() => onChange(!checked)}
      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left transition-colors hover:bg-surface-3"
      role="switch"
      aria-checked={checked}
    >
      <span
        className={clsx(
          "relative h-4.5 w-8 shrink-0 rounded-full transition-colors",
          checked ? "bg-brand" : "bg-line-strong"
        )}
      >
        <span
          className={clsx(
            "absolute top-0.5 size-3.5 rounded-full bg-white shadow-sm transition-all",
            checked ? "left-4" : "left-0.5"
          )}
        />
      </span>
      <span className="min-w-0">
        <span className="block text-[12.5px] font-semibold text-ink">{label}</span>
        {hint && <span className="block text-[10.5px] text-muted">{hint}</span>}
      </span>
    </button>
  );
}

export function TransitMap({
  stops = [],
  vehicles = [],
  routes = [],
  selectedStopId,
  selectedRouteId,
  selectedVehicleId,
  onSelectStop,
  onSelectRoute,
  onSelectVehicle,
  onToggleMode,
  focus,
  fitPoints,
  modes,
  bottomOffset = 16,
  className,
  compactControls = false,
  compactVehicles = false,
}: TransitMapProps) {
  const { location, resolvedTheme, prefs } = useApp();
  const isDark = resolvedTheme === "dark";

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const themeRef = useRef(isDark);
  const appliedTheme = useRef(isDark);
  const onSelectRef = useRef(onSelectStop);
  const onSelectRouteRef = useRef(onSelectRoute);
  const onSelectVehicleRef = useRef(onSelectVehicle);
  const stopsRef = useRef(stops);
  const vehicleMarkers = useRef(new Map<string, maplibregl.Marker>());
  const vehiclePopups = useRef(new Map<string, maplibregl.Popup>());
  const vehicleGlides = useRef(new Map<string, number>());
  const labelMarkers = useRef<maplibregl.Marker[]>([]);
  const userMarker = useRef<maplibregl.Marker | null>(null);

  const [ready, setReady] = useState(false);
  const [zoom, setZoom] = useState(12);
  const [layersOpen, setLayersOpen] = useState(false);
  const [showVehicles, setShowVehicles] = useState(true);
  const [showStations, setShowStations] = useState(true);
  const [showRails] = useState(false);
  // Route-first map: no nationwide line spaghetti. A selected route is drawn
  // explicitly; these switches stay for manual exploration.
  const [showBusRoutes] = useState(false);

  useEffect(() => {
    themeRef.current = isDark;
  }, [isDark]);

  useEffect(() => {
    onSelectRef.current = onSelectStop;
  }, [onSelectStop]);

  useEffect(() => {
    onSelectRouteRef.current = onSelectRoute;
  }, [onSelectRoute]);

  useEffect(() => {
    onSelectVehicleRef.current = onSelectVehicle;
  }, [onSelectVehicle]);

  useEffect(() => {
    stopsRef.current = stops;
  }, [stops]);

  /**
   * Move a marker to a new fix instead of teleporting it. Polls arrive every
   * 20-30 seconds; gliding makes the reported motion readable while still
   * snapping to corrections (a different trip, a provider jump) instantly.
   */
  const glideMarker = useCallback(
    (marker: maplibregl.Marker, lng: number, lat: number, id: string) => {
      const running = vehicleGlides.current.get(id);
      if (running !== undefined) cancelAnimationFrame(running);

      const from = marker.getLngLat();
      const distance = Math.hypot(lng - from.lng, lat - from.lat);
      const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      // A first placement, a correction of more than ~2 km, or reduced motion
      // should land immediately rather than animate across the city.
      if (reducedMotion || distance < 1e-6 || distance > 0.02) {
        marker.setLngLat([lng, lat]);
        vehicleGlides.current.delete(id);
        return;
      }

      const start = performance.now();
      const duration = 1_200;
      const step = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(1 - t, 3);
        marker.setLngLat([
          from.lng + (lng - from.lng) * eased,
          from.lat + (lat - from.lat) * eased,
        ]);
        if (t < 1) vehicleGlides.current.set(id, requestAnimationFrame(step));
        else vehicleGlides.current.delete(id);
      };
      vehicleGlides.current.set(id, requestAnimationFrame(step));
    },
    []
  );

  const activeModes = modes ?? prefs.modes;

  const visibleStops = useMemo(
    () =>
      stops.filter(
        (stop) => stop.modes.length === 0 || stop.modes.some((mode) => activeModes.includes(mode))
      ),
    [stops, activeModes]
  );

  const visibleVehicles = useMemo(
    () => vehicles.filter((vehicle) => activeModes.includes(vehicle.mode)),
    [vehicles, activeModes]
  );

  const visibleRoutes = useMemo(
    () => routes.filter((route) => route.points.length > 1 && activeModes.includes(route.mode)),
    [routes, activeModes]
  );

  const railRoutes = useMemo(
    () => visibleRoutes.filter((route) => route.mode !== "bus"),
    [visibleRoutes]
  );
  const busRoutes = useMemo(
    () => visibleRoutes.filter((route) => route.mode === "bus" || route.mode === "walk"),
    [visibleRoutes]
  );

  const railData = useMemo<RouteData>(
    () => ({
      type: "FeatureCollection",
      features: railRoutes.map((route) => ({
        type: "Feature",
        properties: { id: route.id, colour: route.colour, label: route.label ?? "" },
        geometry: {
          type: "LineString",
          coordinates: route.points.map((point) => [point.lng, point.lat]),
        },
      })),
    }),
    [railRoutes]
  );

  const busData = useMemo<RouteData>(
    () => ({
      type: "FeatureCollection",
      features: busRoutes.map((route) => ({
        type: "Feature",
        properties: { id: route.id, colour: route.colour, label: route.label ?? "" },
        geometry: {
          type: "LineString",
          coordinates: route.points.map((point) => [point.lng, point.lat]),
        },
      })),
    }),
    [busRoutes]
  );

  const stationsData = useMemo<StationData>(
    () => ({
      type: "FeatureCollection",
      features: visibleStops.map((stop) => ({
        type: "Feature",
        properties: {
          id: stop.id,
          name: stop.name,
          colour: stop.routes?.[0]?.colour ?? modeMeta[stop.modes[0] ?? "bus"].colour,
          kind: stop.kind,
          selected: stop.id === selectedStopId,
        },
        geometry: { type: "Point", coordinates: [stop.lng, stop.lat] },
      })),
    }),
    [visibleStops, selectedStopId]
  );

  const accuracyData = useMemo<AccuracyData>(
    () =>
      location.source === "gps" && location.accuracy
        ? circlePolygon(location.lat, location.lng, location.accuracy)
        : EMPTY_ACCURACY,
    [location.source, location.lat, location.lng, location.accuracy]
  );

  const selectedStopData = useMemo<StationData>(
    () => ({
      type: "FeatureCollection",
      features: visibleStops
        .filter((stop) => stop.id === selectedStopId)
        .map((stop) => ({
          type: "Feature",
          properties: {
            id: stop.id,
            name: stop.name,
            colour: stop.routes?.[0]?.colour ?? modeMeta[stop.modes[0] ?? "bus"].colour,
            kind: stop.kind,
            selected: true,
          },
          geometry: { type: "Point", coordinates: [stop.lng, stop.lat] },
        })),
    }),
    [visibleStops, selectedStopId]
  );

  const selectedRouteData = useMemo<RouteData>(() => {
    const route = visibleRoutes.find((item) => item.id === selectedRouteId);
    if (!route) return { type: "FeatureCollection", features: [] };
    return {
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: { id: route.id, colour: route.colour, label: route.label ?? "" },
          geometry: {
            type: "LineString",
            coordinates: route.points.map((point) => [point.lng, point.lat]),
          },
        },
      ],
    };
  }, [visibleRoutes, selectedRouteId]);

  const dataRef = useRef<MapData>({
    rail: emptyCollection(),
    bus: emptyCollection(),
    stations: emptyCollection(),
    accuracy: emptyCollection(),
  });

  const showLabels = zoom >= 13;
  const wideAccuracy = Boolean(
    location.source === "gps" && location.accuracy && location.accuracy > 80
  );

  const installLayers = useCallback((map: maplibregl.Map) => {
    addAppLayers(map, themeRef.current, dataRef.current);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const map = new maplibregl.Map({
      container,
      style: basemap(themeRef.current),
      center: [location.lng, location.lat],
      zoom: 12,
      minZoom: 8,
      maxZoom: 18,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: false,
    });
    mapRef.current = map;
    appliedTheme.current = themeRef.current;
    map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");

    map.on("style.load", () => {
      installLayers(map);
      setReady(true);
    });

    map.on("zoomend", () => setZoom(map.getZoom()));

    map.on("click", "jnl-station-hits", (event) => {
      const id = event.features?.[0]?.properties?.id;
      if (typeof id !== "string") return;
              const stop = stopsRef.current.find((item) => item.id === id);
        if (stop) onSelectRef.current?.(stop);
    });

    map.on("click", "jnl-clusters", (event) => {
      const feature = event.features?.[0];
      const clusterId = feature?.properties?.cluster_id;
      const coordinates = (feature?.geometry as Point | undefined)?.coordinates;
      if (clusterId === undefined || !coordinates) return;
      const source = map.getSource(STATIONS_SOURCE) as maplibregl.GeoJSONSource | undefined;
      source
        ?.getClusterExpansionZoom(clusterId)
        .then((zoom) => map.easeTo({ center: coordinates as [number, number], zoom }))
        .catch(() => undefined);
    });

    const routeClick = (event: maplibregl.MapMouseEvent & { features?: maplibregl.MapGeoJSONFeature[] }) => {
      const id = event.features?.[0]?.properties?.id;
      if (typeof id === "string") onSelectRouteRef.current?.(id);
    };
    map.on("click", "jnl-rail-hit", routeClick);
    map.on("click", "jnl-bus-hit", routeClick);
    map.on("mouseenter", "jnl-rail-hit", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseenter", "jnl-bus-hit", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "jnl-rail-hit", () => {
      map.getCanvas().style.cursor = "";
    });
    map.on("mouseleave", "jnl-bus-hit", () => {
      map.getCanvas().style.cursor = "";
    });

    map.on("mouseenter", "jnl-station-hits", () => {
      map.getCanvas().style.cursor = "pointer";
    });
    map.on("mouseleave", "jnl-station-hits", () => {
      map.getCanvas().style.cursor = "";
    });

    return () => {
      labelMarkers.current.forEach((marker) => marker.remove());
      labelMarkers.current = [];
      vehicleMarkers.current.forEach((marker) => marker.remove());
      vehicleMarkers.current.clear();
      vehicleGlides.current.forEach((frame) => cancelAnimationFrame(frame));
      vehicleGlides.current.clear();
      vehiclePopups.current.clear();
      userMarker.current?.remove();
      userMarker.current = null;
      map.remove();
      mapRef.current = null;
      setReady(false);
    };
    // The map is created once; later props are applied through refs/effects.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [installLayers]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    if (appliedTheme.current === isDark) return;
    appliedTheme.current = isDark;
    map.setStyle(basemap(isDark));
  }, [isDark, ready]);

  useEffect(() => {
    dataRef.current = { rail: railData, bus: busData, stations: stationsData, accuracy: accuracyData };
    const map = mapRef.current;
    if (!map || !ready) return;
    (map.getSource(ROUTE_SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(railData);
    (map.getSource(BUS_SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(busData);
    (map.getSource(STATIONS_SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(stationsData);
    (map.getSource(ACCURACY_SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(accuracyData);
    (map.getSource(SELECTED_STOP_SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(selectedStopData);
    (map.getSource(SELECTED_ROUTE_SOURCE) as maplibregl.GeoJSONSource | undefined)?.setData(selectedRouteData);
  }, [railData, busData, stationsData, accuracyData, selectedStopData, selectedRouteData, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const setVisible = (id: string, visible: boolean) => {
      if (map.getLayer(id)) {
        map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
      }
    };
    setVisible("jnl-rail-casing", showRails);
    setVisible("jnl-rail", showRails);
    setVisible("jnl-bus-routes", showBusRoutes);
    setVisible("jnl-stations", showStations);
    setVisible("jnl-clusters", showStations);
    setVisible("jnl-cluster-count", showStations);
    setVisible("jnl-station-halo", showStations);
    setVisible("jnl-station-hits", showStations);
  }, [showRails, showBusRoutes, showStations, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !focus) return;
    map.flyTo({ center: [focus.lng, focus.lat], zoom: focus.zoom ?? 15, duration: 900 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus?.lat, focus?.lng, focus?.zoom, focus?.key, ready]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready || !fitPoints || fitPoints.length < 2) return;
    const bounds = new maplibregl.LngLatBounds();
    for (const point of fitPoints) bounds.extend([point.lng, point.lat]);
    map.fitBounds(bounds, { padding: 45, duration: 700, maxZoom: 14 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, fitPoints]);

  useEffect(() => {
    const map = mapRef.current;
    labelMarkers.current.forEach((marker) => marker.remove());
    labelMarkers.current = [];
    if (!map || !ready || !showLabels) return;

    visibleStops
      .filter(
        (stop) =>
          stop.id === selectedStopId ||
          (stop.kind === "rail" && (stop.routeCount ?? stop.lines.length) >= 2)
      )
      .slice(0, 80)
      .forEach((stop) => {
        const marker = new maplibregl.Marker({
          element: labelElement(stop.name),
          anchor: "left",
          offset: [9, 0],
        })
          .setLngLat([stop.lng, stop.lat])
          .addTo(map);
        labelMarkers.current.push(marker);
      });

    return () => {
      labelMarkers.current.forEach((marker) => marker.remove());
      labelMarkers.current = [];
    };
  }, [ready, showLabels, visibleStops, selectedStopId]);

  // Vehicle markers are reused; only new ids create a DOM marker.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const registry = vehicleMarkers.current;
    const wanted = showVehicles ? visibleVehicles : [];
    const wantedIds = new Set(wanted.map((vehicle) => vehicle.id));

    registry.forEach((marker, id) => {
      if (!wantedIds.has(id)) {
        marker.remove();
        registry.delete(id);
        vehiclePopups.current.get(id)?.remove();
        vehiclePopups.current.delete(id);
        const frame = vehicleGlides.current.get(id);
        if (frame !== undefined) cancelAnimationFrame(frame);
        vehicleGlides.current.delete(id);
      }
    });

    wanted.forEach((vehicle) => {
      const existing = registry.get(vehicle.id);
      if (existing) {
        glideMarker(existing, vehicle.lng, vehicle.lat, vehicle.id);
        const element = existing.getElement();
        const compact = compactVehicles && vehicle.id !== selectedVehicleId;
        element.classList.toggle("is-stale", vehicle.stale);
        element.classList.toggle("is-selected", vehicle.id === selectedVehicleId);
        element.classList.toggle("is-compact", compact);
        element.textContent = compact ? "" : vehicle.label;
        element.style.background = vehicle.stale ? "#7d8299" : vehicle.colour;
        element.title = vehicle.stale
          ? `${vehicle.label} (stale position)`
          : `${vehicle.label} · ${formatAgeShort(vehicle.reportedAt ?? vehicle.receivedAt)}`;
        vehiclePopups.current.get(vehicle.id)?.setHTML(vehiclePopupHtml(vehicle));
        return;
      }

      const element = vehicleElement(
        vehicle.label,
        vehicle.colour,
        vehicle.mode,
        vehicle.stale,
        vehicle.id === selectedVehicleId,
        compactVehicles
      );
      const marker = new maplibregl.Marker({ element, anchor: "center" })
        .setLngLat([vehicle.lng, vehicle.lat])
        .addTo(map);

      const popup = new maplibregl.Popup({
        offset: 16,
        closeButton: false,
        className: "jnl-popup",
      }).setHTML(vehiclePopupHtml(vehicle));
      vehiclePopups.current.set(vehicle.id, popup);

      element.addEventListener("mouseenter", () => {
        popup.setLngLat(marker.getLngLat()).addTo(map);
      });
      element.addEventListener("mouseleave", () => popup.remove());
      element.addEventListener("click", (event) => {
        event.stopPropagation();
        popup.remove();
        onSelectVehicleRef.current?.(vehicle.id);
      });

      registry.set(vehicle.id, marker);
    });
  }, [ready, showVehicles, visibleVehicles, selectedVehicleId, compactVehicles, glideMarker]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    userMarker.current?.remove();
    userMarker.current = new maplibregl.Marker({
      element: userElement(wideAccuracy),
      anchor: "center",
    })
      .setLngLat([location.lng, location.lat])
      .addTo(map);
    return () => {
      userMarker.current?.remove();
      userMarker.current = null;
    };
  }, [ready, location.lat, location.lng, wideAccuracy]);

  const zoomIn = () => mapRef.current?.zoomIn();
  const zoomOut = () => mapRef.current?.zoomOut();
  const locate = () => {
    mapRef.current?.flyTo({ center: [location.lng, location.lat], zoom: 15, duration: 900 });
  };

  return (
    <div className={clsx("relative h-full w-full overflow-hidden bg-surface-3", className)}>
      <div ref={containerRef} className="h-full w-full" aria-label="Transit map" />

      <div
        className="pointer-events-none absolute right-3 z-[500] flex flex-col items-end gap-2"
        style={{ bottom: bottomOffset }}
      >
        {layersOpen && (
          <div className="pointer-events-auto mb-1 w-[232px] animate-fade-up rounded-xl border border-line bg-surface p-2 shadow-[0_16px_44px_rgba(20,43,59,0.22)]">
            <div className="flex items-center justify-between px-2 pb-1 pt-0.5">
              <span className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">
                Map layers
              </span>
              <button
                onClick={() => setLayersOpen(false)}
                className="rounded p-1 text-muted hover:bg-surface-3 hover:text-ink"
                aria-label="Close map layers"
              >
                <X className="size-3.5" />
              </button>
            </div>
            <Toggle checked={showVehicles} onChange={setShowVehicles} label="Vehicles" hint="Official positions" />
            <Toggle checked={showStations} onChange={setShowStations} label="Stops and stations" />
            {onToggleMode && (
              <div className="mt-1 border-t border-line px-2 pb-1 pt-2">
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.08em] text-muted">
                  Transport modes
                </p>
                <div className="flex flex-wrap gap-1">
                  {(["mrt", "lrt", "monorail", "ktm", "erl", "ferry", "bus"] as Mode[]).map((mode) => {
                    const active = activeModes.includes(mode);
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onToggleMode(mode)}
                        aria-pressed={active}
                        className={clsx(
                          "rounded-md border px-1.5 py-1 text-[10px] font-semibold transition-colors",
                          active
                            ? "border-green/40 bg-live-soft text-live-ink"
                            : "border-line text-muted hover:text-ink"
                        )}
                      >
                        {modeMeta[mode].short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {!compactControls && (
          <button
            type="button"
            onClick={() => setLayersOpen((value) => !value)}
            aria-label="Map layers"
            aria-expanded={layersOpen}
            className={clsx(
              "pointer-events-auto flex size-10 items-center justify-center rounded-xl border shadow-[0_6px_20px_rgba(20,43,59,0.16)] transition-colors",
              layersOpen
                ? "border-navy bg-navy text-white"
                : "border-line bg-surface text-ink hover:bg-surface-3"
            )}
          >
            <Layers className="size-4.5" />
          </button>
        )}

        <div className="pointer-events-auto flex flex-col overflow-hidden rounded-xl border border-line bg-surface shadow-[0_6px_20px_rgba(20,43,59,0.16)]">
          <button
            type="button"
            onClick={zoomIn}
            aria-label="Zoom in"
            className="flex size-10 items-center justify-center text-ink hover:bg-surface-3"
          >
            <Plus className="size-4.5" />
          </button>
          <span className="h-px bg-line" />
          <button
            type="button"
            onClick={zoomOut}
            aria-label="Zoom out"
            className="flex size-10 items-center justify-center text-ink hover:bg-surface-3"
          >
            <Minus className="size-4.5" />
          </button>
        </div>

        <button
          type="button"
          onClick={locate}
          aria-label="Centre map on my location"
          className="pointer-events-auto flex size-10 items-center justify-center rounded-xl border border-line bg-surface text-green shadow-[0_6px_20px_rgba(20,43,59,0.16)] hover:bg-mint dark:hover:bg-brand/15"
        >
          <LocateFixed className="size-4.5" />
        </button>
      </div>
    </div>
  );
}
