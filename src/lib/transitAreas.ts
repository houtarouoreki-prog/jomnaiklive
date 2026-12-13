import type { MalaysiaTransitArea } from "./types";

/** Main city for each provider service area, used to centre the map. */
export const AREA_CENTRES: Record<
  MalaysiaTransitArea,
  { lat: number; lng: number; label: string }
> = {
  "klang-valley": { lat: 3.1579, lng: 101.7117, label: "Kuala Lumpur" },
  penang: { lat: 5.4141, lng: 100.3288, label: "George Town, Penang" },
  ipoh: { lat: 4.5975, lng: 101.0901, label: "Ipoh, Perak" },
  seremban: { lat: 2.7297, lng: 101.9381, label: "Seremban, Negeri Sembilan" },
  melaka: { lat: 2.1896, lng: 102.2501, label: "Melaka" },
  johor: { lat: 1.4927, lng: 103.7414, label: "Johor Bahru" },
  "rest-of-johor": { lat: 1.8548, lng: 102.9325, label: "Batu Pahat, Johor" },
  kuching: { lat: 1.5533, lng: 110.3592, label: "Kuching, Sarawak" },
  "kota-bharu": { lat: 6.1256, lng: 102.2386, label: "Kota Bharu, Kelantan" },
  "kuala-terengganu": { lat: 5.3302, lng: 103.1408, label: "Kuala Terengganu" },
  "alor-setar": { lat: 6.1184, lng: 100.366, label: "Alor Setar, Kedah" },
  kangar: { lat: 6.4414, lng: 100.1986, label: "Kangar, Perlis" },
  kuantan: { lat: 3.8077, lng: 103.326, label: "Kuantan, Pahang" },
  "kota-kinabalu": { lat: 5.9804, lng: 116.0735, label: "Kota Kinabalu, Sabah" },
};

/** Human-readable name for a provider area ("klang-valley" → "Klang Valley"). */
export function areaDisplayName(area: string): string {
  return area
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(" ");
}

/** Nearest provider area for a coordinate. */
export function areaForPoint(lat: number, lng: number): MalaysiaTransitArea {
  let best: MalaysiaTransitArea = "klang-valley";
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const [area, centre] of Object.entries(AREA_CENTRES) as [
    MalaysiaTransitArea,
    { lat: number; lng: number },
  ][]) {
    const dLat = lat - centre.lat;
    const dLng = lng - centre.lng;
    const distance = dLat * dLat + dLng * dLng;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = area;
    }
  }
  return best;
}
