import type { BusStop } from "@/lib/types";

export interface BusRouteDef {
  id: string;
  shortName: string;
  headsign: string;
  operator: string;
  headwayMins: number;
  liveTracking: boolean;
  status: "normal" | "delayed" | "suspended";
  stops: string[];
  colour: string;
}

/** Indicative bus stop positions for the demo network. */
export const busStops: BusStop[] = [
  // City centre — Jalan Ampang corridor
  { id: "b-lebuh-ampang", name: "Lebuh Ampang", road: "Jalan Ampang", lat: 3.1483, lng: 101.6983 },
  { id: "b-menara-hsbc", name: "Menara HSBC", road: "Jalan Ampang", lat: 3.1512, lng: 101.7015 },
  { id: "b-klcc", name: "Suria KLCC", road: "Jalan Ampang", lat: 3.1573, lng: 101.7115 },
  { id: "b-avenue-k", name: "Avenue K", road: "Jalan Ampang", lat: 3.1602, lng: 101.7142 },
  { id: "b-ampang-park", name: "Ampang Park", road: "Jalan Ampang", lat: 3.1604, lng: 101.7198 },
  { id: "b-great-eastern", name: "Great Eastern Mall", road: "Jalan Ampang", lat: 3.1574, lng: 101.7290 },
  { id: "b-ampang-point", name: "Ampang Point", road: "Jalan Ampang", lat: 3.1458, lng: 101.7487 },
  { id: "b-pandan-indah", name: "Pandan Indah Terminal", road: "Jalan Pandan Indah", lat: 3.1344, lng: 101.7524 },
  { id: "b-pandan-mewah", name: "Pandan Mewah", road: "Jalan Pandan Mewah", lat: 3.1381, lng: 101.7571 },

  // Bukit Bintang / KLCC loop
  { id: "b-pavilion", name: "Pavilion KL", road: "Jalan Bukit Bintang", lat: 3.1492, lng: 101.7137 },
  { id: "b-lot10", name: "Lot 10", road: "Jalan Bukit Bintang", lat: 3.1464, lng: 101.7114 },
  { id: "b-sungei-wang", name: "Sungei Wang Plaza", road: "Jalan Bukit Bintang", lat: 3.1443, lng: 101.7087 },
  { id: "b-imbi", name: "Imbi Monorail", road: "Jalan Imbi", lat: 3.1424, lng: 101.7078 },
  { id: "b-bukit-bintang", name: "Bukit Bintang MRT", road: "Jalan Bukit Bintang", lat: 3.1461, lng: 101.7092 },
  { id: "b-raja-chulan", name: "Wisma Rahmat", road: "Jalan Raja Chulan", lat: 3.1500, lng: 101.7080 },

  // Brickfields / Bangsar / Mid Valley
  { id: "b-kl-sentral", name: "KL Sentral", road: "Jalan Stesen Sentral", lat: 3.1328, lng: 101.6874 },
  { id: "b-nu-sentral", name: "NU Sentral", road: "Jalan Tun Sambanthan", lat: 3.1301, lng: 101.6902 },
  { id: "b-bangsar-village", name: "Bangsar Village", road: "Jalan Telawi", lat: 3.1275, lng: 101.6698 },
  { id: "b-bangsar-lrt", name: "Bangsar LRT", road: "Jalan Bangsar", lat: 3.1278, lng: 101.6792 },
  { id: "b-mid-valley", name: "Mid Valley Megamall", road: "Lingkaran Syed Putra", lat: 3.1178, lng: 101.6766 },
  { id: "b-abdullah-hukum", name: "Abdullah Hukum", road: "Jalan Bangsar", lat: 3.1163, lng: 101.6717 },
  { id: "b-kerinchi", name: "Kerinchi Link", road: "Jalan Kerinchi", lat: 3.1146, lng: 101.6648 },

  // Dutamas / Mont Kiara
  { id: "b-solaris", name: "Solaris Dutamas", road: "Jalan Dutamas 1", lat: 3.1687, lng: 101.6612 },
  { id: "b-publika", name: "Publika", road: "Jalan Dutamas 1", lat: 3.1712, lng: 101.6654 },
  { id: "b-mont-kiara", name: "Mont Kiara", road: "Jalan Kiara", lat: 3.1723, lng: 101.6557 },
  { id: "b-hartamas", name: "Sri Hartamas", road: "Jalan Sri Hartamas 1", lat: 3.1633, lng: 101.6527 },
  { id: "b-bukit-bandaraya", name: "Bukit Bandaraya", road: "Jalan Bangkung", lat: 3.1320, lng: 101.6620 },

  // Puchong corridor
  { id: "b-puchong-ioi", name: "IOI Mall Puchong", road: "Jalan Puchong", lat: 3.0266, lng: 101.6480 },
  { id: "b-puchong-puteri", name: "Bandar Puteri", road: "Lebuh Puteri", lat: 3.0148, lng: 101.6253 },
  { id: "b-puchong-prima", name: "Puchong Prima", road: "Persiaran Puchong Prima", lat: 3.0098, lng: 101.6085 },
  { id: "b-pasar-seni", name: "Pasar Seni", road: "Jalan Sultan Mohamed", lat: 3.1428, lng: 101.6942 },

  // Subang Jaya local
  { id: "b-subang-jaya", name: "Subang Jaya Station", road: "Jalan SS 15/4", lat: 3.0842, lng: 101.5874 },
  { id: "b-ss15", name: "SS15 Courtyard", road: "Jalan SS 15/4", lat: 3.0763, lng: 101.5867 },
  { id: "b-ss18", name: "SS18 Market", road: "Jalan SS 18/1", lat: 3.0674, lng: 101.5862 },
  { id: "b-usj7", name: "USJ7 Hub", road: "Persiaran Subang Permai", lat: 3.0598, lng: 101.5884 },
  { id: "b-taipan", name: "Taipan Business Centre", road: "Jalan USJ 10/1", lat: 3.0481, lng: 101.5906 },

  // Chow Kit / Titiwangsa
  { id: "b-chow-kit", name: "Chow Kit Market", road: "Jalan Tuanku Abdul Rahman", lat: 3.1642, lng: 101.6988 },
  { id: "b-masjid-india", name: "Masjid India", road: "Jalan Masjid India", lat: 3.1490, lng: 101.6971 },
  { id: "b-titiwangsa", name: "Titiwangsa Terminal", road: "Jalan Tun Razak", lat: 3.1786, lng: 101.6942 },

  // Ampang
  { id: "b-ampang-leisure", name: "Ampang Leisure Mall", road: "Jalan Ampang", lat: 3.1341, lng: 101.7498 },
  { id: "b-pandan-jaya", name: "Pandan Jaya", road: "Jalan Pandan Jaya", lat: 3.1319, lng: 101.7402 },
];

export const busRouteDefs: BusRouteDef[] = [
  {
    id: "bus-300",
    shortName: "300",
    headsign: "Pandan Indah",
    operator: "Rapid KL",
    headwayMins: 12,
    liveTracking: false,
    status: "normal",
    colour: "#2F6F9F",
    stops: [
      "b-lebuh-ampang", "b-menara-hsbc", "b-klcc", "b-avenue-k", "b-ampang-park",
      "b-great-eastern", "b-ampang-point", "b-ampang-leisure", "b-pandan-mewah", "b-pandan-indah",
    ],
  },
  {
    id: "bus-b112",
    shortName: "B112",
    headsign: "Bukit Bintang loop",
    operator: "Rapid KL",
    headwayMins: 8,
    liveTracking: false,
    status: "normal",
    colour: "#2F7F8F",
    stops: [
      "b-klcc", "b-avenue-k", "b-pavilion", "b-lot10", "b-sungei-wang", "b-bukit-bintang", "b-imbi",
    ],
  },
  {
    id: "bus-402",
    shortName: "402",
    headsign: "Mont Kiara",
    operator: "Rapid KL",
    headwayMins: 15,
    liveTracking: false,
    status: "normal",
    colour: "#3A6B7E",
    stops: [
      "b-kl-sentral", "b-nu-sentral", "b-bangsar-village", "b-bangsar-lrt",
      "b-bukit-bandaraya", "b-solaris", "b-publika", "b-mont-kiara", "b-hartamas",
    ],
  },
  {
    id: "bus-780",
    shortName: "780",
    headsign: "Puchong Prima",
    operator: "Rapid KL",
    headwayMins: 18,
    liveTracking: false,
    status: "delayed",
    colour: "#4A6F8A",
    stops: [
      "b-pasar-seni", "b-kl-sentral", "b-mid-valley", "b-abdullah-hukum", "b-kerinchi",
      "b-puchong-ioi", "b-puchong-puteri", "b-puchong-prima",
    ],
  },
  {
    id: "bus-t523",
    shortName: "T523",
    headsign: "USJ7 via SS15",
    operator: "Rapid KL",
    headwayMins: 20,
    liveTracking: false,
    status: "normal",
    colour: "#5B7A6E",
    stops: ["b-subang-jaya", "b-ss15", "b-ss18", "b-usj7", "b-taipan"],
  },
];
