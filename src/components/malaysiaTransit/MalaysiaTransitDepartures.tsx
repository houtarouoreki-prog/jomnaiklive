import { CalendarClock, Info, TrainFront } from "lucide-react";
import type {
  MalaysiaTransitDepartureRoute,
  MalaysiaTransitKtmDepartures,
} from "@/lib/api/malaysiaTransit";
import { RoutePill } from "@/components/ui/Badges";

function timeLabel(minutesUntil: number | null, fallback: string | null): string {
  if (minutesUntil !== null && minutesUntil >= 0) {
    if (minutesUntil === 0) return "Due";
    if (minutesUntil < 60) return `${minutesUntil} min`;
    const hours = Math.floor(minutesUntil / 60);
    const mins = minutesUntil % 60;
    return mins ? `${hours}h ${mins}m` : `${hours}h`;
  }
  return fallback ?? "—";
}

/**
 * Scheduled departures published by MalaysiaTransit.
 *
 * These are timetable rows, not live estimates. They are rendered separately
 * from the arrival estimates above so the two cannot be confused.
 */
export function MalaysiaTransitDepartures({
  departures,
  ktmDepartures,
}: {
  departures: MalaysiaTransitDepartureRoute[];
  ktmDepartures: MalaysiaTransitKtmDepartures | null;
}) {
  const hasBus = departures.length > 0;
  const hasKtm = ktmDepartures !== null && ktmDepartures.routes.length > 0;

  if (!hasBus && !hasKtm) return null;

  return (
    <div className="mt-4 border-t border-line pt-4">
      <div className="mb-2 flex items-center gap-1.5">
        <CalendarClock className="size-3.5 text-muted" />
        <h2 className="text-[13px] font-bold tracking-tight text-ink">Scheduled departures</h2>
      </div>
      <p className="mb-3 text-[10.5px] leading-relaxed text-muted">
        Timetable rows published by MalaysiaTransit. These are scheduled times, not live positions
        or arrival estimates.
      </p>

      {hasBus && (
        <ul className="space-y-2.5">
          {departures.map((route, routeIndex) => (
            <li key={`${route.routeId ?? "route"}:${routeIndex}`} className="rounded-lg border border-line bg-surface-2 p-2.5">
              <div className="flex items-center gap-2">
                <RoutePill
                  label={route.routeShortName ?? route.routeId ?? "Route"}
                  colour="#2F6F9F"
                  size="sm"
                />
                <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-ink">
                  to {route.destination ?? route.routeLongName ?? "—"}
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {route.nextDepartures.slice(0, 5).map((departure, index) => (
                  <span
                    key={`${departure.time ?? "time"}:${index}`}
                    className="num rounded-md bg-surface px-1.5 py-0.5 text-[10.5px] font-semibold text-ink"
                    title={departure.time ?? undefined}
                  >
                    {timeLabel(departure.minutesUntil, departure.time)}
                    {departure.isTomorrow ? " (tomorrow)" : ""}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      )}

      {hasKtm && (
        <div className={hasBus ? "mt-3 space-y-2.5" : "space-y-2.5"}>
          {ktmDepartures.routes.map((route, routeIndex) => (
            <div
              key={`${route.routeId ?? "ktm"}:${routeIndex}`}
              className="rounded-lg border border-line bg-surface-2 p-2.5"
            >
              <div className="flex items-center gap-1.5">
                <TrainFront className="size-3.5 text-muted" />
                <span className="min-w-0 flex-1 truncate text-[11.5px] font-semibold text-ink">
                  {route.routeName ?? route.routeId ?? "KTM service"}
                </span>
                {ktmDepartures.currentTime && (
                  <span className="num text-[10px] text-muted">
                    now {ktmDepartures.currentTime}
                  </span>
                )}
              </div>
              {route.directions.map((direction, directionIndex) => (
                <div key={`${direction.direction ?? "dir"}:${directionIndex}`} className="mt-2">
                  <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.06em] text-muted">
                    {direction.towards ? `Towards ${direction.towards}` : (direction.direction ?? "Departures")}
                  </p>
                  <ul className="space-y-1">
                    {direction.departures.slice(0, 6).map((departure, index) => (
                      <li
                        key={`${departure.trainNumber ?? departure.time ?? "dep"}:${index}`}
                        className="flex items-center gap-2 text-[11px]"
                      >
                        <span className="num w-10 shrink-0 font-semibold text-ink">
                          {departure.time ?? "—"}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-muted">
                          {departure.destination ?? direction.towards ?? "—"}
                          {departure.trainNumber ? ` · ${departure.trainNumber}` : ""}
                        </span>
                        <span className="num shrink-0 font-medium text-muted">
                          {timeLabel(departure.minutesUntil, departure.timeUntil)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      <p className="mt-2 flex items-start gap-1.5 text-[10px] leading-relaxed text-muted">
        <Info className="mt-0.5 size-3 shrink-0" />
        Provider-published schedule. Always confirm with the operator before travelling.
      </p>
    </div>
  );
}
