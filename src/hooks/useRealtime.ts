import { useCallback, useEffect, useRef, useState } from "react";
import { getSupabaseOrNull } from "@/lib/supabase/client";
import { listFeedStatus, listVehicles } from "@/lib/api/transport";
import type { FeedStatus, VehiclePosition } from "@/lib/api/types";

type ChannelStatus = "connecting" | "connected" | "disconnected";

interface RealtimeResult<T> {
  data: T;
  loading: boolean;
  error: string | null;
  refresh: () => void;
  lastUpdated: string | null;
  channelStatus: ChannelStatus;
  /** True while a request is in flight (used for the refresh affordance). */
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

function useRealtimeTable<T>(options: {
  table: "live_vehicles" | "feed_status";
  load: () => Promise<T>;
  empty: T;
  /** 0 disables polling; the data then only refreshes manually or on focus. */
  pollMs: number;
}): RealtimeResult<T> {
  const { table, load, empty, pollMs } = options;
  const [data, setData] = useState<T>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const [channelStatus, setChannelStatus] = useState<ChannelStatus>("connecting");
  const [isRefreshing, setIsRefreshing] = useState(false);
  const hidden = useDocumentHidden();
  const [instanceId] = useState(() => Math.random().toString(36).slice(2, 10));
  const loadRef = useRef(load);
  loadRef.current = load;
  const inFlight = useRef(false);
  const pending = useRef(false);
  const timer = useRef<number | null>(null);

  const refresh = useCallback(() => {
    if (inFlight.current) {
      pending.current = true;
      return;
    }
    inFlight.current = true;
    setIsRefreshing(true);
    loadRef
      .current()
      .then((result) => {
        setData(result);
        setError(null);
        setLastUpdated(new Date().toISOString());
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : String(cause));
      })
      .finally(() => {
        inFlight.current = false;
        setIsRefreshing(false);
        setLoading(false);
        if (pending.current) {
          pending.current = false;
          refresh();
        }
      });
  }, []);

  const scheduleRefresh = useCallback(
    (delay = 900) => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        timer.current = null;
        refresh();
      }, delay);
    },
    [refresh]
  );

  useEffect(() => {
    if (hidden) return;
    refresh();
    if (pollMs <= 0) return;
    const poll = window.setInterval(refresh, pollMs);
    return () => window.clearInterval(poll);
  }, [refresh, pollMs, hidden]);

  useEffect(() => {
    const client = getSupabaseOrNull();
    if (!client) {
      setChannelStatus("disconnected");
      return;
    }
    setChannelStatus("connecting");
    const channel = client
      .channel(`jnl-${table}-${instanceId}`)
      .on("postgres_changes", { event: "*", schema: "public", table }, () => {
        scheduleRefresh();
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") setChannelStatus("connected");
        else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setChannelStatus("disconnected");
          scheduleRefresh(0);
        }
      });

    return () => {
      if (timer.current !== null) {
        window.clearTimeout(timer.current);
        timer.current = null;
      }
      void client.removeChannel(channel);
    };
  }, [scheduleRefresh, table, instanceId]);

  return { data, loading, error, refresh, lastUpdated, channelStatus, isRefreshing };
}

export function useLiveVehicles(pollMs = 60_000): RealtimeResult<VehiclePosition[]> {
  return useRealtimeTable<VehiclePosition[]>({
    table: "live_vehicles",
    load: listVehicles,
    empty: [],
    pollMs,
  });
}

export function useLiveFeedStatus(pollMs = 60_000): RealtimeResult<FeedStatus[]> {
  return useRealtimeTable<FeedStatus[]>({
    table: "feed_status",
    load: listFeedStatus,
    empty: [],
    pollMs,
  });
}
