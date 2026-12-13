import { useEffect, useState } from "react";
import type { Line, Mode, Stop } from "@/lib/types";
import {
  countRoutesByMode,
  getRoute,
  getRouteShape,
  getRouteStops,
  getScheduledArrivals,
  getStop,
  getStopRoutes,
  listAlerts,
  listFeedStatus,
  getRouteSchedule,
  listMapNetwork,
  listOperators,
  listRoutes,
  nearbyStops,
  orderedStopsToStops,
  searchCatalog,
  type NearbyResult,
} from "@/lib/api/transport";
import type {
  CatalogSearchResult,
  FeedStatus,
  MapNetwork,
  RouteScheduleRow,
} from "@/lib/api/types";
import { useAsync } from "./useAsync";
import { searchMalaysiaTransitStops } from "@/lib/api/malaysiaTransit";
import { searchPlaces, type PlaceSuggestion } from "@/lib/geocode";

export function useOperators() {
  return useAsync(listOperators, [], {});
}

export function useRoutes(options: {
  operatorId?: string | null;
  group?: "all" | "rail" | "bus";
  query?: string;
  page?: number;
  pageSize?: number;
}) {
  return useAsync(
    () => listRoutes(options),
    [options.operatorId, options.group, options.query, options.page, options.pageSize],
    {}
  );
}

export function useRouteModeCounts() {
  return useAsync(countRoutesByMode, []);
}

export function useRoute(routeId: string | undefined) {
  return useAsync(() => (routeId ? getRoute(routeId) : Promise.resolve(null)), [routeId], {
    enabled: Boolean(routeId),
  });
}

export function useRouteStops(route: Line | null) {
  return useAsync(
    async () => {
      if (!route) return [];
      const rows = await getRouteStops(route.id);
      return rows.length ? orderedStopsToStops(rows, route) : [];
    },
    [route?.id, route?.mode, route?.operator],
    { enabled: Boolean(route) }
  );
}

export function useRouteShape(routeId: string | null) {
  return useAsync(
    () => (routeId ? getRouteShape(routeId) : Promise.resolve([])),
    [routeId],
    { enabled: Boolean(routeId) }
  );
}

export function useStop(stopId: string | undefined) {
  return useAsync(() => (stopId ? getStop(stopId) : Promise.resolve(null)), [stopId], {
    enabled: Boolean(stopId),
  });
}

export function useStopRoutes(stopId: string | undefined) {
  return useAsync(
    () => (stopId ? getStopRoutes(stopId) : Promise.resolve([])),
    [stopId],
    { enabled: Boolean(stopId) }
  );
}

export function useNearbyStops(options: {
  lat: number;
  lng: number;
  radiusM: number;
  limit?: number;
  modes?: Mode[];
  enabled?: boolean;
}) {
  const lat = Math.round(options.lat * 10_000) / 10_000;
  const lng = Math.round(options.lng * 10_000) / 10_000;
  const modes = [...(options.modes ?? [])].sort().join(",");
  return useAsync<NearbyResult[]>(
    () =>
      nearbyStops({
        lat,
        lng,
        radiusM: options.radiusM,
        limit: options.limit,
        modes: options.modes,
      }),
    [lat, lng, options.radiusM, options.limit, modes],
    { enabled: options.enabled ?? true }
  );
}

export function useScheduledArrivals(stopId: string | undefined) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setTick((value) => value + 1), 60_000);
    return () => window.clearInterval(id);
  }, []);
  return useAsync(
    () => (stopId ? getScheduledArrivals(stopId, new Date()) : Promise.resolve([])),
    [stopId, tick],
    { enabled: Boolean(stopId) }
  );
}

export function useFeedStatus() {
  return useAsync<FeedStatus[]>(() => listFeedStatus(), [], {});
}

export function useAlerts() {
  return useAsync(() => listAlerts(), [], {});
}

export function useCatalogSearch(
  query: string,
  limit = 12,
  options: { malaysiaTransit?: boolean; area?: import("@/lib/api/malaysiaTransit").MalaysiaTransitArea } = {}
) {
  const [results, setResults] = useState<CatalogSearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const includeMalaysiaTransit = options.malaysiaTransit ?? false;
  const area = options.area ?? "penang";

  useEffect(() => {
    const term = query.trim();
    if (!term) {
      setResults([]);
      setLoading(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      Promise.allSettled([
        searchCatalog(term, limit),
        includeMalaysiaTransit
          ? searchMalaysiaTransitStops(term, area)
          : Promise.resolve([]),
      ]).then(([catalogResult, malaysiaResult]) => {
        if (cancelled) return;
        const catalog =
          catalogResult.status === "fulfilled" ? catalogResult.value : [];
        const providerStops =
          malaysiaResult.status === "fulfilled" ? malaysiaResult.value : [];
        const merged: CatalogSearchResult[] = [
          ...catalog,
          ...providerStops.map((stop, index) => ({
            type: "malaysia-stop" as const,
            stop,
            score: Math.max(20, 85 - index * 4),
          })),
        ]
          .sort((a, b) => b.score - a.score)
          .slice(0, limit);
        setResults(merged);
        if (catalogResult.status === "rejected" && malaysiaResult.status === "rejected") {
          setError(
            catalogResult.reason instanceof Error
              ? catalogResult.reason.message
              : String(catalogResult.reason)
          );
        } else {
          setError(null);
        }
        setLoading(false);
      });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query, limit, includeMalaysiaTransit, area]);

  return { results, loading, error };
}

/** Geoapify places/addresses for the global search dialog, debounced and abortable. */
export function usePlaceSearch(
  query: string,
  options: { near?: { lat: number; lng: number }; limit?: number } = {}
) {
  const limit = options.limit ?? 6;
  const lat = options.near ? Math.round(options.near.lat * 100) / 100 : null;
  const lng = options.near ? Math.round(options.near.lng * 100) / 100 : null;
  const [results, setResults] = useState<PlaceSuggestion[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const term = query.trim();
    if (term.length < 2) {
      setResults([]);
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    setLoading(true);
    const timer = window.setTimeout(() => {
      searchPlaces(term, controller.signal, lat !== null && lng !== null ? { lat, lng } : undefined)
        .then((items) => {
          if (controller.signal.aborted) return;
          setResults(items.slice(0, limit));
          setLoading(false);
        })
        .catch(() => {
          if (controller.signal.aborted) return;
          setResults([]);
          setLoading(false);
        });
    }, 250);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, lat, lng, limit]);

  return { results, loading };
}

export type { Stop };

export function useMapNetwork() {
  return useAsync<MapNetwork>(() => listMapNetwork(), [], {});
}

export function useRouteSchedule(routeId: string | undefined) {
  return useAsync<RouteScheduleRow[]>(
    () => (routeId ? getRouteSchedule(routeId) : Promise.resolve([])),
    [routeId],
    { enabled: Boolean(routeId) }
  );
}
