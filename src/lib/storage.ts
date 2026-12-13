import type { GeoPoint } from "./types";

const PREFIX = "jnl.";

export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function saveJson<T>(key: string, value: T): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Storage may be unavailable (private mode, quota). The app still works
    // for the current session without persistence.
  }
}

export interface StoredLocation extends GeoPoint {
  label: string;
  source: "gps" | "manual" | "default";
  accuracy?: number;
  fixAt?: string | null;
  savedAt: string;
}
