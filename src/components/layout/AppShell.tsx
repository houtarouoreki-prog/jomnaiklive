import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import clsx from "clsx";
import {
  Bell,
  Bookmark,
  ChevronRight,
  Map,
  MapPin,
  MapPinned,
  Moon,
  Route as RouteIcon,
  Search,
  Settings,
  Sun,
  User,
} from "lucide-react";
import { useApp } from "@/context/AppContext";
import { Wordmark, LogoMark } from "@/components/ui/Logo";
import { SearchDialog } from "@/components/search/SearchDialog";
import { LocationDialog } from "@/components/location/LocationDialog";
import { ToastStack } from "@/components/ui/ToastStack";
import { TransitAreaSelect } from "@/components/layout/TransitAreaSelect";
import { useAlerts } from "@/hooks/useTransport";
import { useLiveFeedStatus } from "@/hooks/useRealtime";
import { useMalaysiaTransitVehicles } from "@/hooks/useMalaysiaTransit";
import {
  MALAYSIA_TRANSIT_DEFAULT_AREA,
  isMalaysiaTransitArea,
} from "@/lib/api/malaysiaTransit";

const primaryNav = [
  { to: "/", label: "Live map", icon: Map, end: true },
  { to: "/nearby", label: "Nearby", icon: MapPin },
  { to: "/planner", label: "Journey planner", icon: RouteIcon },
  { to: "/routes", label: "Routes", icon: MapPinned },
];

const secondaryNav = [
  { to: "/saved", label: "Saved places", icon: Bookmark },
  { to: "/alerts", label: "Service alerts", icon: Bell },
  { to: "/settings", label: "Settings", icon: Settings },
];

const mobileNav = [
  { to: "/", label: "Map", icon: Map, end: true },
  { to: "/nearby", label: "Nearby", icon: MapPin },
  { to: "/planner", label: "Planner", icon: RouteIcon },
  { to: "/saved", label: "Saved", icon: Bookmark },
  { to: "/settings", label: "Settings", icon: User },
];

function NavItem({
  to,
  label,
  icon: Icon,
  end,
  badge,
  onClick,
}: {
  to: string;
  label: string;
  icon: typeof Map;
  end?: boolean;
  badge?: number;
  onClick?: () => void;
}) {
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onClick}
      className={({ isActive }) =>
        clsx(
          "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-semibold transition-colors",
          isActive
            ? "bg-white/[0.1] text-white"
            : "text-white/55 hover:bg-white/[0.055] hover:text-white/90"
        )
      }
    >
      {({ isActive }) => (
        <>
          <span
            className={clsx(
              "absolute -left-3 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-r-full bg-brand transition-opacity",
              isActive ? "opacity-100" : "opacity-0"
            )}
          />
          <Icon
            className={clsx(
              "size-[18px]",
              isActive ? "text-brand-bright" : "text-white/45 group-hover:text-white/80"
            )}
            strokeWidth={2}
          />
          <span className="flex-1">{label}</span>
          {badge ? (
            <span className="rounded-full bg-amber/20 px-1.5 py-0.5 text-[10px] font-bold text-amber">
              {badge}
            </span>
          ) : null}
          {isActive && <ChevronRight className="size-3.5 text-white/30" />}
        </>
      )}
    </NavLink>
  );
}

export function AppShell() {
  const { prefs, setSearchOpen, resolvedTheme, setPrefs, location, user } = useApp();
  const { pathname } = useLocation();
  const [locationOpen, setLocationOpen] = useState(false);
  const isMap = pathname === "/";
  const alertsQuery = useAlerts();
  const feedQuery = useLiveFeedStatus();
  const alertCount = (alertsQuery.data ?? []).filter((alert) => alert.active).length;
  const feeds = feedQuery.data;
  const issueCount = feeds.filter(
    (feed) => feed.freshness === "stale" || feed.freshness === "unavailable"
  ).length;
  const liveCount = feeds.filter((feed) => feed.freshness === "live").length;
  const accountLabel = user?.email ?? "Guest commuter";
  const transitArea = isMalaysiaTransitArea(prefs.transitArea)
    ? prefs.transitArea
    : MALAYSIA_TRANSIT_DEFAULT_AREA;
  const malaysiaTransitQuery = useMalaysiaTransitVehicles(transitArea, 120_000);
  const areaVehicles = (malaysiaTransitQuery.data?.vehicles ?? []).filter(
    (vehicle) => !vehicle.stale
  ).length;
  const areaLabel = transitArea.replace(/-/g, " ");

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setSearchOpen]);

  useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="min-h-dvh bg-surface-2">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      {/* ——— Desktop sidebar ——— */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[240px] flex-col bg-navy lg:flex">
        <div className="flex h-16 shrink-0 items-center px-5">
          <Link to="/" aria-label="JomNaikLive home" className="rounded-lg">
            <Wordmark />
          </Link>
        </div>

        <div className="mx-4 mb-4 rounded-2xl border border-white/10 bg-white/[0.045] p-3.5">
          <div className="flex items-center gap-2">
            <span className="relative flex size-2 items-center justify-center">
              <span
                className={clsx(
                  "size-1.5 rounded-full",
                  liveCount > 0 ? "live-dot bg-live" : "bg-amber"
                )}
              />
            </span>
            <span className="text-[12px] font-semibold text-white/90">Live network</span>
            <span className="ml-auto truncate text-[10px] font-medium capitalize text-white/40">
              {areaLabel}
            </span>
          </div>
          <div className="mt-2.5 grid grid-cols-2 gap-2">
            <div>
              <p className="num text-[17px] font-bold leading-none text-white">{liveCount}</p>
              <p className="mt-1 text-[10px] text-white/40">official feeds live</p>
            </div>
            <div>
              <p className="num text-[17px] font-bold leading-none text-white">{areaVehicles}</p>
              <p className="mt-1 text-[10px] text-white/40">provider vehicles</p>
            </div>
          </div>
          <p className="mt-2.5 text-[10px] leading-relaxed text-white/40">
            {feeds.length === 0
              ? "Checking feeds…"
              : issueCount
                ? `${issueCount} feed${issueCount === 1 ? "" : "s"} stale or unavailable`
                : "All official feeds healthy"}
            {alertCount ? ` · ${alertCount} alerts` : ""}
          </p>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 pb-4 no-scrollbar" aria-label="Main">
          <p className="px-3 pb-1.5 pt-1 text-[9.5px] font-bold uppercase tracking-[0.13em] text-white/30">
            Navigate
          </p>
          {primaryNav.map((item) => (
            <NavItem key={item.to} {...item} />
          ))}
          <p className="px-3 pb-1.5 pt-5 text-[9.5px] font-bold uppercase tracking-[0.13em] text-white/30">
            Your network
          </p>
          {secondaryNav.map((item) => (
            <NavItem
              key={item.to}
              {...item}
              badge={item.to === "/alerts" ? alertCount : undefined}
            />
          ))}
        </nav>

        <div className="shrink-0 space-y-2 border-t border-white/10 p-3">
          <Link
            to="/settings"
            className="flex items-center gap-2.5 rounded-xl px-2 py-2 transition-colors hover:bg-white/[0.05]"
          >
            <span className="flex size-8 items-center justify-center rounded-full bg-brand/20 text-[12px] font-bold uppercase text-brand-bright">
              {accountLabel.slice(0, 1)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[12px] font-semibold text-white/90">
                {accountLabel}
              </span>
              <span className="block truncate text-[10px] text-white/35">
                {user ? "Account synced" : "Guest · local saves"}
              </span>
            </span>
            <Settings className="size-3.5 text-white/30" />
          </Link>
          <p className="px-2 pb-1 text-[9.5px] leading-relaxed text-white/25">
            Official GTFS · data.gov.my · MalaysiaTransit
          </p>
        </div>
      </aside>

      <div className="lg:pl-[240px]">
        {/* ——— Utility header (no duplicate page title) ——— */}
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-line bg-surface/85 px-4 backdrop-blur-xl sm:px-6">
          <Link to="/" aria-label="JomNaikLive home" className="rounded-lg py-1 lg:hidden">
            <span className="flex items-center gap-2">
              <LogoMark className="size-7" />
              <span className="text-[15px] font-extrabold tracking-[-0.03em] text-ink">
                JomNaik<span className="text-green">Live</span>
              </span>
            </span>
          </Link>

          <button
            onClick={() => setSearchOpen(true)}
            className="pressable hidden h-9 w-[280px] items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 text-left text-[12.5px] text-muted hover:border-line-strong md:flex xl:w-[320px]"
            aria-label="Search stops, routes and places"
          >
            <Search className="size-3.5" />
            <span className="flex-1">Search stops, routes and places</span>
            <kbd className="rounded border border-line bg-surface px-1 py-0.5 text-[9.5px] font-semibold">
              ⌘K
            </kbd>
          </button>

          <div className="flex-1" />

          <button
            onClick={() => setSearchOpen(true)}
            aria-label="Search"
            className="flex size-9 items-center justify-center rounded-lg text-ink hover:bg-surface-3 md:hidden"
          >
            <Search className="size-[18px]" />
          </button>

          <TransitAreaSelect />

          <button
            onClick={() => setLocationOpen(true)}
            className="pressable hidden h-9 max-w-[190px] items-center gap-1.5 rounded-xl border border-line bg-surface px-2.5 text-[11.5px] font-medium text-ink hover:border-line-strong sm:flex"
            aria-label="Change location"
          >
            <MapPin className="size-3.5 shrink-0 text-green" />
            <span className="truncate">{location.label}</span>
          </button>

          <Link
            to="/alerts"
            aria-label={`Service alerts${alertCount ? `, ${alertCount} active` : ""}`}
            className="relative flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-3 hover:text-ink"
          >
            <Bell className="size-[17px]" />
            {alertCount > 0 && (
              <span className="absolute right-1.5 top-1.5 flex size-3.5 items-center justify-center rounded-full bg-amber text-[8px] font-bold text-white">
                {alertCount}
              </span>
            )}
          </Link>

          <button
            onClick={() => setPrefs({ theme: resolvedTheme === "dark" ? "light" : "dark" })}
            aria-label={`Switch to ${resolvedTheme === "dark" ? "light" : "dark"} theme`}
            className="flex size-9 items-center justify-center rounded-lg text-muted hover:bg-surface-3 hover:text-ink"
          >
            {resolvedTheme === "dark" ? <Sun className="size-[17px]" /> : <Moon className="size-[17px]" />}
          </button>

          <Link
            to="/settings"
            aria-label="Profile and settings"
            className="hidden size-8 items-center justify-center rounded-full bg-navy text-[11px] font-bold uppercase text-white hover:bg-navy-700 sm:flex"
          >
            {accountLabel.slice(0, 1)}
          </Link>
        </header>

        <main
          id="main-content"
          tabIndex={-1}
          className={clsx(isMap ? "" : "px-4 pb-28 pt-6 sm:px-6 lg:px-8 lg:pb-10")}
        >
          <div className={clsx(isMap ? "" : "mx-auto w-full max-w-[1200px] animate-page")}>
            <Outlet />
          </div>
        </main>
      </div>

      {/* ——— Mobile bottom navigation ——— */}
      <nav
        aria-label="Primary"
        className="fixed inset-x-0 bottom-0 z-40 flex h-[64px] items-stretch border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
      >
        {mobileNav.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              clsx(
                "relative flex flex-1 flex-col items-center justify-center gap-0.5 text-[10.5px] font-semibold transition-colors",
                isActive ? "text-green-700 dark:text-green" : "text-muted"
              )
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={clsx(
                    "flex h-8 w-12 items-center justify-center rounded-full transition-colors",
                    isActive ? "bg-mint dark:bg-brand/15" : "bg-transparent"
                  )}
                >
                  <Icon className="size-[19px]" strokeWidth={isActive ? 2.4 : 2} />
                </span>
                {label}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <SearchDialog />
      <LocationDialog open={locationOpen} onClose={() => setLocationOpen(false)} />
      <ToastStack />
    </div>
  );
}
