import type { ServiceAlert } from "@/lib/types";

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

export const serviceAlerts: ServiceAlert[] = [
  {
    id: "alert-py-delay",
    title: "Putrajaya Line running 4 minutes late",
    detail:
      "Signal-related delays are affecting trains between Sentul Barat and Jalan Ipoh in both directions. Trains are running approximately 4 minutes behind timetable. Allow extra time if transferring at Titiwangsa or Ampang Park.",
    severity: "minor",
    category: "delay",
    affects: { lines: ["py"], stops: ["sentul-barat", "jalan-ipoh", "titiwangsa", "ampang-park"] },
    updatedAt: minutesAgo(12),
    active: true,
  },
  {
    id: "alert-bus-780",
    title: "Bus 780 diverted at Jalan Klang Lama",
    detail:
      "Road works near Jalan Klang Lama are diverting route 780 away from Mid Valley until further notice. The Mid Valley Megamall stop is not being served. Use route 402 or the KTM Komuter to Mid Valley instead.",
    severity: "major",
    category: "diversion",
    affects: { lines: ["bus-780"], stops: ["b-mid-valley"] },
    updatedAt: minutesAgo(46),
    active: true,
  },
  {
    id: "alert-kj-weekend",
    title: "Kelana Jaya Line: early close for track works",
    detail:
      "Planned track maintenance between KL Sentral and Bangsar means the last through train will depart KL Sentral at 11:10 pm this weekend. Replacement shuttle buses will run every 15 minutes. Normal service resumes Monday at 6:00 am.",
    severity: "info",
    category: "maintenance",
    affects: { lines: ["kj"], stops: ["kl-sentral", "bangsar"] },
    updatedAt: minutesAgo(180),
    active: true,
  },
  {
    id: "alert-monorail-escalator",
    title: "Bukit Nanas lift out of service",
    detail:
      "The lift at Bukit Nanas monorail station is out of service for repairs. Step-free access is available at Medan Tuanku, a 7-minute walk away. We apologise for the inconvenience.",
    severity: "info",
    category: "closure",
    affects: { lines: ["mr"], stops: ["bukit-nanas"] },
    updatedAt: minutesAgo(320),
    active: true,
  },
  {
    id: "alert-ktm-crowding",
    title: "Port Klang Line busier than usual",
    detail:
      "Additional passengers are expected on KTM Komuter services between Subang Jaya and KL Sentral due to a stadium event. Services are every 22 minutes. Consider travelling before 4:30 pm.",
    severity: "minor",
    category: "notice",
    affects: { lines: ["ktm"] },
    updatedAt: minutesAgo(60),
    active: true,
  },
  {
    id: "alert-ampang-cleared",
    title: "Ampang Line service restored",
    detail:
      "An earlier train fault near Cempaka has been cleared. Services are running normally with minor residual delays of up to 5 minutes.",
    severity: "info",
    category: "notice",
    affects: { lines: ["ag"] },
    updatedAt: minutesAgo(600),
    active: false,
  },
];
