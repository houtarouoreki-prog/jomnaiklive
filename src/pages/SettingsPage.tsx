import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import clsx from "clsx";
import {
  Bell,
  Bookmark,
  Check,
  Database,
  Download,
  Info,
  Laptop,
  LocateFixed,
  LogIn,
  MapPin,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
  Type,
  UserRound,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import type { MalaysiaTransitArea, Mode } from "@/lib/types";
import { modeMeta } from "@/lib/modeMeta";
import { MALAYSIA_TRANSIT_AREAS, isMalaysiaTransitArea } from "@/lib/api/malaysiaTransit";
import { AREA_CENTRES, areaDisplayName } from "@/lib/transitAreas";
import { Button } from "@/components/ui/Button";
import { PageHeader } from "@/components/layout/PageHeader";
import { ModeIcon } from "@/components/ui/ModeIcon";
import { LocationDialog } from "@/components/location/LocationDialog";
import { AuthDialog } from "@/components/auth/AuthDialog";
import { FeedStatusBadge } from "@/components/ui/FeedStatusBadge";
import { useLiveFeedStatus } from "@/hooks/useRealtime";
import { useOperators } from "@/hooks/useTransport";
import { formatRelative } from "@/lib/geo";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={clsx(
        "relative h-6 w-10 shrink-0 rounded-full border transition-colors",
        checked ? "border-green bg-brand" : "border-line-strong bg-surface-3"
      )}
    >
      <span
        className={clsx(
          "absolute top-[3px] size-[16px] rounded-full bg-white shadow-sm transition-all",
          checked ? "left-[19px]" : "left-[3px]"
        )}
      />
    </button>
  );
}

function SettingRow({
  icon,
  title,
  description,
  children,
}: {
  icon: React.ReactNode;
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-line py-3 last:border-0 last:pb-0 first:pt-0">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-surface-2 text-muted">
        {icon}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[12.5px] font-semibold text-ink">{title}</p>
        {description && <p className="mt-0.5 text-[10.5px] leading-relaxed text-muted">{description}</p>}
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

const modeChoices: Mode[] = ["mrt", "lrt", "monorail", "ktm", "erl", "ferry", "bus"];

export function SettingsPage() {
  const {
    prefs,
    setPrefs,
    resolvedTheme,
    location,
    locationStatus,
    locationError,
    requestLocation,
    setManualLocation,
    savedPlaces,
    journeyHistory,
    recentSearches,
    pushToast,
    user,
    authReady,
    signOut,
    authBusy,
  } = useApp();
  const feedQuery = useLiveFeedStatus();
  const operatorsQuery = useOperators();
  const operators = operatorsQuery.data ?? [];
  const [locationOpen, setLocationOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as unknown as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", handler);
    const onInstalled = () => setInstalled(true);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handler);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const toggleMode = (mode: Mode) => {
    const has = prefs.modes.includes(mode);
    if (has && prefs.modes.filter((m) => m !== "walk").length === 1) {
      pushToast("Keep at least one transport mode enabled", "warning");
      return;
    }
    setPrefs({ modes: has ? prefs.modes.filter((m) => m !== mode) : [...prefs.modes, mode] });
  };

  const install = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === "accepted") {
      setInstalled(true);
      pushToast("JomNaikLive installed");
    }
    setInstallPrompt(null);
  };

  const resetEverything = () => {
    const ok = window.confirm(
      "Reset all local JomNaikLive data? Saved places, searches, journey history and preferences will be removed from this browser."
    );
    if (!ok) return;
    for (const key of [
      "jnl.preferences",
      "jnl.saved-places",
      "jnl.recent-searches",
      "jnl.journey-history",
      "jnl.location",
    ]) {
      localStorage.removeItem(key);
    }
    window.location.reload();
  };

  return (
    <div className="mx-auto w-full max-w-[980px]">
      <PageHeader
        eyebrow="Preferences"
        title="Profile & settings"
        description="Tune how JomNaikLive looks and behaves. Preferences stay on this device; saved places can sync to your account."
      />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="space-y-4">
          <section className="surface-card p-4 sm:p-5">
            <div className="flex items-center gap-3">
              <span className="flex size-12 items-center justify-center rounded-full bg-navy text-[16px] font-bold uppercase text-white">
                {(user?.email ?? "G").slice(0, 1)}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-bold text-ink">
                  {user?.email ?? (authReady ? "Guest commuter" : "Checking account…")}
                </p>
                <p className="text-[11px] text-muted">
                  {user ? "Supabase account · saved places synced" : "Guest · saved places stored on this device"}
                </p>
              </div>
            </div>
            <p className="mt-3 rounded-lg bg-surface-2 px-3 py-2 text-[11px] leading-relaxed text-muted">
              {user
                ? "Saved places are read and written through Supabase with row-level security. The frontend only holds the publishable key."
                : "Signing in is optional and only needed to sync saved stops. Guest saves remain in this browser."}
            </p>
            <div className="mt-2.5 flex gap-2">
              {user ? (
                <Button size="sm" variant="secondary" onClick={() => void signOut()} disabled={authBusy}>
                  <LogIn className="size-3.5" /> Sign out
                </Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => setAuthOpen(true)}>
                  <UserRound className="size-3.5" /> Sign in
                </Button>
              )}
            </div>
          </section>

          <section className="surface-card p-4 sm:p-5">
            <h2 className="mb-3 text-[13px] font-bold tracking-tight text-ink">Location</h2>
            <div className="rounded-xl border border-line bg-surface-2 p-3">
              <div className="flex items-start gap-2.5">
                <MapPin className="mt-0.5 size-4 shrink-0 text-green" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-semibold text-ink">{location.label}</p>
                  <p className="mt-0.5 text-[10.5px] text-muted">
                    {location.source === "gps"
                      ? location.accuracy
                        ? `Device location · within ${Math.round(location.accuracy)} m`
                        : "Device location"
                      : location.source === "manual"
                        ? "Manually selected"
                        : "Default city centre"}
                  </p>
                  {locationError && (
                    <p className="mt-1.5 text-[10.5px] leading-relaxed text-amber">{locationError}</p>
                  )}
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                <Button
                  size="sm"
                  variant="secondary"
                  onClick={requestLocation}
                  disabled={locationStatus === "requesting"}
                >
                  <LocateFixed className="size-3.5" />
                  {locationStatus === "requesting" ? "Locating…" : "Use device location"}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setLocationOpen(true)}>
                  Choose a place
                </Button>
              </div>
            </div>
            <p className="mt-2 text-[10px] leading-relaxed text-muted">
              Approximate positions only. If permission is denied, we keep the last manual place and
              everything still works.
            </p>
          </section>

          <section className="surface-card p-4 sm:p-5">
            <h2 className="mb-3 text-[13px] font-bold tracking-tight text-ink">Appearance</h2>
            <p className="mb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.07em] text-muted">
              Theme
            </p>
            <div className="flex rounded-lg bg-surface-2 p-1">
              {(
                [
                  { key: "light", label: "Light", icon: Sun },
                  { key: "dark", label: "Dark", icon: Moon },
                  { key: "system", label: "System", icon: Laptop },
                ] as const
              ).map((option) => {
                const Icon = option.icon;
                return (
                  <button
                    key={option.key}
                    onClick={() => setPrefs({ theme: option.key })}
                    aria-pressed={prefs.theme === option.key}
                    className={clsx(
                      "flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-[11.5px] font-semibold transition-colors",
                      prefs.theme === option.key ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"
                    )}
                  >
                    <Icon className="size-3.5" /> {option.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2 text-[10px] text-muted">
              Currently showing the {resolvedTheme} theme.
            </p>
            <div className="mt-3 border-t border-line pt-3">
              <SettingRow
                icon={<Type className="size-4" />}
                title="Larger text"
                description="Increase the base text size across the app"
              >
                <Toggle
                  checked={prefs.largeText}
                  onChange={(value) => setPrefs({ largeText: value })}
                  label="Larger text"
                />
              </SettingRow>
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <section className="surface-card p-4 sm:p-5">
            <h2 className="mb-3 text-[13px] font-bold tracking-tight text-ink">Live data</h2>
            <div className="space-y-0">
              <SettingRow
                icon={<RefreshCw className="size-4" />}
                title="Auto refresh"
                description="Update countdowns and vehicles automatically"
              >
                <Toggle
                  checked={prefs.autoRefresh}
                  onChange={(value) => setPrefs({ autoRefresh: value })}
                  label="Auto refresh"
                />
              </SettingRow>
              <SettingRow
                icon={<RefreshCw className="size-4" />}
                title="Refresh interval"
                description="How often countdowns and timestamps update"
              >
                <select
                  value={prefs.refreshSeconds}
                  onChange={(e) => setPrefs({ refreshSeconds: Number(e.target.value) })}
                  disabled={!prefs.autoRefresh}
                  aria-label="Refresh interval"
                  className="h-8 rounded-lg border border-line bg-surface px-2 text-[11.5px] font-medium text-ink outline-none disabled:opacity-50"
                >
                  <option value={15}>15 s</option>
                  <option value={30}>30 s</option>
                  <option value={60}>60 s</option>
                </select>
              </SettingRow>
              <SettingRow
                icon={<Database className="size-4" />}
                title="Live arrivals only"
                description="Hide scheduled-only bus times from arrival lists"
              >
                <Toggle
                  checked={prefs.liveOnly}
                  onChange={(value) => setPrefs({ liveOnly: value })}
                  label="Live arrivals only"
                />
              </SettingRow>
              <SettingRow
                icon={<Bell className="size-4" />}
                title="Service notifications"
                description="Show alert badges and disruption notices"
              >
                <Toggle
                  checked={prefs.notifications}
                  onChange={(value) => setPrefs({ notifications: value })}
                  label="Service notifications"
                />
              </SettingRow>
            </div>
            <div className="mt-3 rounded-lg bg-surface-2 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.06em] text-muted">
                Live feed status
              </p>
              <div className="mt-1.5 space-y-1">
                {operators.map((operator) => {
                  const feed = feedQuery.data.find((item) => item.operator_id === operator.id);
                  return (
                    <div key={operator.id} className="flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate text-[10.5px] text-muted">
                          {operator.shortName}
                        </span>
                        <span className="block truncate text-[9px] text-muted/70">
                          {feed?.last_success
                            ? `Updated ${formatRelative(feed.last_success)}`
                            : operator.hasRealtime
                              ? "Awaiting first snapshot"
                              : "Static timetable only"}
                        </span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5">
                        <span className="num text-[10px] text-muted">{feed?.entity_count ?? 0} veh</span>
                        {feed ? (
                          <FeedStatusBadge freshness={feed.freshness} />
                        ) : (
                          <span className="rounded-full bg-surface-3 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-muted">
                            Scheduled
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })}
                {!operators.length && (
                  <p className="text-[10.5px] text-muted">
                    {feedQuery.loading || operatorsQuery.loading
                      ? "Loading feed status…"
                      : "No operators have been ingested yet."}
                  </p>
                )}
              </div>
            </div>
          </section>

          <section className="surface-card p-4 sm:p-5">
            <h2 className="mb-1 text-[13px] font-bold tracking-tight text-ink">Transport modes</h2>
            <p className="mb-3 text-[10.5px] leading-relaxed text-muted">
              Controls which modes appear on the map, in nearby lists and in journey planning.
            </p>
            <label className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-line bg-surface-2 px-3 py-2.5">
              <span className="min-w-0">
                <span className="block text-[11.5px] font-semibold text-ink">Live transit area</span>
                <span className="mt-0.5 block text-[10px] leading-relaxed text-muted">
                  MalaysiaTransit estimates, provider stops and vehicle positions for this area.
                </span>
              </span>
              <select
                value={prefs.transitArea}
                onChange={(event) => {
                  if (isMalaysiaTransitArea(event.target.value)) {
                    const area = event.target.value;
                    const centre = AREA_CENTRES[area];
                    setManualLocation({ lat: centre.lat, lng: centre.lng, label: centre.label });
                    setPrefs({ transitArea: area as MalaysiaTransitArea });
                  }
                }}
                className="shrink-0 rounded-md border border-line bg-surface px-2 py-1.5 text-[11px] font-semibold capitalize text-ink"
              >
                {MALAYSIA_TRANSIT_AREAS.map((area) => (
                  <option key={area} value={area}>
                    {areaDisplayName(area)}
                  </option>
                ))}
              </select>
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              {modeChoices.map((mode) => {
                const on = prefs.modes.includes(mode);
                return (
                  <button
                    key={mode}
                    onClick={() => toggleMode(mode)}
                    aria-pressed={on}
                    className={clsx(
                      "flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left transition-colors",
                      on
                        ? "border-green/40 bg-mint/50 dark:bg-brand/10"
                        : "border-line bg-surface hover:border-line-strong"
                    )}
                  >
                    <ModeIcon mode={mode} className="size-3.5 shrink-0" />
                    <span className="flex-1 truncate text-[11.5px] font-medium text-ink">
                      {modeMeta[mode].label}
                    </span>
                    <span
                      className={clsx(
                        "flex size-4 items-center justify-center rounded border",
                        on ? "border-green bg-brand text-white" : "border-line-strong text-transparent"
                      )}
                    >
                      <Check className="size-2.5" strokeWidth={3} />
                    </span>
                  </button>
                );
              })}
            </div>
            <Link
              to="/routes"
              className="mt-3 inline-flex items-center gap-1 text-[11px] font-semibold text-green-700 hover:underline dark:text-green"
            >
              See network coverage <Info className="size-3" />
            </Link>
          </section>

          <section className="surface-card p-4 sm:p-5">
            <h2 className="mb-3 text-[13px] font-bold tracking-tight text-ink">Your data</h2>
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3 text-[11.5px]">
                <span className="inline-flex items-center gap-2 text-muted">
                  <Bookmark className="size-3.5" /> Saved places
                </span>
                <span className="num font-semibold text-ink">{savedPlaces.length}</span>
              </div>
              <div className="flex items-center justify-between gap-3 text-[11.5px]">
                <span className="inline-flex items-center gap-2 text-muted">
                  <RefreshCw className="size-3.5" /> Recent journeys
                </span>
                <span className="num font-semibold text-ink">{journeyHistory.length}</span>
              </div>
              <div className="flex items-center justify-between gap-3 text-[11.5px]">
                <span className="inline-flex items-center gap-2 text-muted">
                  <MapPin className="size-3.5" /> Recent searches
                </span>
                <span className="num font-semibold text-ink">{recentSearches.length}</span>
              </div>
            </div>
            <Button variant="secondary" size="sm" className="mt-3 w-full" onClick={resetEverything}>
              <Trash2 className="size-3.5" /> Reset local data
            </Button>
            <p className="mt-2 text-[10px] leading-relaxed text-muted">
              Removes preferences, saved places, searches and journey history from this browser.
            </p>
          </section>
        </div>
      </div>

      <section className="surface-card mt-4 p-4 sm:p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-navy text-white">
            <Smartphone className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[13px] font-bold text-ink">Install JomNaikLive</h2>
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">
              Add the app to your home screen for a full-screen, app-like experience. Saved places
              work offline; live data needs a connection.
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {installed ? (
              <span className="inline-flex items-center gap-1.5 rounded-lg bg-mint px-3 py-1.5 text-[11.5px] font-semibold text-live-ink">
                <Check className="size-3.5" /> Installed
              </span>
            ) : installPrompt ? (
              <Button size="sm" onClick={install}>
                <Download className="size-3.5" /> Install app
              </Button>
            ) : (
              <span className="max-w-[220px] text-[10.5px] leading-relaxed text-muted">
                Use your browser&apos;s “Add to Home Screen” option to install.
              </span>
            )}
          </div>
        </div>
      </section>

      <section className="mt-4 rounded-xl border border-line bg-surface-2 p-4">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-green" />
          <div className="min-w-0 text-[10.5px] leading-relaxed text-muted">
            <p className="text-[11.5px] font-semibold text-ink">Data honesty &amp; privacy</p>
            <p className="mt-1">
              Stops, routes and scheduled departures come from official GTFS static feeds published
              on data.gov.my (CC BY 4.0). Vehicle positions come from official GTFS Realtime feeds
              where operators publish them. Live arrival predictions, trip updates and official
              service alerts are not available upstream and are never invented. Location remains in
              this browser.
            </p>
            <p className="mt-1.5">
              Version 1.0.0 · Official GTFS · Malaysia
            </p>
          </div>
          <UserRound className="ml-auto hidden size-4 shrink-0 text-muted sm:block" />
        </div>
      </section>

      <LocationDialog open={locationOpen} onClose={() => setLocationOpen(false)} />
      <AuthDialog open={authOpen} onClose={() => setAuthOpen(false)} />
    </div>
  );
}
