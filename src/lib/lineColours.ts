import type { Mode } from "./types";

/**
 * Rail lines in the official Malaysian feeds ship without usable colours
 * (`route_color` is absent), so every line falls back to the same red and the
 * map becomes a knot. These are stable, recognisable line colours applied to
 * the rail/BRT families we ingest. Buses keep their feed/operator colour.
 */
const LINE_COLOURS: Record<string, string> = {
  // Rapid KL rail
  KJL: "#D50032", // Kelana Jaya line — red
  AGL: "#F58220", // Ampang line — orange
  SPL: "#00A651", // Sri Petaling line — green
  KGL: "#00A651", // MRT Kajang line — green
  PYL: "#FFCC00", // MRT Putrajaya line — yellow
  MRL: "#84C441", // KL Monorail — light green
  BRT: "#006CFF", // BRT Sunway — blue
  // Airports / intercity
  ERL: "#E6007E", // KLIA Ekspres / Transit — magenta
  ETS: "#D50032", // KTM ETS — red
};

export function lineColour(input: {
  id?: string | null;
  shortName?: string | null;
  mode?: Mode | string | null;
  colour?: string | null;
}): string {
  const short = (input.shortName ?? "").trim().toUpperCase();
  if (LINE_COLOURS[short]) return LINE_COLOURS[short];

  // KTM Komuter services are all branded red and their short names differ by
  // line, so fall back on the operator prefix.
  if (input.id?.startsWith("ktmb:")) return "#D50032";

  return input.colour || "#5B4BE1";
}
