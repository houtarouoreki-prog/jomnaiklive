import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import {
  ArrowRight,
  Bookmark,
  Briefcase,
  Clock3,
  Footprints,
  Home,
  MapPin,
  Navigation,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { formatClock, formatKm, formatRelative } from "@/lib/geo";
import type { Mode, SavedPlace } from "@/lib/types";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/layout/PageHeader";
import { RoutePill } from "@/components/ui/Badges";
import { ModeIcon } from "@/components/ui/ModeIcon";
import { modeMeta } from "@/lib/modeMeta";
import { places } from "@/data/places";
import { useCatalogSearch } from "@/hooks/useTransport";
import { AuthDialog } from "@/components/auth/AuthDialog";
import { LogIn, ShieldCheck } from "lucide-react";

interface PickedPoint {
  name: string;
  lat: number;
  lng: number;
  stopId?: string;
  mode?: string;
}

function PlacePicker({
  open,
  title,
  onClose,
  onSelect,
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  onSelect: (point: PickedPoint) => void;
}) {
  const [query, setQuery] = useState("");
  const { results: catalog } = useCatalogSearch(query, 8);
  useEffect(() => {
    if (open) setQuery("");
  }, [open]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    if (open) window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const results = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return [];
    return [
      ...catalog.filter((result) => result.type === "stop"),
      ...places
        .filter(
          (place) =>
            place.name.toLowerCase().includes(term) || place.area.toLowerCase().includes(term)
        )
        .slice(0, 3)
        .map((place) => ({ type: "place" as const, place, score: 40 })),
    ];
  }, [catalog, query]);
  const suggestions = useMemo(
    () => places.slice(0, 6).map((place) => ({ name: place.name, lat: place.lat, lng: place.lng })),
    []
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-end justify-center bg-navy/45 backdrop-blur-[2px] sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="animate-sheet max-h-[85vh] w-full overflow-hidden rounded-t-2xl bg-surface shadow-2xl sm:max-w-[440px] sm:rounded-2xl sm:border sm:border-line"
      >
        <div className="flex items-center justify-between border-b border-line px-5 py-4">
          <h2 className="text-[16px] font-bold text-ink">{title}</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="flex size-8 items-center justify-center rounded-lg text-muted hover:bg-surface-3 hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>
        <div className="px-4 pb-4 pt-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted" />
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search stations, stops or places"
              aria-label="Search for a place"
              className="h-10 w-full rounded-xl border border-line bg-surface-2 pl-9 pr-3 text-[13px] font-medium text-ink outline-none placeholder:text-muted/80 focus:border-green/50"
            />
          </div>

          <div className="mt-2 max-h-[48vh] overflow-y-auto scrollbar-thin">
            {query.trim() ? (
              results.length ? (
                <ul className="space-y-0.5">
                  {results.map((result) => {
                    const point =
                      result.type === "stop"
                        ? {
                            name: result.stop.name,
                            lat: result.stop.lat,
                            lng: result.stop.lng,
                            stopId: result.stop.id,
                            mode: result.stop.modes[0],
                          }
                        : { name: result.place.name, lat: result.place.lat, lng: result.place.lng };
                    const sub =
                      result.type === "stop"
                        ? `${result.stop.kind === "rail" ? "Station" : "Bus stop"} · ${result.stop.town}`
                        : `${result.place.area} · ${result.place.category}`;
                    return (
                      <li key={`${result.type}-${point.name}`}>
                        <button
                          onClick={() => onSelect(point)}
                          className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2.5 text-left hover:bg-surface-2"
                        >
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-surface-3 text-muted">
                            {result.type === "stop" ? (
                              <ModeIcon mode={result.stop.modes[0] ?? "bus"} className="size-4" />
                            ) : (
                              <MapPin className="size-4" />
                            )}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[12.5px] font-semibold text-ink">
                              {point.name}
                            </span>
                            <span className="block truncate text-[10.5px] text-muted">{sub}</span>
                          </span>
                          <Plus className="size-3.5 text-muted" />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="px-2 py-6 text-center text-[12px] text-muted">
                  No places found for “{query}”.
                </p>
              )
            ) : (
              <>
                <p className="px-2 pb-1 pt-2 text-[10px] font-bold uppercase tracking-[0.08em] text-muted">
                  Popular places
                </p>
                {suggestions.map((point) => (
                  <button
                    key={point.name}
                    onClick={() => onSelect(point)}
                    className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2.5 text-left hover:bg-surface-2"
                  >
                    <MapPin className="size-4 shrink-0 text-muted" />
                    <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-ink">
                      {point.name}
                    </span>
                    <Plus className="size-3.5 text-muted" />
                  </button>
                ))}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function ShortcutCard({
  kind,
  place,
  onSet,
  onRemove,
}: {
  kind: "home" | "work";
  place?: SavedPlace;
  onSet: () => void;
  onRemove: () => void;
}) {
  const Icon = kind === "home" ? Home : Briefcase;
  return (
    <div
      className={clsx(
        "flex flex-col justify-between rounded-xl border p-4",
        place ? "border-line bg-surface" : "border-dashed border-line-strong bg-surface-2/60"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <span
            className={clsx(
              "flex size-9 items-center justify-center rounded-lg",
              place
                ? "bg-live-soft text-live-ink"
                : "bg-surface-3 text-muted"
            )}
          >
            <Icon className="size-4.5" />
          </span>
          <div>
            <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted">
              {kind === "home" ? "Home" : "Work"}
            </p>
            <p className={clsx("mt-0.5 text-[13px] font-semibold", place ? "text-ink" : "text-muted")}>
              {place ? place.name : `Add your ${kind} place`}
            </p>
          </div>
        </div>
        {place && (
          <button
            onClick={onRemove}
            aria-label={`Remove ${kind}`}
            className="rounded p-1 text-muted hover:text-red"
          >
            <Trash2 className="size-3.5" />
          </button>
        )}
      </div>
      <div className="mt-3 flex gap-2">
        {place ? (
          <>
            <Link
              to={`/planner?to=${place.lat},${place.lng}&name=${encodeURIComponent(place.name)}`}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand px-2.5 text-[11.5px] font-semibold text-white hover:bg-brand-600"
            >
              <Navigation className="size-3" /> Plan trip
            </Link>
            <Button variant="secondary" size="sm" onClick={onSet}>
              Change
            </Button>
          </>
        ) : (
          <Button variant="secondary" size="sm" className="w-full" onClick={onSet}>
            <Plus className="size-3.5" /> Set {kind}
          </Button>
        )}
      </div>
    </div>
  );
}

function JourneyHistoryRow({ journey }: { journey: ReturnType<typeof useApp>["journeyHistory"][number] }) {
  const first = journey.legs[0];
  const last = journey.legs[journey.legs.length - 1];
  const rides = journey.legs.filter((l) => l.mode !== "walk");
  return (
    <div className="flex flex-col gap-2 rounded-xl border border-line bg-surface px-4 py-3 sm:flex-row sm:items-center sm:gap-4">
      <div className="flex min-w-0 flex-1 items-center gap-3">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted">
          <Clock3 className="size-4" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[12.5px] font-semibold text-ink">
            {first?.from.name} <span className="text-muted">→</span> {last?.to.name}
          </p>
          <p className="mt-0.5 text-[10.5px] text-muted">
            {formatRelative(journey.departure.toISOString())} · arrive {formatClock(journey.arrival)}
          </p>
        </div>
      </div>
      <div className="flex flex-1 flex-wrap items-center gap-1.5">
        {rides.map((leg, i) => (
          <span key={i} className="flex items-center gap-1">
            <RoutePill label={leg.routeLabel} colour={leg.colour} size="sm" />
            {i < rides.length - 1 && <ArrowRight className="size-2.5 text-muted/50" />}
          </span>
        ))}
      </div>
      <div className="flex shrink-0 items-center gap-4 text-[11px] text-muted">
        <span className="num font-semibold text-ink">{journey.durationMins} min</span>
        <span className="inline-flex items-center gap-1">
          <Footprints className="size-3" /> {formatKm(journey.walkKm)}
        </span>
      </div>
    </div>
  );
}

export function SavedPage() {
  const {
    savedPlaces,
    addSavedPlace,
    removeSavedPlace,
    journeyHistory,
    clearJourneyHistory,
    recentSearches,
    clearRecentSearches,
    pushToast,
    user,
    authReady,
    savedPlacesSource,
    savedPlacesLoading,
  } = useApp();
  const [picker, setPicker] = useState<"home" | "work" | "favourite" | null>(null);
  const [authOpen, setAuthOpen] = useState(false);

  const home = savedPlaces.find((p) => p.kind === "home");
  const work = savedPlaces.find((p) => p.kind === "work");
  const favourites = savedPlaces.filter((p) => p.kind === "favourite");

  const setPlace = (point: PickedPoint) => {
    if (!picker) return;
    addSavedPlace({
      kind: picker,
      label: picker === "favourite" ? point.name : picker === "home" ? "Home" : "Work",
      name: point.name,
      lat: point.lat,
      lng: point.lng,
      stopId: point.stopId,
      mode: point.mode,
    });
    pushToast(
      picker === "favourite" ? `${point.name} saved` : `${picker === "home" ? "Home" : "Work"} set to ${point.name}`
    );
    setPicker(null);
  };

  return (
    <div className="mx-auto w-full max-w-[1100px]">
      <PageHeader
        eyebrow="Your network"
        title="Saved places"
        description={
          user
            ? "Your saved stops are stored in Supabase and protected by row-level security, so only your account can read or change them."
            : "Saved places stay in this browser until you sign in. An account syncs them across devices through Supabase."
        }
        actions={
          <>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-[11.5px] font-semibold text-muted">
              <ShieldCheck className="size-3.5 text-green" />
              {user ? "Synced to your account" : "Stored on this device"}
            </span>
            <Button size="md" onClick={() => setPicker("favourite")}>
              <Plus className="size-4" /> Add place
            </Button>
          </>
        }
      />

      {authReady && !user && (
        <div className="mb-4 flex flex-col gap-3 rounded-xl border border-line bg-surface px-4 py-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-[12.5px] font-semibold text-ink">Sign in to sync saved stops</p>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              Guest saving works locally. Signing in loads your Supabase saved places and keeps home,
              work and favourites across devices.
            </p>
          </div>
          <Button size="sm" variant="secondary" onClick={() => setAuthOpen(true)}>
            <LogIn className="size-3.5" /> Sign in
          </Button>
        </div>
      )}

      {savedPlacesLoading && (
        <p className="mb-3 text-[11px] font-medium text-muted">Loading saved places from your account…</p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <ShortcutCard
          kind="home"
          place={home}
          onSet={() => setPicker("home")}
          onRemove={() => {
            if (home) removeSavedPlace(home.id);
            pushToast("Home removed");
          }}
        />
        <ShortcutCard
          kind="work"
          place={work}
          onSet={() => setPicker("work")}
          onRemove={() => {
            if (work) removeSavedPlace(work.id);
            pushToast("Work removed");
          }}
        />
      </div>

      <section className="mt-6">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-[13px] font-bold tracking-tight text-ink">Favourite stops</h2>
        </div>

        {favourites.length ? (
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
            {favourites.map((place) => (
              <div
                key={place.id}
                className="group rounded-xl border border-line bg-surface p-3.5 transition-colors hover:border-line-strong"
              >
                <div className="flex items-start justify-between">
                  <span className="flex size-8 items-center justify-center rounded-lg bg-surface-2 text-muted">
                    <ModeIcon mode={(place.mode ?? "bus") as Mode} className="size-4" />
                  </span>
                  <button
                    onClick={() => {
                      removeSavedPlace(place.id);
                      pushToast(`${place.name} removed`);
                    }}
                    aria-label={`Remove ${place.name}`}
                    className="rounded p-1 text-muted/60 opacity-0 transition-opacity hover:text-red group-hover:opacity-100 focus:opacity-100"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
                <p className="mt-2 truncate text-[13px] font-semibold text-ink">{place.name}</p>
                <p className="mt-0.5 text-[10.5px] text-muted">
                  {place.mode ? modeMeta[place.mode as keyof typeof modeMeta]?.label : "Saved stop"}
                </p>
                <div className="mt-2.5 flex gap-1.5">
                  <Link
                    to={`/planner?to=${place.lat},${place.lng}&name=${encodeURIComponent(place.name)}`}
                    className="inline-flex h-7 flex-1 items-center justify-center gap-1 rounded-md border border-line text-[10.5px] font-semibold text-ink hover:border-green/40 hover:text-green-700 dark:hover:text-green"
                  >
                    <Navigation className="size-2.5" /> Go here
                  </Link>
                  <Link
                    to={`/planner?from=${place.lat},${place.lng}&fromName=${encodeURIComponent(place.name)}`}
                    className="inline-flex h-7 items-center justify-center rounded-md px-2 text-[10.5px] font-semibold text-muted hover:bg-surface-2 hover:text-ink"
                  >
                    Plan from
                  </Link>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="surface-card flex flex-col items-center px-6 py-10 text-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-surface-3 text-muted">
              <Bookmark className="size-5" />
            </span>
            <p className="mt-3 text-[14px] font-semibold text-ink">No favourites yet</p>
            <p className="mt-1 max-w-sm text-[12px] leading-relaxed text-muted">
              Save the stations and stops you use most. Tap the bookmark icon on any stop to add it
              here.
            </p>
            <Button size="sm" variant="secondary" className="mt-3" onClick={() => setPicker("favourite")}>
              <Plus className="size-3.5" /> Add a station
            </Button>
          </div>
        )}
      </section>

      <section className="mt-6">
        <div className="mb-2.5 flex items-center justify-between">
          <h2 className="text-[13px] font-bold tracking-tight text-ink">Recent journeys</h2>
          {journeyHistory.length > 0 && (
            <button
              onClick={() => {
                clearJourneyHistory();
                pushToast("Journey history cleared");
              }}
              className="inline-flex items-center gap-1 text-[11px] font-medium text-muted hover:text-red"
            >
              <Trash2 className="size-3" /> Clear history
            </button>
          )}
        </div>

        {journeyHistory.length ? (
          <div className="space-y-2">
            {journeyHistory.slice(0, 6).map((journey) => (
              <JourneyHistoryRow key={journey.id} journey={journey} />
            ))}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-line bg-surface-2/50 px-5 py-8 text-center">
            <p className="text-[13px] font-semibold text-ink">No journeys yet</p>
            <p className="mt-1 text-[11.5px] text-muted">
              Plan a trip and save it to see it here.
            </p>
            <Link
              to="/planner"
              className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand px-3 text-[11.5px] font-semibold text-white hover:bg-brand-600"
            >
              Plan a journey <ArrowRight className="size-3" />
            </Link>
          </div>
        )}
      </section>

      {recentSearches.length > 0 && (
        <section className="mt-6">
          <div className="mb-2 flex items-center justify-between">
            <h2 className="text-[13px] font-bold tracking-tight text-ink">Recent searches</h2>
            <button
              onClick={clearRecentSearches}
              className="text-[11px] font-medium text-muted hover:text-ink"
            >
              Clear
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {recentSearches.map((term) => (
              <span
                key={term}
                className="rounded-lg border border-line bg-surface px-2.5 py-1.5 text-[11.5px] text-muted"
              >
                {term}
              </span>
            ))}
          </div>
        </section>
      )}

      <div className="mt-8 rounded-xl border border-line bg-surface-2 px-4 py-3 text-[10.5px] leading-relaxed text-muted">
        {user
          ? `Signed in as ${user.email ?? "your account"}. Saved places are stored in Supabase and only your account can access them.`
          : "Saved places are stored in this browser until you sign in. Clearing site data or switching devices removes guest saves."}
        {savedPlacesSource === "account" && " Row-level security is enforced by Supabase for every read and write."}
      </div>

      <PlacePicker
        open={picker !== null}
        title={
          picker === "home"
            ? "Set your home"
            : picker === "work"
              ? "Set your workplace"
              : "Save a favourite stop"
        }
        onClose={() => setPicker(null)}
        onSelect={setPlace}
      />
      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
