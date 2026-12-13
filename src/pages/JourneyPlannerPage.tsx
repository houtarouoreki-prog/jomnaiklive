import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import clsx from "clsx";
import {
  ArrowDownUp,
  ArrowRight,
  BedDouble,
  Bookmark,
  BookmarkCheck,
  ChevronDown,
  CircleAlert,
  Clock3,
  Coffee,
  Footprints,
  LocateFixed,
  MapPin,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  TrainFront,
  Trees,
  UtensilsCrossed,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { requestJourneys, toJourney, type PlannerQuery } from "@/lib/api/planner";
import { searchEndpoints, type EndpointSuggestion } from "@/lib/geocode";
import type { GeoPoint, Journey, Mode, Stop } from "@/lib/types";
import { modeMeta } from "@/lib/modeMeta";
import { formatClock, formatKm } from "@/lib/geo";
import { Button } from "@/components/ui/Button";
import { RoutePill } from "@/components/ui/Badges";
import { TransitMap, type MapRouteLine } from "@/components/map/TransitMap";
import { ModeIcon } from "@/components/ui/ModeIcon";

const MODE_CHOICES: Mode[] = ["mrt", "lrt", "monorail", "ktm", "erl", "bus"];

interface JourneyEndpoint extends GeoPoint {
  name: string;
  stopId?: string;
}

function toLocalInput(date: Date) {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function PlaceIcon({ category }: { category?: string }) {
  const value = (category ?? "").toLowerCase();
  const className = "size-3.5";
  if (value.includes("restaurant") || value.includes("fast_food") || value.includes("food"))
    return <UtensilsCrossed className={className} />;
  if (value.includes("cafe") || value.includes("coffee") || value.includes("bakery"))
    return <Coffee className={className} />;
  if (value.includes("mall") || value.includes("retail") || value.includes("shop"))
    return <ShoppingBag className={className} />;
  if (value.includes("hotel") || value.includes("hostel")) return <BedDouble className={className} />;
  if (value.includes("park") || value.includes("garden")) return <Trees className={className} />;
  return <MapPin className={className} />;
}

function PlaceField({
  label,
  icon,
  value,
  placeholder,
  onSelect,
  onClear,
  allowCurrent,
  onUseCurrent,
  invalid,
  near,
}: {
  label: string;
  icon: React.ReactNode;
  value: JourneyEndpoint | null;
  placeholder: string;
  onSelect: (endpoint: JourneyEndpoint) => void;
  onClear: () => void;
  allowCurrent?: boolean;
  onUseCurrent?: () => void;
  invalid?: boolean;
  near?: { lat: number; lng: number };
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<EndpointSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (value) setQuery(value.name);
  }, [value]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, []);

  useEffect(() => {
    const term = query.trim();
    if (!open || term.length < 2 || value?.name === query) {
      setResults([]);
      setSearching(false);
      return;
    }
    const controller = new AbortController();
    setSearching(true);
    const timer = window.setTimeout(() => {
      searchEndpoints(term, controller.signal, near)
        .then((items) => {
          setResults(items);
          setSearching(false);
        })
        .catch((cause: unknown) => {
          if ((cause as Error)?.name === "AbortError") return;
          setResults([]);
          setSearching(false);
        });
    }, 220);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [open, query, value?.name, near?.lat, near?.lng]);

  const choose = (result: EndpointSuggestion) => {
    onSelect({
      name: result.name,
      lat: result.lat,
      lng: result.lng,
      ...(result.type === "stop" ? { stopId: result.stopId } : {}),
    });
    setOpen(false);
  };

  return (
    <div ref={wrapRef} className="relative">
      <label className="mb-1.5 block text-[11.5px] font-bold uppercase tracking-[0.08em] text-muted">
        {label}
      </label>
      <div
        className={clsx(
          "flex items-center gap-2.5 rounded-xl border bg-surface px-3 transition-colors",
          invalid ? "border-red" : open ? "border-green/60 ring-2 ring-green/10" : "border-line-strong"
        )}
      >
        <span className="shrink-0 text-muted">{icon}</span>
        <input
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            if (value) onClear();
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={(e) => {
            if (e.key === "Escape") setOpen(false);
            if (e.key === "Enter" && results[0]) {
              e.preventDefault();
              choose(results[0]);
            }
          }}
          placeholder={placeholder}
          aria-label={label}
          className="h-11 min-w-0 flex-1 bg-transparent text-[13px] font-medium text-ink outline-none placeholder:text-muted/70"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              onClear();
            }}
            aria-label={`Clear ${label.toLowerCase()}`}
            className="rounded p-1 text-muted hover:text-ink"
          >
            <X className="size-3.5" />
          </button>
        )}
        {allowCurrent && (
          <button
            type="button"
            onClick={() => {
              onUseCurrent?.();
              setOpen(false);
            }}
            aria-label="Use my current location"
            title="Use my current location"
            className="rounded p-1 text-green hover:bg-mint dark:hover:bg-brand/10"
          >
            <LocateFixed className="size-4" />
          </button>
        )}
      </div>

      {open && query.trim().length >= 2 && (searching || results.length > 0) && (
        <ul className="absolute inset-x-0 top-full z-30 mt-1 max-h-[320px] overflow-y-auto rounded-xl border border-line bg-surface p-1.5 shadow-[0_18px_50px_rgba(20,43,59,0.18)] scrollbar-thin">
          {searching && results.length === 0 && (
            <li className="px-2 py-2 text-[11.5px] text-muted">
              Searching stations, landmarks and restaurants…
            </li>
          )}
          {groupSuggestions(results).map((group) => (
            <li key={group.label}>
              <p className="px-2 pb-1 pt-1.5 text-[9.5px] font-bold uppercase tracking-[0.09em] text-muted">
                {group.label}
              </p>
              <ul>
                {group.items.map((result) => (
                  <li key={`${result.type}-${result.id}`}>
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(result)}
                      className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left hover:bg-surface-2"
                    >
                      <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-surface-3 text-muted">
                        {result.type === "stop" ? (
                          <ModeIcon mode={(result.mode as Mode) ?? "bus"} className="size-3.5" />
                        ) : (
                          <PlaceIcon category={result.category} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-semibold text-ink">
                          {result.name}
                        </span>
                        <span className="block truncate text-[10.5px] text-muted">
                          {result.subtitle}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </li>
          ))}
          {!searching && results.length === 0 && (
            <li className="px-2 py-2 text-[11.5px] leading-relaxed text-muted">
              No match. Try a station, a landmark like “KLCC”, or a restaurant name.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}

function groupSuggestions(results: EndpointSuggestion[]) {
  const stops = results.filter((result) => result.type === "stop");
  const places = results.filter((result) => result.type === "place");
  const groups: { label: string; items: EndpointSuggestion[] }[] = [];
  if (stops.length) groups.push({ label: "Stations & stops", items: stops });
  if (places.length) groups.push({ label: "Landmarks & places", items: places });
  return groups;
}

function LegRow({ leg, isLast }: { leg: Journey["legs"][number]; isLast: boolean }) {
  return (
    <li className="relative flex gap-3 pb-3.5 last:pb-0">
      {!isLast && (
        <span
          className="absolute left-[13px] top-7 bottom-0 w-[2px] rounded-full"
          style={{ backgroundColor: `${leg.colour}55` }}
        />
      )}
      <span
        className="relative z-[1] mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full border bg-surface"
        style={{ borderColor: `${leg.colour}80`, color: leg.colour }}
      >
        {leg.mode === "walk" ? (
          <Footprints className="size-3.5" />
        ) : (
          <TrainFront className="size-3.5" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              {leg.mode === "walk" ? (
                <span className="text-[12.5px] font-semibold text-ink">Walk</span>
              ) : (
                <RoutePill label={leg.routeLabel} colour={leg.colour} size="sm" />
              )}
              {leg.mode === "walk" && (
                <span className="text-[10.5px] text-muted">{formatKm(leg.distanceKm)}</span>
              )}
            </div>
            <p className="mt-1 truncate text-[11.5px] text-muted">
              {leg.from.name} → {leg.to.name}
            </p>
            {leg.mode !== "walk" && (
              <p className="mt-0.5 text-[10.5px] text-muted">
                {leg.stops.length + 1} stops · towards {leg.to.name}
              </p>
            )}
          </div>
          <div className="shrink-0 text-right">
            <p className="num text-[11.5px] font-semibold text-ink">{formatClock(leg.arrival)}</p>
            <p className="num text-[10px] text-muted">{leg.minutes} min</p>
          </div>
        </div>
      </div>
    </li>
  );
}

function JourneyCard({
  journey,
  index,
  saved,
  onSave,
  onShowMap,
  arriveBy,
}: {
  journey: Journey;
  index: number;
  saved: boolean;
  onSave: () => void;
  onShowMap: () => void;
  arriveBy: boolean;
}) {
  const [open, setOpen] = useState(index === 0);
  const rides = journey.legs.filter((l) => l.mode !== "walk");
  const label = index === 0 ? "Fastest" : index === 1 ? "Alternative" : "Another option";

  return (
    <div
      className={clsx(
        "overflow-hidden rounded-xl border bg-surface transition-colors",
        index === 0 ? "border-green/45 shadow-[0_2px_16px_rgba(22,168,120,0.08)]" : "border-line"
      )}
    >
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={clsx(
                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-bold uppercase tracking-[0.05em]",
                  index === 0
                    ? "bg-live-soft text-live-ink"
                    : "bg-surface-3 text-muted"
                )}
              >
                {index === 0 && <Sparkles className="size-2.5" />}
                {label}
              </span>
              {arriveBy && (
                <span className="text-[10px] font-medium text-muted">Arrive by your time</span>
              )}
            </div>
            <div className="mt-1.5 flex items-baseline gap-2">
              <p className="num text-[24px] font-extrabold leading-none tracking-[-0.03em] text-ink">
                {journey.durationMins}
              </p>
              <span className="text-[12px] font-medium text-muted">min</span>
              <span className="text-[12px] text-muted">
                · arrive{" "}
                <span className="num font-semibold text-ink">{formatClock(journey.arrival)}</span>
              </span>
            </div>
            <p className="mt-1 text-[11px] text-muted">
              Depart {formatClock(journey.departure)} ·{" "}
              {journey.transfers === 0 ? "direct" : `${journey.transfers} transfer${journey.transfers > 1 ? "s" : ""}`}{" "}
              · {formatKm(journey.walkKm)} walk
              {journey.fareEstimate !== undefined && (
                <>
                  {" "}·{" "}
                  <span className="font-semibold text-ink">
                    RM {journey.fareEstimate.toFixed(2)}
                  </span>
                  {!journey.fareReliable && <span className="text-muted"> est.</span>}
                </>
              )}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              onClick={onShowMap}
              className="pressable flex size-9 items-center justify-center rounded-lg border border-line text-muted hover:border-green/40 hover:text-green"
              aria-label="Show this journey on the map"
              title="Show on map"
            >
              <MapPin className="size-4" />
            </button>
            <button
              onClick={onSave}
              className={clsx(
                "pressable flex size-9 items-center justify-center rounded-lg border",
                saved
                  ? "border-green/30 bg-live-soft text-live-ink"
                  : "border-line text-muted hover:border-line-strong hover:text-ink"
              )}
              aria-label={saved ? "Journey saved" : "Save journey"}
              aria-pressed={saved}
            >
              {saved ? <BookmarkCheck className="size-4" /> : <Bookmark className="size-4" />}
            </button>
          </div>
        </div>

        <div className="mt-3 flex items-center gap-1.5 overflow-hidden">
          {journey.legs.map((leg, i) => (
            <span key={`${leg.routeLabel}-${i}`} className="flex items-center gap-1.5">
              {i > 0 && <ArrowRight className="size-3 shrink-0 text-muted/50" />}
              {leg.mode === "walk" ? (
                <span className="inline-flex items-center gap-1 rounded-md border border-line bg-surface-2 px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                  <Footprints className="size-2.5" /> {leg.minutes}m
                </span>
              ) : (
                <RoutePill label={leg.routeLabel} colour={leg.colour} size="sm" />
              )}
            </span>
          ))}
          {rides.length > 0 && (
            <span className="ml-auto shrink-0 text-[10px] text-muted">
              {rides.length} service{rides.length === 1 ? "" : "s"}
            </span>
          )}
        </div>
      </div>

      <div className="border-t border-line">
        <button
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          className="flex w-full items-center justify-between px-4 py-2 text-[11.5px] font-semibold text-muted hover:text-ink"
        >
          {open ? "Hide step-by-step" : "Show step-by-step"}
          <ChevronDown className={clsx("size-3.5 transition-transform", open && "rotate-180")} />
        </button>
        {open && (
          <div className="border-t border-line bg-surface-2/50 px-4 pb-3 pt-3.5">
            <ol>
              {journey.legs.map((leg, i) => (
                <LegRow key={`${leg.routeLabel}-${i}`} leg={leg} isLast={i === journey.legs.length - 1} />
              ))}
            </ol>
            <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-line pt-2.5 text-[10px] text-muted">
              <span className="rounded-full bg-surface-3 px-2 py-0.5 font-bold uppercase tracking-[0.05em]">
                Scheduled
              </span>
              <span>GTFS timetable · no live prediction is available for this service.</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function PlannerSkeleton() {
  return (
    <div className="space-y-3" aria-hidden>
      {[0, 1].map((i) => (
        <div key={i} className="rounded-xl border border-line bg-surface p-4">
          <div className="skeleton h-3 w-20" />
          <div className="skeleton mt-2 h-6 w-40" />
          <div className="skeleton mt-2 h-3 w-56" />
          <div className="skeleton mt-4 h-8 w-full" />
        </div>
      ))}
    </div>
  );
}

export function JourneyPlannerPage() {
  const { location, prefs, addJourneyHistory, journeyHistory, pushToast } = useApp();
  const [params] = useSearchParams();

  const initialDestination = useMemo<JourneyEndpoint | null>(() => {
    const to = params.get("to");
    const name = params.get("name");
    if (!to) return null;
    const [lat, lng] = to.split(",").map(Number);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
    return { lat, lng, name: name || "Destination" };
  }, [params]);

  const initialOrigin = useMemo<JourneyEndpoint | null>(() => {
    const from = params.get("from");
    const name = params.get("fromName");
    if (!from) return null;
    const [lat, lng] = from.split(",").map(Number);
    if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
    return { lat, lng, name: name || "Start" };
  }, [params]);

  const [origin, setOrigin] = useState<JourneyEndpoint | null>(initialOrigin);
  const [destination, setDestination] = useState<JourneyEndpoint | null>(initialDestination);
  const [timeMode, setTimeMode] = useState<"now" | "depart" | "arrive">("now");
  const [timeValue, setTimeValue] = useState(() => {
    const d = new Date(Date.now() + 30 * 60_000);
    d.setSeconds(0, 0);
    return toLocalInput(d);
  });
  const [modes, setModes] = useState<Mode[]>(
    prefs.modes.filter(
      (m): m is Mode =>
        m !== "walk" && m !== "ferry" && MODE_CHOICES.includes(m)
    )
  );
  const [results, setResults] = useState<Journey[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [selectedJourney, setSelectedJourney] = useState<Journey | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    setDestination(initialDestination);
    if (initialDestination) setSearched(false);
  }, [initialDestination]);

  useEffect(() => {
    setOrigin(initialOrigin);
  }, [initialOrigin]);

  const effectiveOrigin: JourneyEndpoint = origin ?? {
    name: location.label,
    lat: location.lat,
    lng: location.lng,
  };

  const runPlan = async () => {
    setError(null);
    if (!destination) {
      setError("Choose where you're going to plan a journey.");
      return;
    }
    const activeModes = [...modes];
    if (!activeModes.length) {
      setError("Turn on at least one transport mode.");
      return;
    }

    const base = new Date();
    let anchor = new Date(base);
    if (timeMode === "depart") {
      const parsed = new Date(timeValue);
      if (Number.isNaN(parsed.getTime())) {
        setError("Pick a valid departure time.");
        return;
      }
      if (parsed.getTime() < base.getTime() - 60_000) {
        setError("That departure time has already passed. Pick a later time or leave now.");
        return;
      }
      anchor = parsed;
    }
    if (timeMode === "arrive") {
      const parsed = new Date(timeValue);
      if (Number.isNaN(parsed.getTime())) {
        setError("Pick a valid arrival time.");
        return;
      }
      anchor = parsed;
    }

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setLoading(true);
    setSearched(false);

    const query: PlannerQuery = {
      origin: { lat: effectiveOrigin.lat, lng: effectiveOrigin.lng, name: effectiveOrigin.name },
      destination: { lat: destination.lat, lng: destination.lng, name: destination.name },
      departure: anchor,
      arriveBy: timeMode === "arrive",
      modes: activeModes,
      maxWalkM: 1500,
    };

    try {
      const response = await requestJourneys(query, controller.signal);
      if (controller.signal.aborted) return;
      setResults(response.journeys.map(toJourney));
      setError(response.journeys.length ? null : response.message ?? "No journey found.");
      setSearched(true);
    } catch (cause) {
      if ((cause as Error)?.name === "AbortError") return;
      setResults([]);
      setSearched(true);
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    if (initialDestination) runPlan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDestination]);

  const swap = () => {
    if (!destination) return;
    setDestination(origin ?? { name: location.label, lat: location.lat, lng: location.lng });
    setOrigin(destination);
    setSearched(false);
    setResults([]);
  };

  const toggleMode = (mode: Mode) => {
    setModes((prev) => (prev.includes(mode) ? prev.filter((m) => m !== mode) : [...prev, mode]));
  };

  const saveJourney = (journey: Journey) => {
    if (savedIds.includes(journey.id)) return;
    addJourneyHistory(journey);
    setSavedIds((prev) => [...prev, journey.id]);
    pushToast("Journey saved to your recent trips");
  };

  const choosePopular = (name: string) => {
    void searchEndpoints(name, undefined, location).then((items) => {
      const best = items.find((item) => item.type === "place") ?? items[0];
      if (!best) {
        pushToast(`Could not find ${name}`);
        return;
      }
      setDestination({
        name: best.name,
        lat: best.lat,
        lng: best.lng,
        ...(best.type === "stop" ? { stopId: best.stopId } : {}),
      });
      setSearched(false);
      setResults([]);
      setTimeMode("now");
    });
  };

  return (
    <div className="mx-auto w-full max-w-[860px]">
      <div className="mb-4 px-0.5">
        <h1 className="text-[23px] font-extrabold tracking-[-0.02em] text-ink">Plan a trip</h1>
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">
          Search a station, landmark, mall or restaurant.
        </p>
      </div>

      <div>
        {/* Form */}
        <div className="surface-card p-4 sm:p-5">
          <div className="relative space-y-3">
            <PlaceField
              label="From"
              icon={<CircleDot />}
              value={origin}
              placeholder={`Current location · ${location.label}`}
              onSelect={setOrigin}
              onClear={() => setOrigin(null)}
              allowCurrent
              onUseCurrent={() => setOrigin(null)}
              near={location}
            />
            <button
              onClick={swap}
              aria-label="Swap origin and destination"
              className="absolute -right-1.5 top-[46px] z-10 flex size-8 items-center justify-center rounded-full border border-line bg-surface text-muted shadow-sm hover:border-green/50 hover:text-green"
            >
              <ArrowDownUp className="size-3.5" />
            </button>
            <PlaceField
              label="To"
              icon={<MapPin className="size-4" />}
              value={destination}
              placeholder="Where are you going?"
              onSelect={setDestination}
              onClear={() => setDestination(null)}
              invalid={Boolean(error && !destination)}
              near={origin ?? location}
            />
          </div>

          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="flex flex-1 rounded-lg bg-surface-2 p-1">
              {(
                [
                  { key: "now", label: "Leave now" },
                  { key: "depart", label: "Depart at" },
                  { key: "arrive", label: "Arrive by" },
                ] as const
              ).map((option) => (
                <button
                  key={option.key}
                  onClick={() => setTimeMode(option.key)}
                  aria-pressed={timeMode === option.key}
                  className={clsx(
                    "flex-1 rounded-md px-2 py-2 text-[12px] font-semibold transition-colors",
                    timeMode === option.key
                      ? "bg-surface text-ink shadow-sm"
                      : "text-muted hover:text-ink"
                  )}
                >
                  {option.label}
                </button>
              ))}
            </div>
            {timeMode !== "now" && (
              <input
                type="datetime-local"
                value={timeValue}
                onChange={(e) => setTimeValue(e.target.value)}
                aria-label={timeMode === "depart" ? "Departure time" : "Arrival time"}
                className="num h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-[12.5px] font-medium text-ink outline-none focus:border-green/60 sm:w-auto"
              />
            )}
          </div>

          <details className="group mt-3 rounded-xl border border-line bg-surface-2/60 px-3 py-2.5">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 [&::-webkit-details-marker]:hidden">
              <span className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-ink">
                <SlidersHorizontal className="size-3.5 text-muted" />
                Travel options
              </span>
              <span className="text-[11px] font-medium text-muted">
                {modes.length} of {MODE_CHOICES.length} modes
              </span>
            </summary>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {MODE_CHOICES.map((mode) => {
                const on = modes.includes(mode);
                return (
                  <button
                    key={mode}
                    onClick={() => toggleMode(mode)}
                    aria-pressed={on}
                    className={clsx(
                      "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-semibold transition-colors",
                      on
                        ? "border-green/40 bg-live-soft text-live-ink"
                        : "border-line text-muted hover:text-ink"
                    )}
                  >
                    <ModeIcon mode={mode} className="size-3.5" />
                    {modeMeta[mode].label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[10.5px] leading-relaxed text-muted">
              Up to 1.5 km walking at each end · GTFS scheduled times
            </p>
          </details>

          {error && (
            <p className="mt-3 flex items-start gap-1.5 rounded-lg bg-red/10 px-2.5 py-2 text-[11.5px] leading-relaxed text-red">
              <CircleAlert className="mt-0.5 size-3.5 shrink-0" />
              {error}
            </p>
          )}

          <Button onClick={runPlan} size="lg" className="mt-4 w-full" disabled={loading}>
            <Search className="size-4" />
            {loading ? "Planning…" : "Find journeys"}
          </Button>
        </div>

        {/* Results */}
        <div className="mt-5">
          <div className="mb-3 flex items-center justify-between px-0.5">
            <h2 className="text-[13px] font-bold tracking-tight text-ink">
              {searched && !loading
                ? `${results.length} journey${results.length === 1 ? "" : "s"}`
                : "Your journeys"}
            </h2>
            {searched && !loading && results.length > 0 && (
              <span className="text-[10.5px] text-muted">Fastest first</span>
            )}
          </div>

          {loading ? (
            <PlannerSkeleton />
          ) : !searched ? (
            <div className="surface-card px-4 py-7 text-center sm:px-5">
              <span className="mx-auto flex size-11 items-center justify-center rounded-full bg-live-soft text-live-ink">
                <TrainFront className="size-[18px]" />
              </span>
              <h2 className="mt-3 text-[15px] font-bold text-ink">Where to?</h2>
              <p className="mx-auto mt-1 max-w-sm text-[12px] leading-relaxed text-muted">
                Type any station, landmark, mall or restaurant. We&apos;ll compare rail, bus and
                walking.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                {[
                  "KLCC",
                  "Pavilion Kuala Lumpur",
                  "Mid Valley Megamall",
                  "KL Sentral",
                  "Sunway Pyramid",
                  "KLIA",
                ].map((name) => (
                  <button
                    key={name}
                    onClick={() => choosePopular(name)}
                    className="pressable inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1.5 text-[11.5px] font-medium text-ink hover:border-green/40 hover:bg-mint/30 dark:hover:bg-brand/10"
                  >
                    <MapPin className="size-3 text-muted" />
                    {name}
                  </button>
                ))}
              </div>
            </div>
          ) : results.length === 0 ? (
            <div className="surface-card px-5 py-10 text-center">
              <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-amber/15 text-amber">
                <CircleAlert className="size-5" />
              </span>
              <h2 className="mt-3 text-[15px] font-bold text-ink">No route found</h2>
              <p className="mx-auto mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-muted">
                No scheduled service connects these places with the selected modes at this time.
                Try enabling more modes, a different time, or a stop closer to your destination.
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => setModes(["mrt", "lrt", "monorail", "ktm", "erl", "bus"])}
                >
                  Enable all modes
                </Button>
                <Button size="sm" onClick={runPlan}>
                  Try again
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {results.map((journey, index) => (
                <JourneyCard
                  key={journey.id}
                  journey={journey}
                  index={index}
                  arriveBy={timeMode === "arrive"}
                  saved={savedIds.includes(journey.id)}
                  onSave={() => saveJourney(journey)}
                  onShowMap={() => setSelectedJourney(journey)}
                />
              ))}
              <p className="px-1 pt-1 text-[10.5px] leading-relaxed text-muted">
                Calculated from published GTFS timetables and schedule-calendar exceptions.
                Walking transfers use the nearest stops within 700 m. No fares are invented, and
                departures are not live predictions.{" "}
                {timeMode === "arrive" && "Arrive-by results pick the latest departure that still makes your time."}
              </p>
            </div>
          )}

          {journeyHistory.length > 0 && (
            <div className="mt-6">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-[13px] font-bold tracking-tight text-ink">Recent journeys</h2>
                <Link to="/saved" className="text-[11px] font-semibold text-green-700 hover:underline dark:text-green">
                  View all
                </Link>
              </div>
              <div className="space-y-1.5">
                {journeyHistory.slice(0, 3).map((journey) => {
                  const first = journey.legs[0];
                  const last = journey.legs[journey.legs.length - 1];
                  return (
                    <Link
                      key={journey.id}
                      to="/saved"
                      className="flex items-center gap-3 rounded-xl border border-line bg-surface px-3 py-2.5 hover:border-line-strong"
                    >
                      <Clock3 className="size-3.5 shrink-0 text-muted" />
                      <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-ink">
                        {first?.from.name} → {last?.to.name}
                      </span>
                      <span className="num shrink-0 text-[11px] text-muted">
                        {journey.durationMins} min
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {selectedJourney && (
        <div
          className="fixed inset-0 z-[900] flex items-end justify-center bg-navy/45 p-0 backdrop-blur-sm sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Journey on the map"
        >
          <div className="flex h-[82dvh] w-full max-w-4xl flex-col overflow-hidden rounded-t-2xl border border-line bg-surface shadow-2xl sm:h-[76vh] sm:rounded-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3">
              <div className="min-w-0">
                <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-muted">
                  Selected journey
                </p>
                <p className="mt-0.5 truncate text-[14px] font-bold text-ink">
                  {formatClock(selectedJourney.departure)} → {formatClock(selectedJourney.arrival)} ·{" "}
                  {selectedJourney.durationMins} min ·{" "}
                  {selectedJourney.transfers === 0
                    ? "direct"
                    : `${selectedJourney.transfers} transfer${selectedJourney.transfers > 1 ? "s" : ""}`}
                </p>
              </div>
              <button
                onClick={() => setSelectedJourney(null)}
                aria-label="Close journey map"
                className="rounded-lg p-1.5 text-muted hover:bg-surface-3 hover:text-ink"
              >
                <X className="size-4" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-2">
              {selectedJourney.legs.map((leg, i) => (
                <span key={`${leg.routeLabel}-${i}`} className="flex items-center gap-1.5">
                  {i > 0 && <ArrowRight className="size-3 text-muted/50" />}
                  {leg.mode === "walk" ? (
                    <span className="inline-flex items-center gap-1 rounded-md border border-dashed border-line px-1.5 py-0.5 text-[10px] font-semibold text-muted">
                      <Footprints className="size-2.5" /> {leg.minutes} min walk
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold text-ink">
                      <span
                        className="size-2 rounded-full"
                        style={{ backgroundColor: leg.colour }}
                      />
                      {leg.routeLabel}
                    </span>
                  )}
                </span>
              ))}
            </div>
            <div className="min-h-0 flex-1">
              <TransitMap
                stops={journeyMapStops(selectedJourney)}
                routes={journeyMapRoutes(selectedJourney)}
                fitPoints={journeyMapPoints(selectedJourney)}
                modes={["mrt", "lrt", "monorail", "ktm", "erl", "bus", "walk"]}
                compactControls
                bottomOffset={16}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function journeyMapPoints(journey: Journey): { lat: number; lng: number }[] {
  return journey.legs.flatMap((leg) =>
    leg.shape?.map(([lat, lng]) => ({ lat, lng })) ?? [
      { lat: leg.from.lat, lng: leg.from.lng },
      { lat: leg.to.lat, lng: leg.to.lng },
    ]
  );
}

function journeyMapRoutes(journey: Journey): MapRouteLine[] {
  return journey.legs.map((leg, index) => ({
    id: `${leg.lineId ?? "walk"}-${index}`,
    label: leg.routeLabel,
    colour: leg.colour,
    mode: leg.mode,
    points:
      leg.shape?.map(([lat, lng]) => ({ lat, lng })) ?? [
        { lat: leg.from.lat, lng: leg.from.lng },
        { lat: leg.to.lat, lng: leg.to.lng },
      ],
  }));
}

function journeyMapStops(journey: Journey): Stop[] {
  const stops = new Map<string, Stop>();
  for (const leg of journey.legs) {
    for (const point of [leg.from, leg.to]) {
      stops.set(point.id, {
        id: point.id,
        name: point.name,
        lat: point.lat,
        lng: point.lng,
        kind: leg.mode === "bus" || leg.mode === "walk" ? "bus" : "rail",
        modes: [leg.mode],
        lines: leg.lineId ? [leg.lineId] : [],
        town: "",
      });
    }
  }
  return [...stops.values()];
}

function CircleDot() {
  return (
    <svg viewBox="0 0 16 16" className="size-4" fill="none" aria-hidden>
      <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.6" />
      <circle cx="8" cy="8" r="2" fill="currentColor" />
    </svg>
  );
}
