import type { Place } from "@/lib/types";

export const places: Place[] = [
  { id: "p-klcc", name: "Suria KLCC", area: "Kuala Lumpur", lat: 3.1579, lng: 101.7117, category: "mall" },
  { id: "p-pavilion", name: "Pavilion Kuala Lumpur", area: "Bukit Bintang", lat: 3.1489, lng: 101.7135, category: "mall" },
  { id: "p-midvalley", name: "Mid Valley Megamall", area: "Bangsar", lat: 3.1176, lng: 101.6769, category: "mall" },
  { id: "p-sunway", name: "Sunway Pyramid", area: "Bandar Sunway", lat: 3.0733, lng: 101.6069, category: "mall" },
  { id: "p-ioicity", name: "IOI City Mall", area: "Putrajaya", lat: 2.9699, lng: 101.7132, category: "mall" },
  { id: "p-trx", name: "The Exchange TRX", area: "Tun Razak Exchange", lat: 3.1426, lng: 101.7193, category: "mall" },
  { id: "p-publika", name: "Publika Shopping Gallery", area: "Dutamas", lat: 3.1711, lng: 101.6653, category: "mall" },
  { id: "p-bukitbintang", name: "Bukit Bintang", area: "Kuala Lumpur", lat: 3.1467, lng: 101.7103, category: "landmark" },
  { id: "p-merdeka", name: "Merdeka Square", area: "Kuala Lumpur", lat: 3.1478, lng: 101.6935, category: "landmark" },
  { id: "p-batucaves", name: "Batu Caves", area: "Gombak", lat: 3.2379, lng: 101.6830, category: "landmark" },
  { id: "p-klsentral", name: "KL Sentral", area: "Brickfields", lat: 3.1335, lng: 101.6868, category: "transport" },
  { id: "p-klia", name: "Kuala Lumpur International Airport", area: "Sepang", lat: 2.7456, lng: 101.7072, category: "airport" },
  { id: "p-putrajaya", name: "Putrajaya", area: "Putrajaya", lat: 2.9264, lng: 101.6964, category: "city" },
  { id: "p-cyberjaya", name: "Cyberjaya", area: "Sepang", lat: 2.9213, lng: 101.6559, category: "city" },
  { id: "p-shahalam", name: "Shah Alam", area: "Selangor", lat: 3.0733, lng: 101.5185, category: "city" },
  { id: "p-klang", name: "Klang", area: "Selangor", lat: 3.0449, lng: 101.4456, category: "city" },
  { id: "p-subangjaya", name: "Subang Jaya", area: "Selangor", lat: 3.0832, lng: 101.5850, category: "city" },
  { id: "p-kajang", name: "Kajang", area: "Selangor", lat: 3.0109, lng: 101.7390, category: "city" },
  { id: "p-montkiara", name: "Mont Kiara", area: "Kuala Lumpur", lat: 3.1716, lng: 101.6560, category: "city" },
  { id: "p-puchong", name: "Puchong", area: "Selangor", lat: 3.0235, lng: 101.6360, category: "city" },
  { id: "p-ttdi", name: "Taman Tun Dr Ismail", area: "Kuala Lumpur", lat: 3.1373, lng: 101.6303, category: "city" },
  { id: "p-perdana", name: "Perdana Botanical Garden", area: "Kuala Lumpur", lat: 3.1435, lng: 101.6855, category: "park" },
  { id: "p-titiwangsa", name: "Titiwangsa Lake Gardens", area: "Kuala Lumpur", lat: 3.1795, lng: 101.7005, category: "park" },
  { id: "p-bangsar", name: "Bangsar", area: "Kuala Lumpur", lat: 3.1288, lng: 101.6710, category: "city" },
  { id: "p-chowkit", name: "Chow Kit", area: "Kuala Lumpur", lat: 3.1648, lng: 101.6980, category: "city" },
];

export const coverageRegions = [
  {
    region: "Klang Valley",
    operators: ["Rapid Rail", "Rapid KL", "KTM Komuter", "Express Rail Link"],
    status: "available" as const,
    note: "Rail line positions and station geography are available. Vehicle positions shown in the demo are simulated.",
  },
  {
    region: "Penang",
    operators: ["Rapid Penang"],
    status: "unavailable" as const,
    note: "Rapid Penang does not publish an open real-time feed for this platform yet. Bus timetables are scheduled-only.",
  },
  {
    region: "Kuantan",
    operators: ["Rapid Kuantan"],
    status: "unavailable" as const,
    note: "Coverage is planned. No live or scheduled feed is connected.",
  },
  {
    region: "Johor Bahru",
    operators: ["Bas Muafakat Johor", "KTM Shuttle Tebrau"],
    status: "planned" as const,
    note: "On the integration roadmap. Data availability is being assessed with operators.",
  },
];
