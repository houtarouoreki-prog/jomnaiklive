import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import clsx from "clsx";
import { ArrowRight, Clock3, Crosshair, MapPin, Search, X } from "lucide-react";
import { useApp } from "@/context/AppContext";
import { RoutePill } from "@/components/ui/Badges";
import { ModeIcon } from "@/components/ui/ModeIcon";
import { useCatalogSearch, usePlaceSearch } from "@/hooks/useTransport";
import { places } from "@/data/places";
import type { CatalogSearchResult } from "@/lib/api/types";
import type { Place } from "@/lib/types";
import type { PlaceSuggestion } from "@/lib/geocode";

const popularSearches = ["KLCC", "KL Sentral", "Bukit Bintang", "Mid Valley", "Puchong", "Kajang"];

type Result =
  | CatalogSearchResult
  | { type: "place"; place: Place; score: number }
  | { type: "geo"; place: PlaceSuggestion };

const normalise = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Ranks a name against the typed query so exact place names beat loose matches. */
function relevance(name: string, term: string): number {
  const candidate = normalise(name);
  const needle = normalise(term);
  if (!needle) return 0;
  if (candidate === needle) return 300;
  if (candidate.startsWith(needle)) return 200;
  if (candidate.includes(needle)) return 100;
  return 0;
}

function resultKey(result: Result): string {
  if (result.type === "stop") return result.stop.id;
  if (result.type === "route") return result.line.id;
  if (result.type === "malaysia-stop") return `${result.stop.area}-${result.stop.id}`;
  return result.place.id;
}

function resultName(result: Result): string {
  if (result.type === "stop" || result.type === "malaysia-stop") return result.stop.name;
  if (result.type === "route") return result.line.name;
  return result.place.name;
}

function resultSubtitle(result: Result): string {
  if (result.type === "stop")
    return `${result.stop.kind === "rail" ? "Station" : "Bus stop"} · ${result.stop.town}`;
  if (result.type === "route") return `${result.line.operator} · ${result.line.stopCount ?? 0} stops`;
  if (result.type === "malaysia-stop")
    return `${result.stop.providerName} · ${result.stop.mode.toUpperCase()} · ${result.stop.area.replace(/-/g, " ")} · MalaysiaTransit`;
  if (result.type === "geo") return result.place.subtitle;
  return `${result.place.area} · ${result.place.category}`;
}

function resultPoint(result: Result): { lat: number; lng: number; label: string } | null {
  if (result.type === "stop" || result.type === "malaysia-stop")
    return { lat: result.stop.lat, lng: result.stop.lng, label: result.stop.name };
  if (result.type === "route") return null;
  return { lat: result.place.lat, lng: result.place.lng, label: result.place.name };
}

export function SearchDialog() {
  const {
    prefs,
    searchOpen,
    setSearchOpen,
    recentSearches,
    addRecentSearch,
    clearRecentSearches,
    setManualLocation,
    location,
    pushToast,
  } = useApp();
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const { results: catalog, loading, error } = useCatalogSearch(query, 10, {
    malaysiaTransit: true,
    area: prefs.transitArea,
  });
  const { results: geoPlaces, loading: geoLoading } = usePlaceSearch(query, {
    near: location,
    limit: 6,
  });

  const results = useMemo<Result[]>(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    const placeMatches: Result[] = places
      .filter(
        (place) =>
          place.name.toLowerCase().includes(term) || place.area.toLowerCase().includes(term)
      )
      .slice(0, 3)
      .map((place) => ({ type: "place", place, score: 40 }));
    // Official stops win name collisions with geocoder results.
    const seen = new Set([...catalog, ...placeMatches].map((result) => normalise(resultName(result))));
    const geoMatches: Result[] = geoPlaces
      .map((place) => ({ type: "geo" as const, place }))
      .filter((result) => {
        const key = normalise(result.place.name);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    return [...catalog, ...geoMatches, ...placeMatches]
      .map((result) => ({ result, boost: relevance(resultName(result), term) }))
      // Stable sort: strong name matches first, official order otherwise.
      .sort((a, b) => b.boost - a.boost)
      .map((entry) => entry.result)
      .slice(0, 12);
  }, [catalog, geoPlaces, query]);

  useEffect(() => {
    if (searchOpen) {
      setQuery("");
      setActive(0);
      const timer = setTimeout(() => inputRef.current?.focus(), 40);
      return () => clearTimeout(timer);
    }
  }, [searchOpen]);

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!searchOpen) return;
      if (event.key === "Escape") {
        event.preventDefault();
        setSearchOpen(false);
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActive((prev) => Math.min(prev + 1, Math.max(0, results.length - 1)));
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActive((prev) => Math.max(0, prev - 1));
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const result = results[active];
        if (result) choose(result);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchOpen, results, active, setSearchOpen]);

  useEffect(() => {
    const element = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    element?.scrollIntoView({ block: "nearest" });
  }, [active]);

  if (!searchOpen) return null;

  const close = () => setSearchOpen(false);

  function choose(result: Result) {
    if (result.type === "stop") {
      addRecentSearch(result.stop.name);
      navigate(`/stop/${encodeURIComponent(result.stop.id)}`);
    } else if (result.type === "route") {
      addRecentSearch(result.line.name);
      navigate(`/routes/${encodeURIComponent(result.line.id)}`);
    } else if (result.type === "malaysia-stop") {
      addRecentSearch(result.stop.name);
      navigate(
        `/malaysia-stop/${encodeURIComponent(result.stop.area)}/${encodeURIComponent(result.stop.id)}`
      );
    } else {
      addRecentSearch(result.place.name);
      navigate(
        `/planner?to=${result.place.lat},${result.place.lng}&name=${encodeURIComponent(result.place.name)}`
      );
    }
    close();
  }

  function useAsLocation(result: Result) {
    const point = resultPoint(result);
    if (!point) return;
    setManualLocation(point);
    addRecentSearch(point.label);
    pushToast(`Location set to ${point.label}`);
    close();
  }

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-start justify-center bg-navy/45 px-0 pt-0 backdrop-blur-[2px] sm:px-4 sm:pt-[10vh]"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) close();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search JomNaikLive"
        className="animate-fade-up flex h-full w-full flex-col overflow-hidden bg-surface sm:h-auto sm:max-h-[72vh] sm:max-w-[600px] sm:rounded-2xl sm:border sm:border-line sm:shadow-[0_30px_80px_rgba(12,29,40,0.35)]"
      >
        <div className="flex items-center gap-3 border-b border-line px-4 py-3.5 sm:px-5">
          <Search className="size-4.5 shrink-0 text-muted" />
          <input
            ref={inputRef}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search stops, stations, places and routes…"
            aria-label="Search stops, stations, places and routes"
            className="h-7 min-w-0 flex-1 bg-transparent text-[15px] font-medium text-ink outline-none placeholder:text-muted/80"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              aria-label="Clear search"
              className="rounded-md p-1 text-muted hover:bg-surface-3 hover:text-ink"
            >
              <X className="size-4" />
            </button>
          )}
          <button
            onClick={close}
            className="rounded-lg border border-line px-2 py-1 text-[10.5px] font-semibold text-muted hover:text-ink sm:hidden"
          >
            Close
          </button>
          <kbd className="hidden rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-muted sm:block">
            ESC
          </kbd>
        </div>

        <div ref={listRef} className="flex-1 overflow-y-auto scrollbar-thin">
          {!query.trim() ? (
            <div className="px-5 py-4">
              {recentSearches.length > 0 && (
                <div className="mb-5">
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-[10.5px] font-bold uppercase tracking-[0.09em] text-muted">
                      Recent searches
                    </p>
                    <button
                      onClick={clearRecentSearches}
                      className="text-[11px] font-medium text-muted hover:text-ink"
                    >
                      Clear
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {recentSearches.map((term) => (
                      <button
                        key={term}
                        onClick={() => setQuery(term)}
                        className="pressable inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[12px] text-ink hover:border-line-strong"
                      >
                        <Clock3 className="size-3 text-muted" />
                        {term}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <p className="mb-2 text-[10.5px] font-bold uppercase tracking-[0.09em] text-muted">
                Popular right now
              </p>
              <div className="flex flex-wrap gap-1.5">
                {popularSearches.map((term) => (
                  <button
                    key={term}
                    onClick={() => setQuery(term)}
                    className="pressable rounded-lg bg-surface-2 px-2.5 py-1.5 text-[12px] font-medium text-ink hover:bg-surface-3"
                  >
                    {term}
                  </button>
                ))}
              </div>

              <p className="mt-5 flex items-start gap-2 rounded-xl bg-surface-2 px-3 py-2.5 text-[11.5px] leading-relaxed text-muted">
                <Crosshair className="mt-0.5 size-3.5 shrink-0 text-green" />
                Use the crosshair beside any stop to set it as your location.
              </p>
            </div>
          ) : error && results.length === 0 ? (
            <div className="px-6 py-10 text-center">
              <p className="text-[13px] font-semibold text-ink">Search is unavailable</p>
              <p className="mx-auto mt-1 max-w-sm text-[12px] leading-relaxed text-muted">{error}</p>
            </div>
          ) : (loading || geoLoading) && results.length === 0 ? (
            <div className="space-y-2 px-5 py-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="skeleton h-12 w-full rounded-xl" />
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-[14px] font-semibold text-ink">No matches for “{query}”</p>
              <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-muted">
                Try a station name like “Masjid Jamek”, a route number like “300”, or an address or
                place like “Mid Valley” or “Jalan Ampang”.
              </p>
            </div>
          ) : (
            <ul className="py-2">
              {results.map((result, index) => {
                const name = resultName(result);
                return (
                  <li key={`${result.type}-${resultKey(result)}`}>
                    <div
                      data-index={index}
                      role="button"
                      tabIndex={-1}
                      onMouseEnter={() => setActive(index)}
                      onClick={() => choose(result)}
                      className={clsx(
                        "mx-2 flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5",
                        active === index ? "bg-surface-2" : "hover:bg-surface-2"
                      )}
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center">
                        {result.type === "stop" ? (
                          <span className="flex size-9 items-center justify-center rounded-lg bg-surface-3 text-ink">
                            <ModeIcon mode={result.stop.modes[0] ?? "bus"} className="size-4" />
                          </span>
                        ) : result.type === "route" ? (
                          <RoutePill label={result.line.shortName} colour={result.line.colour} size="lg" />
                        ) : result.type === "malaysia-stop" ? (
                          <span className="flex size-9 items-center justify-center rounded-lg bg-live-soft text-live-ink">
                            <ModeIcon mode={result.stop.mode} className="size-4" />
                          </span>
                        ) : (
                          <span className="flex size-9 items-center justify-center rounded-lg bg-live-soft text-live-ink">
                            <MapPin className="size-4" />
                          </span>
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[13.5px] font-semibold text-ink">
                          {name}
                        </span>
                        <span className="block truncate text-[11.5px] text-muted">
                          {resultSubtitle(result)}
                        </span>
                      </span>
                      {result.type !== "route" && (
                        <button
                          onClick={(event) => {
                            event.stopPropagation();
                            useAsLocation(result);
                          }}
                          aria-label={`Use ${name} as my location`}
                          title="Use as my location"
                          className="rounded-md p-1.5 text-muted opacity-60 hover:bg-surface-3 hover:text-green"
                        >
                          <Crosshair className="size-4" />
                        </button>
                      )}
                      <ArrowRight className="size-3.5 shrink-0 text-muted/60" />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="hidden items-center justify-between border-t border-line px-5 py-2.5 text-[10.5px] text-muted sm:flex">
          <span className="inline-flex items-center gap-3">
            <span>
              <kbd className="rounded border border-line bg-surface-2 px-1 py-0.5 font-sans">↑</kbd>{" "}
              <kbd className="rounded border border-line bg-surface-2 px-1 py-0.5 font-sans">↓</kbd> to
              navigate
            </span>
            <span>
              <kbd className="rounded border border-line bg-surface-2 px-1 py-0.5 font-sans">↵</kbd> to
              open
            </span>
          </span>
          <span>Official GTFS · Places by Geoapify</span>
        </div>
      </div>
    </div>
  );
}
