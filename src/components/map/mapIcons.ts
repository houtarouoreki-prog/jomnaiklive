/**
 * DOM elements used as MapLibre markers. Styling lives in index.css so the
 * markers follow the app theme automatically.
 */
import type { Mode } from "@/lib/types";

export function vehicleElement(
  label: string,
  colour: string,
  mode: Mode = "bus",
  stale = false,
  selected = false,
  compact = false
) {
  const el = document.createElement("div");
  el.className = "jnl-vehicle";
  el.dataset.mode = mode;
  el.classList.toggle("is-stale", stale);
  el.classList.toggle("is-selected", selected);
  el.classList.toggle("is-compact", compact && !selected);
  el.style.background = stale ? "#7d8299" : colour;
  el.textContent = compact && !selected ? "" : label;
  el.title = stale ? `${label} (stale position)` : label;
  return el;
}

export function userElement(wideAccuracy: boolean) {
  const el = document.createElement("div");
  el.className = "jnl-user";
  el.innerHTML = `
    <span class="jnl-user-halo${wideAccuracy ? " is-wide" : ""}"></span>
    <span class="live-dot jnl-user-dot"></span>`;
  return el;
}

export function labelElement(name: string) {
  const el = document.createElement("div");
  el.className = "jnl-map-label";
  el.textContent = name;
  return el;
}
