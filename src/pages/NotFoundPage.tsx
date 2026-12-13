import { Link } from "react-router-dom";
import { Compass, Map, Search } from "lucide-react";
import { useApp } from "@/context/AppContext";

export function NotFoundPage() {
  const { setSearchOpen } = useApp();
  return (
    <div className="mx-auto flex min-h-[60vh] max-w-lg flex-col items-center justify-center px-4 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-live-soft text-live-ink">
        <Compass className="size-6" />
      </span>
      <p className="mt-4 text-[11px] font-bold uppercase tracking-[0.14em] text-muted">Off the map</p>
      <h1 className="mt-1 text-[26px] font-extrabold tracking-[-0.03em] text-ink">
        This stop doesn&apos;t exist
      </h1>
      <p className="mt-2 max-w-sm text-[13px] leading-relaxed text-muted">
        The page you followed isn&apos;t part of the JomNaikLive demo network. Let&apos;s get you back
        on a route.
      </p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <Link
          to="/"
          className="pressable inline-flex h-10 items-center gap-2 rounded-xl bg-brand px-4 text-[12.5px] font-semibold text-white hover:bg-brand-600"
        >
          <Map className="size-4" /> Open the live map
        </Link>
        <button
          onClick={() => setSearchOpen(true)}
          className="pressable inline-flex h-10 items-center gap-2 rounded-xl border border-line-strong bg-surface px-4 text-[12.5px] font-semibold text-ink hover:border-green/50"
        >
          <Search className="size-4" /> Search the network
        </button>
      </div>
    </div>
  );
}
