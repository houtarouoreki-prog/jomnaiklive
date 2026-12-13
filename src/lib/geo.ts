import type { GeoPoint } from "./types";

const EARTH_RADIUS_KM = 6371;

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

/** Average walking speed for urban pedestrians, km/h. */
export const WALK_KMH = 4.7;

export function walkMinutes(km: number): number {
  return Math.max(1, Math.round((km / WALK_KMH) * 60));
}

export function formatKm(km: number): string {
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

export function formatMinutes(mins: number): string {
  if (mins < 1) return "< 1 min";
  if (mins < 60) return `${Math.round(mins)} min`;
  const h = Math.floor(mins / 60);
  const m = Math.round(mins % 60);
  return m === 0 ? `${h} hr` : `${h} hr ${m} min`;
}

export function formatClock(date: Date): string {
  return date.toLocaleTimeString("en-MY", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
}

export function formatRelative(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.round(diff / 60_000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} hr ago`;
  return `${Math.round(hours / 24)} d ago`;
}

/**
 * Compact age for live telemetry, with second-level resolution: "just now",
 * "12s ago", "4m ago". Live UI must never round a 20-second-old position up
 * to "1 min ago", so this is deliberately separate from formatRelative.
 */
export function formatAgeShort(iso?: string | null): string {
  if (!iso) return "—";
  const stamp = new Date(iso).getTime();
  if (Number.isNaN(stamp)) return "—";
  const seconds = Math.max(0, Math.round((Date.now() - stamp) / 1000));
  if (seconds < 5) return "just now";
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

export type FreshnessTone = "live" | "recent" | "old" | "unknown";

/**
 * Classify a position timestamp. Thresholds follow how fast transit data
 * actually moves: under 45s is a live fix, up to 3 minutes is usable, beyond
 * that the feed has stopped reporting and should be shown as old.
 */
export function freshnessOf(iso?: string | null): FreshnessTone {
  if (!iso) return "unknown";
  const stamp = new Date(iso).getTime();
  if (Number.isNaN(stamp)) return "unknown";
  const ageMs = Date.now() - stamp;
  if (ageMs <= 45_000) return "live";
  if (ageMs <= 180_000) return "recent";
  return "old";
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

/** Compass point for a bearing, or null when the device reported no heading. */
export function compassLabel(bearing?: number | null): string | null {
  if (bearing === null || bearing === undefined || !Number.isFinite(bearing)) return null;
  const normalised = ((bearing % 360) + 360) % 360;
  return COMPASS[Math.round(normalised / 45) % 8];
}

export function toLocalIsoDate(date: Date): string {
  const offset = date.getTimezoneOffset();
  return new Date(date.getTime() - offset * 60_000).toISOString().slice(0, 16);
}

/** Point at fractional distance along a polyline. */
export function interpolateAlong(
  points: GeoPoint[],
  fraction: number
): GeoPoint & { bearing: number } {
  if (points.length === 0) return { lat: 0, lng: 0, bearing: 0 };
  if (points.length === 1) return { ...points[0], bearing: 0 };
  const segments = points.slice(1).map((p, i) => haversineKm(points[i], p));
  const total = segments.reduce((a, b) => a + b, 0);
  let target = Math.min(Math.max(fraction, 0), 1) * total;
  for (let i = 0; i < segments.length; i++) {
    if (target <= segments[i] || i === segments.length - 1) {
      const t = segments[i] === 0 ? 0 : Math.min(target / segments[i], 1);
      const a = points[i];
      const b = points[i + 1];
      const lat = a.lat + (b.lat - a.lat) * t;
      const lng = a.lng + (b.lng - a.lng) * t;
      const bearing =
        (Math.atan2(b.lng - a.lng, b.lat - a.lat) * 180) / Math.PI;
      return { lat, lng, bearing };
    }
    target -= segments[i];
  }
  return { ...points[points.length - 1], bearing: 0 };
}

export function boundsOf(
  points: GeoPoint[]
): [[number, number], [number, number]] | null {
  if (!points.length) return null;
  let minLat = points[0].lat;
  let maxLat = points[0].lat;
  let minLng = points[0].lng;
  let maxLng = points[0].lng;
  for (const p of points) {
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLng = Math.min(minLng, p.lng);
    maxLng = Math.max(maxLng, p.lng);
  }
  return [
    [minLat, minLng],
    [maxLat, maxLng],
  ];
}

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}
