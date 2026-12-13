import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type {
  Journey,
  Mode,
  Preferences,
  SavedPlace,
  UserLocation,
} from "@/lib/types";
import { loadJson, saveJson, type StoredLocation } from "@/lib/storage";
import { getSupabaseOrNull } from "@/lib/supabase/client";
import { deleteSavedPlace, fetchSavedPlaces, insertSavedPlace } from "@/lib/api/transport";
import { haversineKm } from "@/lib/geo";
import { AREA_CENTRES, areaForPoint } from "@/lib/transitAreas";

export type LocationStatus = "idle" | "requesting" | "granted" | "denied" | "unavailable";

interface Toast {
  id: number;
  message: string;
  tone: "success" | "warning" | "error";
}

export interface AuthUser {
  id: string;
  email: string | null;
}

interface AppContextValue {
  prefs: Preferences;
  setPrefs: (patch: Partial<Preferences>) => void;
  resolvedTheme: "light" | "dark";
  savedPlaces: SavedPlace[];
  savedPlacesSource: "account" | "device";
  savedPlacesLoading: boolean;
  addSavedPlace: (place: Omit<SavedPlace, "id">) => void;
  removeSavedPlace: (id: string) => void;
  user: AuthUser | null;
  authReady: boolean;
  authBusy: boolean;
  authError: string | null;
  authNotice: string | null;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  clearAuthMessages: () => void;
  recentSearches: string[];
  addRecentSearch: (term: string) => void;
  clearRecentSearches: () => void;
  journeyHistory: Journey[];
  addJourneyHistory: (journey: Journey) => void;
  clearJourneyHistory: () => void;
  location: UserLocation;
  locationStatus: LocationStatus;
  locationError: string | null;
  /** ISO timestamp of the newest accepted GPS fix. */
  locationFixAt: string | null;
  /** True while the device is streaming position updates. */
  locationWatching: boolean;
  requestLocation: () => void;
  stopLocationWatch: () => void;
  setManualLocation: (loc: { lat: number; lng: number; label: string }) => void;
  now: Date;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  toasts: Toast[];
  pushToast: (message: string, tone?: Toast["tone"]) => void;
  dismissToast: (id: number) => void;
}

const DEFAULT_PREFS: Preferences = {
  theme: "light",
  autoRefresh: true,
  refreshSeconds: 30,
  liveOnly: false,
  modes: ["mrt", "lrt", "monorail", "ktm", "erl", "ferry", "bus", "walk"],
  transitArea: "klang-valley",
  notifications: true,
  largeText: false,
};

const DEFAULT_LOCATION: UserLocation = {
  lat: 3.1579,
  lng: 101.7117,
  label: "KLCC, Kuala Lumpur",
  source: "default",
};

const AppContext = createContext<AppContextValue | null>(null);

function systemPrefersDark() {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [prefs, setPrefsState] = useState<Preferences>(() => ({
    ...DEFAULT_PREFS,
    ...loadJson<Partial<Preferences>>("preferences", {}),
  }));
  const [savedPlaces, setSavedPlaces] = useState<SavedPlace[]>(() =>
    loadJson<SavedPlace[]>("saved-places", [])
  );
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [savedPlacesLoading, setSavedPlacesLoading] = useState(false);
  const [recentSearches, setRecentSearches] = useState<string[]>(() =>
    loadJson<string[]>("recent-searches", [])
  );
  const [journeyHistory, setJourneyHistory] = useState<Journey[]>(() =>
    loadJson<Journey[]>("journey-history", []).map((j) => ({
      ...j,
      departure: new Date(j.departure),
      arrival: new Date(j.arrival),
      legs: j.legs.map((l) => ({
        ...l,
        departure: new Date(l.departure),
        arrival: new Date(l.arrival),
      })),
    }))
  );
  const [location, setLocation] = useState<UserLocation>(() => {
    const stored = loadJson<StoredLocation | null>("location", null);
    if (stored) {
      return {
        lat: stored.lat,
        lng: stored.lng,
        label: stored.label,
        source: stored.source,
        accuracy: stored.accuracy,
        fixAt: stored.fixAt,
      };
    }
    return DEFAULT_LOCATION;
  });
  const [locationStatus, setLocationStatus] = useState<LocationStatus>("idle");
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationFixAt, setLocationFixAt] = useState<string | null>(() => {
    const stored = loadJson<StoredLocation | null>("location", null);
    return stored?.fixAt ?? null;
  });
  const [locationWatching, setLocationWatching] = useState(false);
  const [systemDark, setSystemDark] = useState(systemPrefersDark);
  const [now, setNow] = useState(() => new Date());
  const [searchOpen, setSearchOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const watchId = useRef<number | null>(null);
  const lastPersistedFix = useRef(0);
  const transitAreaRef = useRef(prefs.transitArea);

  useEffect(() => {
    transitAreaRef.current = prefs.transitArea;
  }, [prefs.transitArea]);

  const resolvedTheme: "light" | "dark" =
    prefs.theme === "system" ? (systemDark ? "dark" : "light") : prefs.theme;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", resolvedTheme === "dark");
    root.style.colorScheme = resolvedTheme;
    document
      .querySelector('meta[name="theme-color"]')
      ?.setAttribute("content", resolvedTheme === "dark" ? "#0d0f1e" : "#101226");
  }, [resolvedTheme]);

  useEffect(() => {
    document.documentElement.classList.toggle("text-[17px]", prefs.largeText);
    document.documentElement.style.fontSize = prefs.largeText ? "17px" : "";
  }, [prefs.largeText]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  useEffect(() => saveJson("preferences", prefs), [prefs]);
  useEffect(() => {
    if (!user) saveJson("saved-places", savedPlaces);
  }, [savedPlaces, user]);
  useEffect(() => saveJson("recent-searches", recentSearches), [recentSearches]);
  useEffect(() => saveJson("journey-history", journeyHistory.slice(0, 30)), [journeyHistory]);

  useEffect(() => {
    const interval = window.setInterval(
      () => setNow(new Date()),
      prefs.autoRefresh ? Math.max(10, prefs.refreshSeconds) * 1000 : 60_000
    );
    return () => window.clearInterval(interval);
  }, [prefs.autoRefresh, prefs.refreshSeconds]);

  useEffect(() => {
    const client = getSupabaseOrNull();
    if (!client) {
      setAuthReady(true);
      return;
    }
    let active = true;
    client.auth
      .getSession()
      .then(({ data }) => {
        if (!active) return;
        const session = data.session;
        setUser(
          session?.user
            ? { id: session.user.id, email: session.user.email ?? null }
            : null
        );
        setAuthReady(true);
      })
      .catch(() => {
        if (active) setAuthReady(true);
      });

    const { data: subscription } = client.auth.onAuthStateChange((_event, session) => {
      setUser(
        session?.user
          ? { id: session.user.id, email: session.user.email ?? null }
          : null
      );
      setAuthReady(true);
    });
    return () => {
      active = false;
      subscription.subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!user) {
      setSavedPlaces(loadJson<SavedPlace[]>("saved-places", []));
      setSavedPlacesLoading(false);
      return;
    }
    let active = true;
    setSavedPlacesLoading(true);
    fetchSavedPlaces(user.id)
      .then((places) => {
        if (active) setSavedPlaces(places);
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setSavedPlaces([]);
        const id = Date.now() + Math.random();
        setToasts((prev) => [
          ...prev,
          {
            id,
            message: cause instanceof Error ? cause.message : "Could not load saved places",
            tone: "error",
          },
        ]);
        window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3800);
      })
      .finally(() => {
        if (active) setSavedPlacesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const setPrefs = useCallback((patch: Partial<Preferences>) => {
    setPrefsState((prev) => ({ ...prev, ...patch }));
  }, []);

  const sanitizeSaved = (prev: SavedPlace[], place: Omit<SavedPlace, "id">) =>
    prev.filter(
      (p) =>
        !(p.kind === "home" && place.kind === "home") &&
        !(p.kind === "work" && place.kind === "work")
    );

  const addSavedPlace = useCallback(
    (place: Omit<SavedPlace, "id">) => {
      if (!user) {
        setSavedPlaces((prev) => [
          ...sanitizeSaved(prev, place),
          { ...place, id: `${place.kind}-${Date.now().toString(36)}` },
        ]);
        return;
      }
      const tempId = `pending-${Date.now().toString(36)}`;
      setSavedPlaces((prev) => [...sanitizeSaved(prev, place), { ...place, id: tempId }]);
      insertSavedPlace(user.id, place)
        .then((saved) => {
          setSavedPlaces((prev) =>
            prev.map((item) => (item.id === tempId ? saved : item))
          );
        })
        .catch((cause: unknown) => {
          setSavedPlaces((prev) => prev.filter((item) => item.id !== tempId));
          const id = Date.now() + Math.random();
          setToasts((prev) => [
            ...prev,
            {
              id,
              message:
                cause instanceof Error ? cause.message : "Could not save this place to your account",
              tone: "error",
            },
          ]);
          window.setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 3800);
        });
    },
    [user]
  );

  const removeSavedPlace = useCallback(
    (id: string) => {
      if (!user) {
        setSavedPlaces((prev) => prev.filter((p) => p.id !== id));
        return;
      }
      setSavedPlaces((prev) => prev.filter((p) => p.id !== id));
      deleteSavedPlace(id).catch((cause: unknown) => {
        const message = cause instanceof Error ? cause.message : "Could not remove saved place";
        const toastId = Date.now() + Math.random();
        setToasts((prev) => [...prev, { id: toastId, message, tone: "error" }]);
        window.setTimeout(
          () => setToasts((prev) => prev.filter((t) => t.id !== toastId)),
          3800
        );
        fetchSavedPlaces(user.id).then(setSavedPlaces).catch(() => undefined);
      });
    },
    [user]
  );

  const addRecentSearch = useCallback((term: string) => {
    const clean = term.trim();
    if (!clean) return;
    setRecentSearches((prev) => [clean, ...prev.filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, 8));
  }, []);

  const clearRecentSearches = useCallback(() => setRecentSearches([]), []);

  const addJourneyHistory = useCallback((journey: Journey) => {
    setJourneyHistory((prev) => [journey, ...prev].slice(0, 20));
  }, []);

  const clearJourneyHistory = useCallback(() => setJourneyHistory([]), []);

  const persistLocation = useCallback((loc: UserLocation) => {
    setLocation(loc);
    saveJson<StoredLocation>("location", { ...loc, savedAt: new Date().toISOString() });
  }, []);

  const setManualLocation = useCallback(
    (loc: { lat: number; lng: number; label: string }) => {
      persistLocation({ ...loc, source: "manual" });
      // A manually chosen place belongs to a provider area; keep live data,
      // the nearby list and the map on the same city.
      setPrefs({ transitArea: areaForPoint(loc.lat, loc.lng) });
      setLocationStatus("granted");
      setLocationError(null);
    },
    [persistLocation, setPrefs]
  );

  const pushToast = useCallback((message: string, tone: Toast["tone"] = "success") => {
    const id = Date.now() + Math.random();
    setToasts((prev) => [...prev, { id, message, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3800);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const clearAuthMessages = useCallback(() => {
    setAuthError(null);
    setAuthNotice(null);
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const client = getSupabaseOrNull();
    if (!client) {
      setAuthError("Supabase is not configured for this build.");
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    const { error } = await client.auth.signInWithPassword({ email, password });
    setAuthBusy(false);
    if (error) setAuthError(error.message);
  }, []);

  const signUp = useCallback(async (email: string, password: string) => {
    const client = getSupabaseOrNull();
    if (!client) {
      setAuthError("Supabase is not configured for this build.");
      return;
    }
    setAuthBusy(true);
    setAuthError(null);
    setAuthNotice(null);
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: `${window.location.origin}/saved` },
    });
    setAuthBusy(false);
    if (error) {
      setAuthError(error.message);
      return;
    }
    if (!data.session) {
      setAuthNotice("Check your email to confirm your account, then sign in.");
    }
  }, []);

  const signOut = useCallback(async () => {
    const client = getSupabaseOrNull();
    if (!client) return;
    setAuthBusy(true);
    await client.auth.signOut();
    setAuthBusy(false);
    setUser(null);
  }, []);

  /**
   * Accept one device fix. This is the single path every position update goes
   * through, so attempted state, the provider area and the persisted location
   * can never disagree.
   */
  const applyFix = useCallback(
    (pos: GeolocationPosition) => {
      const coords = pos.coords;
      const stamp = new Date(pos.timestamp || Date.now()).toISOString();
      const next: UserLocation = {
        lat: coords.latitude,
        lng: coords.longitude,
        accuracy: coords.accuracy,
        heading: Number.isFinite(coords.heading) ? coords.heading : null,
        speedKmh:
          coords.speed !== null && Number.isFinite(coords.speed)
            ? coords.speed * 3.6
            : null,
        label: "Your current location",
        source: "gps",
        fixAt: stamp,
      };
      setLocation(next);
      setLocationFixAt(stamp);
      setLocationStatus("granted");
      setLocationError(null);

      // Only follow the user into another provider area once they have really
      // left this one; a few hundred metres of GPS drift must not swap the
      // live feed (or the whole nearby list) to another city.
      const centre = AREA_CENTRES[transitAreaRef.current];
      if (centre && haversineKm(next, centre) > 15) {
        const nextArea = areaForPoint(next.lat, next.lng);
        if (nextArea !== transitAreaRef.current) setPrefs({ transitArea: nextArea });
      }

      // Persist at most every 20 seconds so a fast-moving fix cannot hammer
      // localStorage.
      const nowMs = Date.now();
      if (nowMs - lastPersistedFix.current > 20_000) {
        lastPersistedFix.current = nowMs;
        saveJson<StoredLocation>("location", {
          lat: next.lat,
          lng: next.lng,
          label: next.label,
          source: "gps",
          accuracy: next.accuracy,
          fixAt: stamp,
          savedAt: stamp,
        });
      }
    },
    [setPrefs]
  );

  const handleLocationError = useCallback((err: GeolocationPositionError) => {
    if (err.code === err.PERMISSION_DENIED) {
      setLocationStatus("denied");
      setLocationError(
        "Location access is blocked. You can still search for a place or pick one on the map."
      );
      return;
    }
    // Keep a previously granted fix on screen; a timeout is not a denial.
    setLocationStatus((prev) => (prev === "granted" ? "granted" : "unavailable"));
    setLocationError(
      err.code === err.POSITION_UNAVAILABLE
        ? "Your location is unavailable right now. Try again or choose a place manually."
        : "We could not get a fix in time. Try again or choose a place manually."
    );
  }, []);

  const stopLocationWatch = useCallback(() => {
    if (watchId.current !== null && "geolocation" in navigator) {
      navigator.geolocation.clearWatch(watchId.current);
    }
    watchId.current = null;
    setLocationWatching(false);
  }, []);

  const startLocationWatch = useCallback(() => {
    if (!("geolocation" in navigator) || watchId.current !== null) return;
    watchId.current = navigator.geolocation.watchPosition(applyFix, handleLocationError, {
      enableHighAccuracy: true,
      maximumAge: 4_000,
      timeout: 25_000,
    });
    setLocationWatching(true);
  }, [applyFix, handleLocationError]);

  const requestLocation = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setLocationStatus("unavailable");
      setLocationError("This browser cannot share a location. Pick a place manually instead.");
      return;
    }
    setLocationStatus("requesting");
    setLocationError(null);

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        applyFix(pos);
        // One fix is not a live location; keep streaming while the page is open.
        startLocationWatch();
      },
      handleLocationError,
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 0 }
    );
  }, [applyFix, handleLocationError, startLocationWatch]);

  useEffect(() => {
    const stored = loadJson<StoredLocation | null>("location", null);
    if (!stored || stored.source !== "gps") return;
    if (!("permissions" in navigator) || !navigator.permissions?.query) return;

    let active = true;
    let permission: PermissionStatus | null = null;
    const sync = (state: PermissionState) => {
      if (!active) return;
      if (state === "granted") startLocationWatch();
      if (state === "denied") {
        setLocationStatus("denied");
        setLocationError(
          "Location access is blocked. You can still search for a place or pick one on the map."
        );
      }
    };

    navigator.permissions
      .query({ name: "geolocation" as PermissionName })
      .then((result) => {
        if (!active) return;
        permission = result;
        // Never prompt on load: resume silently only when already granted.
        sync(result.state);
        result.onchange = () => sync(result.state);
      })
      .catch(() => undefined);

    return () => {
      active = false;
      if (permission) permission.onchange = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startLocationWatch]);

  useEffect(() => stopLocationWatch, [stopLocationWatch]);

  const value = useMemo<AppContextValue>(
    () => ({
      prefs,
      setPrefs,
      resolvedTheme,
      savedPlaces,
      savedPlacesSource: user ? "account" : "device",
      savedPlacesLoading,
      addSavedPlace,
      removeSavedPlace,
      user,
      authReady,
      authBusy,
      authError,
      authNotice,
      signIn,
      signUp,
      signOut,
      clearAuthMessages,
      recentSearches,
      addRecentSearch,
      clearRecentSearches,
      journeyHistory,
      addJourneyHistory,
      clearJourneyHistory,
      location,
      locationStatus,
      locationError,
      locationFixAt,
      locationWatching,
      requestLocation,
      stopLocationWatch,
      setManualLocation,
      now,
      searchOpen,
      setSearchOpen,
      toasts,
      pushToast,
      dismissToast,
    }),
    [
      prefs, setPrefs, resolvedTheme, savedPlaces, savedPlacesLoading, addSavedPlace,
      removeSavedPlace, user, authReady, authBusy, authError, authNotice, signIn, signUp,
      signOut, clearAuthMessages, recentSearches, addRecentSearch, clearRecentSearches,
      journeyHistory, addJourneyHistory, clearJourneyHistory, location, locationStatus,
      locationError, locationFixAt, locationWatching, requestLocation, stopLocationWatch,
      setManualLocation, now, searchOpen, toasts, pushToast, dismissToast,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

export function useModeEnabled(mode: Mode): boolean {
  const { prefs } = useApp();
  return prefs.modes.includes(mode);
}
