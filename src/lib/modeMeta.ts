import type { Mode } from "./types";

export const modeMeta: Record<Mode, { label: string; short: string; colour: string }> = {
  mrt: { label: "MRT", short: "MRT", colour: "#5B4BE1" },
  lrt: { label: "LRT", short: "LRT", colour: "#D94A63" },
  monorail: { label: "Monorail", short: "MRL", colour: "#3978B8" },
  ktm: { label: "KTM Komuter", short: "KTM", colour: "#7D8299" },
  erl: { label: "KLIA Ekspres", short: "ERL", colour: "#8C5A9E" },
  ferry: { label: "Ferry", short: "FERRY", colour: "#0E7490" },
  bus: { label: "Bus", short: "BUS", colour: "#2F6F9F" },
  walk: { label: "Walk", short: "WALK", colour: "#7D8299" },
};

export const modeOrder: Mode[] = [
  "mrt",
  "lrt",
  "monorail",
  "ktm",
  "erl",
  "ferry",
  "bus",
  "walk",
];

export function operatorFor(mode: Mode): string {
  switch (mode) {
    case "mrt":
    case "lrt":
    case "monorail":
      return "Rapid Rail";
    case "ktm":
      return "KTM Komuter";
    case "erl":
      return "Express Rail Link";
    case "ferry":
      return "Ferry";
    case "bus":
      return "Rapid KL";
    default:
      return "Walking";
  }
}
