import { useCallback, useEffect, useRef, useState, type DependencyList } from "react";
import {
  MALAYSIA_TRANSIT_DEFAULT_AREA,
  fetchMalaysiaTransitArrivals,
  fetchMalaysiaTransitRealtime,
  fetchMalaysiaTransitStatus,
  type MalaysiaTransitArea,
  type MalaysiaTransitArrivals,
  type MalaysiaTransitRealtime,
  type MalaysiaTransitStatus,
} from "@/lib/api/malaysiaTransit";

interface PollingState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  lastUpdated: string | null;
  refresh: () => void;
  /** True while a request is in flight. */
  isRefreshing: boolean;
}

/** Polling pauses in a hidden tab and resumes with a fresh fetch. */
function useDocumentHidden(): boolean {
  const [hidden, setHidden] = useState(
    () => typeof document !== "undefined" && document.visibilityState === "hidden"
  );
  useEffect(() => {
    const onVisibility = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);
  return hidden;
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

/**
 * Polls the backend proxy. A failed refresh keeps the last good response
 * visible and only records the error, so a provider outage never blanks the
 * map or an arrivals board.
 */
function useMalaysiaTransitPolling<T>(
  loader: (signal: AbortSignal) => Promise<T>,
  deps: DependencyList,
  pollMs: number
): PollingState<T> {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const hidden = useDocumentHidden();
  const loaderRef = useRef(loader);
  loaderRef.current = loader;

  useEffect(() => {
    // A hidden tab keeps its last snapshot and stops hitting the provider.
    if (hidden) return;

    let cancelled = false;
    let controller = new AbortController();
    let timer: number | null = null;

    const load = () => {
      controller.abort();
      controller = new AbortController();
      setIsRefreshing(true);
      loaderRef
        .current(controller.signal)
        .then((value) => {
          if (cancelled) return;
          setData(value);
          setError(null);
          setLastUpdated(new Date().toISOString());
        })
        .catch((cause: unknown) => {
          if (cancelled) return;
          if (cause instanceof Error && cause.name === "AbortError") return;
          setError(messageOf(cause));
        })
        .finally(() => {
          if (!cancelled) {
            setLoading(false);
            setIsRefreshing(false);
          }
        });
    };

    setLoading(true);
    load();
    if (pollMs > 0) timer = window.setInterval(load, pollMs);

    return () => {
      cancelled = true;
      controller.abort();
      if (timer !== null) window.clearInterval(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pollMs, version, hidden, ...deps]);

  const refresh = useCallback(() => setVersion((value) => value + 1), []);
  return { data, error, loading, lastUpdated, refresh, isRefreshing };
}

export function useMalaysiaTransitVehicles(
  area: MalaysiaTransitArea = MALAYSIA_TRANSIT_DEFAULT_AREA,
  pollMs = 30_000
): PollingState<MalaysiaTransitRealtime> {
  return useMalaysiaTransitPolling(
    (signal) => fetchMalaysiaTransitRealtime(area, signal),
    [area],
    pollMs
  );
}

export function useMalaysiaTransitArrivals(
  stopId: string | undefined,
  area: MalaysiaTransitArea = MALAYSIA_TRANSIT_DEFAULT_AREA,
  pollMs = 30_000
): PollingState<MalaysiaTransitArrivals> {
  return useMalaysiaTransitPolling(
    (signal) =>
      stopId
        ? fetchMalaysiaTransitArrivals(stopId, area, signal)
        : Promise.reject(new Error("A stop id is required")),
    [stopId, area],
    stopId ? pollMs : 0
  );
}

export function useMalaysiaTransitStatus(
  area: MalaysiaTransitArea = MALAYSIA_TRANSIT_DEFAULT_AREA,
  pollMs = 60_000
): PollingState<MalaysiaTransitStatus> {
  return useMalaysiaTransitPolling(
    (signal) => fetchMalaysiaTransitStatus(area, signal),
    [area],
    pollMs
  );
}
