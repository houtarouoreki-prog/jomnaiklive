import { searchStops } from "@/lib/api/transport";

export type PlaceCategory =
  | "restaurant"
  | "cafe"
  | "fast food"
  | "mall"
  | "hotel"
  | "hospital"
  | "station"
  | "park"
  | "attraction"
  | "address"
  | "place";

export type EndpointSuggestion =
  | {
      type: "stop";
      id: string;
      name: string;
      subtitle: string;
      lat: number;
      lng: number;
      stopId: string;
      mode?: string;
    }
  | {
      type: "place";
      id: string;
      name: string;
      subtitle: string;
      lat: number;
      lng: number;
      category?: string;
    };

interface GeoapifyResult {
  place_id?: string;
  name?: string;
  address_line1?: string;
  address_line2?: string;
  formatted?: string;
  lon: number;
  lat: number;
  category?: string;
  result_type?: string;
}

interface MapTilerFeature {
  id: string;
  text: string;
  place_name: string;
  center: [number, number];
  place_type?: string[];
  properties?: { categories?: string[] };
  context?: { id: string; text: string }[];
}

const CATEGORY_LABELS: Record<string, string> = {
  restaurant: "Restaurant",
  cafe: "Café",
  "coffee shop": "Café",
  fast_food: "Fast food",
  bar: "Bar",
  pub: "Pub",
  food_court: "Food court",
  bakery: "Bakery",
  mall: "Shopping mall",
  supermarket: "Supermarket",
  convenience: "Convenience store",
  hotel: "Hotel",
  hostel: "Hostel",
  hospital: "Hospital",
  clinic: "Clinic",
  pharmacy: "Pharmacy",
  school: "School",
  university: "University",
  college: "College",
  bank: "Bank",
  atm: "ATM",
  fuel: "Petrol station",
  parking: "Parking",
  "railway station": "Train station",
  "train station": "Train station",
  "bus station": "Bus station",
  station: "Station",
  park: "Park",
  garden: "Garden",
  attraction: "Attraction",
  museum: "Museum",
  cinema: "Cinema",
  theatre: "Theatre",
  stadium: "Stadium",
  sports_centre: "Sports centre",
  place_of_worship: "Place of worship",
  mosque: "Mosque",
  temple: "Temple",
  church: "Church",
  retail: "Shop",
  building: "Building",
  neighbourhood: "Neighbourhood",
  suburb: "Area",
  locality: "Area",
  municipality: "City",
  town: "Town",
  village: "Village",
  address: "Address",
  street: "Street",
  shopping_mall: "Shopping mall",
  shopping_center: "Shopping centre",
  bus_stop: "Bus stop",
  bus_station: "Bus station",
  railway: "Train station",
  subway: "MRT station",
  catering: "Food & drink",
  commercial: "Shop",
  tourism: "Attraction",
  leisure: "Leisure",
  healthcare: "Healthcare",
  education: "School",
  accommodation: "Accommodation",
};

/** Geoapify categories are dotted paths (`commercial.shopping_mall`). */
function prettifyCategory(value: string): string {
  const key = value.toLowerCase();
  const label = CATEGORY_LABELS[key] ?? CATEGORY_LABELS[key.split(".").pop() ?? ""];
  if (label) return label;
  return (key.split(".").pop() ?? key)
    .replace(/_/g, " ")
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function featureCategory(feature: MapTilerFeature): string {
  const categories = feature.properties?.categories ?? [];
  const first = categories[0] ?? feature.place_type?.[0] ?? "place";
  return prettifyCategory(first);
}

/** Strips the place name and country from a MapTiler display name for a tidy subtitle. */
function featureSubtitle(feature: MapTilerFeature): string {
  const label = featureCategory(feature);
  let address = feature.place_name
    .replace(new RegExp(`^${feature.text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")},\\s*`), "")
    .replace(/,\s*Malaysia$/, "")
    .trim();
  if (!address || address === "Malaysia") {
    // POIs often carry only "Name, Malaysia"; rebuild a useful street/city line from context.
    const context = feature.context ?? [];
    const street = context.find((item) => item.id.startsWith("street."))?.text;
    const city = [...context]
      .reverse()
      .find((item) =>
        /^(city|municipality|town|village|suburb|neighbourhood|quarter|place|locality)\./.test(
          item.id
        )
      )?.text;
    address = [street, city].filter(Boolean).join(", ") || "Malaysia";
  }
  return `${label} · ${address}`;
}

const normaliseName = (value: string) => value.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * Endpoint search for the planner. Stops come from the published GTFS database.
 * Landmarks, restaurants, malls and street addresses come from Geoapify (or
 * MapTiler) geocoding, restricted to Malaysia and biased to the rider's area.
 */
export async function searchEndpoints(
  query: string,
  signal?: AbortSignal,
  near?: { lat: number; lng: number }
): Promise<EndpointSuggestion[]> {
  const term = query.trim();
  if (term.length < 2) return [];

  const [stops, places] = await Promise.all([
    searchStops(term, 6).catch(() => []),
    geocodePlaces(term, signal, near).catch(() => []),
  ]);

  const stopResults = stops.map<EndpointSuggestion>((stop) => ({
    type: "stop",
    id: stop.id,
    name: stop.name,
    subtitle: `${stop.kind === "rail" ? "Station" : "Bus stop"} · ${stop.operatorName ?? stop.town}`,
    lat: stop.lat,
    lng: stop.lng,
    stopId: stop.id,
    mode: stop.modes[0],
  }));

  // Geocoders know the same stations the GTFS feed publishes; avoid duplicates.
  const seen = new Set(stopResults.map((stop) => normaliseName(stop.name)));
  const uniquePlaces = places.filter((place) => {
    const key = normaliseName(place.name);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  // Keep each kind visible: a query like "restaurant" should not be buried under stops.
  return [...stopResults.slice(0, 4), ...uniquePlaces.slice(0, 6)];
}

export type PlaceSuggestion = Extract<EndpointSuggestion, { type: "place" }>;

/**
 * Place-only lookup for the global search dialog: addresses, POIs and
 * landmarks from Geoapify, narrowed to Malaysia and biased to the rider.
 */
export async function searchPlaces(
  query: string,
  signal?: AbortSignal,
  near?: { lat: number; lng: number }
): Promise<PlaceSuggestion[]> {
  const term = query.trim();
  if (term.length < 2) return [];
  const items = await geocodePlaces(term, signal, near);
  return items.filter((item): item is PlaceSuggestion => item.type === "place");
}

// Place coordinates rarely change, and every live keystroke costs a request.
const PLACE_CACHE_TTL_MS = 10 * 60 * 1000;
const PLACE_CACHE_LIMIT = 120;
const placeCache = new Map<string, { at: number; items: EndpointSuggestion[] }>();

function cacheKey(term: string, near?: { lat: number; lng: number }): string {
  // ~1 km bias buckets keep the cache useful while the rider moves.
  const bias = near ? `${near.lat.toFixed(2)},${near.lng.toFixed(2)}` : "-";
  return `${term.toLowerCase()}|${bias}`;
}

async function geocodePlaces(
  term: string,
  signal?: AbortSignal,
  near?: { lat: number; lng: number }
): Promise<EndpointSuggestion[]> {
  const key = cacheKey(term, near);
  const cached = placeCache.get(key);
  if (cached && Date.now() - cached.at < PLACE_CACHE_TTL_MS) return cached.items;

  const items =
    (await geocodeWithGeoapify(term, signal, near)) ?? (await geocodeWithMapTiler(term, signal, near));
  if (items.length > 0) {
    if (placeCache.size >= PLACE_CACHE_LIMIT) {
      const oldest = placeCache.keys().next().value;
      if (oldest !== undefined) placeCache.delete(oldest);
    }
    placeCache.set(key, { at: Date.now(), items });
  }
  return items;
}

/** Geoapify autocomplete. Returns null when no key is configured so the caller can fall back. */
async function geocodeWithGeoapify(
  term: string,
  signal?: AbortSignal,
  near?: { lat: number; lng: number }
): Promise<EndpointSuggestion[] | null> {
  const key = import.meta.env.VITE_GEOAPIFY_KEY as string | undefined;
  if (!key) return null;
  const url = new URL("https://api.geoapify.com/v1/geocode/autocomplete");
  url.searchParams.set("text", term);
  url.searchParams.set("filter", "countrycode:my");
  url.searchParams.set("limit", "8");
  url.searchParams.set("lang", "en");
  // Flat JSON instead of GeoJSON: smaller payload, no geometry parsing.
  url.searchParams.set("format", "json");
  url.searchParams.set("apiKey", key);
  if (near) url.searchParams.set("bias", `proximity:${near.lng},${near.lat}`);
  const response = await fetch(url, { signal });
  if (!response.ok) return null;
  const payload = (await response.json()) as { results?: GeoapifyResult[] };
  return (payload.results ?? []).map((result) => {
    const name =
      result.name ?? result.address_line1 ?? result.formatted?.split(",")[0] ?? "Place";
    const category = result.category ?? result.result_type ?? "place";
    // "amenity" carries no meaning for a rider; show the address alone instead.
    const label =
      result.category || result.result_type !== "amenity"
        ? prettifyCategory(category)
        : "";
    const address = (result.address_line2 ?? "").replace(/,\s*Malaysia$/, "").trim();
    return {
      type: "place" as const,
      id: `geo-${result.place_id ?? `${result.lat},${result.lon}`}`,
      name,
      subtitle: [label, address].filter(Boolean).join(" · ") || "Malaysia",
      lat: result.lat,
      lng: result.lon,
      category,
    };
  });
}

async function geocodeWithMapTiler(
  term: string,
  signal?: AbortSignal,
  near?: { lat: number; lng: number }
): Promise<EndpointSuggestion[]> {
  const key = import.meta.env.VITE_MAPTILER_KEY as string | undefined;
  if (!key) return [];
  const url = new URL(`https://api.maptiler.com/geocoding/${encodeURIComponent(term)}.json`);
  url.searchParams.set("key", key);
  url.searchParams.set("country", "my");
  url.searchParams.set("limit", "8");
  url.searchParams.set("language", "en");
  url.searchParams.set("types", "poi,address,place,locality");
  if (near) url.searchParams.set("proximity", `${near.lng},${near.lat}`);
  const response = await fetch(url, { signal });
  if (!response.ok) return [];
  const payload = (await response.json()) as { features?: MapTilerFeature[] };
  return (payload.features ?? []).map((feature) => ({
    type: "place" as const,
    id: `geo-${feature.id}`,
    name: feature.text,
    subtitle: featureSubtitle(feature),
    lat: feature.center[1],
    lng: feature.center[0],
    category: feature.properties?.categories?.[0] ?? feature.place_type?.[0],
  }));
}

/**
 * Basemap style: Geoapify vector tiles when configured, then MapTiler, then
 * the keyless CARTO fallback. Positron/dark-matter keep the map quiet so the
 * indigo route lines and vehicle pills stay the focus.
 */
export function basemapStyle(dark: boolean): string {
  const geoapify = import.meta.env.VITE_GEOAPIFY_KEY as string | undefined;
  if (geoapify) {
    const style = dark ? "dark-matter" : "positron";
    return `https://maps.geoapify.com/v1/styles/${style}/style.json?apiKey=${geoapify}`;
  }
  const maptiler = import.meta.env.VITE_MAPTILER_KEY as string | undefined;
  if (maptiler) {
    return `https://api.maptiler.com/maps/${dark ? "dataviz-dark" : "dataviz-light"}/style.json?key=${maptiler}`;
  }
  return dark
    ? "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json"
    : "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";
}
