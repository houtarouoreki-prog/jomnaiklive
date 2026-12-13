/**
 * Curated network geography for the Klang Valley demo.
 *
 * Station positions are approximate (centroid of the station footprint).
 * Nothing here is a live feed — see `src/lib/transport.ts` for how demo
 * availability is signalled in the interface.
 */

export interface RailStationDef {
  id: string;
  name: string;
  town: string;
  lat: number;
  lng: number;
  accessible?: boolean;
}

export const railStations: RailStationDef[] = [
  // ——— LRT Kelana Jaya (KJ)
  { id: "gombak", name: "Gombak", town: "Gombak", lat: 3.2357, lng: 101.7268, accessible: true },
  { id: "taman-melati", name: "Taman Melati", town: "Gombak", lat: 3.2199, lng: 101.7225, accessible: true },
  { id: "wangsa-maju", name: "Wangsa Maju", town: "Setapak", lat: 3.2052, lng: 101.7316, accessible: true },
  { id: "sri-rampai", name: "Sri Rampai", town: "Setapak", lat: 3.1958, lng: 101.7362, accessible: true },
  { id: "setiawangsa", name: "Setiawangsa", town: "Setiawangsa", lat: 3.1846, lng: 101.7360, accessible: true },
  { id: "jelatek", name: "Jelatek", town: "Keramat", lat: 3.1746, lng: 101.7402, accessible: true },
  { id: "dato-keramat", name: "Dato' Keramat", town: "Keramat", lat: 3.1668, lng: 101.7386, accessible: true },
  { id: "damai", name: "Damai", town: "Ampang", lat: 3.1605, lng: 101.7380, accessible: true },
  { id: "ampang-park", name: "Ampang Park", town: "City Centre", lat: 3.1598, lng: 101.7180, accessible: true },
  { id: "klcc", name: "KLCC", town: "City Centre", lat: 3.1595, lng: 101.7135, accessible: true },
  { id: "kampung-baru", name: "Kampung Baru", town: "City Centre", lat: 3.1616, lng: 101.7060, accessible: true },
  { id: "dang-wangi", name: "Dang Wangi", town: "City Centre", lat: 3.1575, lng: 101.7018, accessible: true },
  { id: "masjid-jamek", name: "Masjid Jamek", town: "City Centre", lat: 3.1495, lng: 101.6965, accessible: true },
  { id: "pasar-seni", name: "Pasar Seni", town: "City Centre", lat: 3.1423, lng: 101.6955, accessible: true },
  { id: "kl-sentral", name: "KL Sentral", town: "Brickfields", lat: 3.1340, lng: 101.6860, accessible: true },
  { id: "bangsar", name: "Bangsar", town: "Bangsar", lat: 3.1290, lng: 101.6790, accessible: true },
  { id: "abdullah-hukum", name: "Abdullah Hukum", town: "Bangsar South", lat: 3.1185, lng: 101.6733, accessible: true },
  { id: "kerinchi", name: "Kerinchi", town: "Bangsar South", lat: 3.1155, lng: 101.6660, accessible: true },
  { id: "universiti", name: "Universiti", town: "Petaling Jaya", lat: 3.1210, lng: 101.6565, accessible: true },
  { id: "taman-jaya", name: "Taman Jaya", town: "Petaling Jaya", lat: 3.1045, lng: 101.6445, accessible: true },
  { id: "asia-jaya", name: "Asia Jaya", town: "Petaling Jaya", lat: 3.1040, lng: 101.6370, accessible: true },
  { id: "taman-paramount", name: "Taman Paramount", town: "Petaling Jaya", lat: 3.1085, lng: 101.6230, accessible: true },
  { id: "taman-bahagia", name: "Taman Bahagia", town: "Petaling Jaya", lat: 3.1096, lng: 101.6123, accessible: true },
  { id: "kelana-jaya", name: "Kelana Jaya", town: "Petaling Jaya", lat: 3.0980, lng: 101.6070, accessible: true },
  { id: "lembah-subang", name: "Lembah Subang", town: "Subang", lat: 3.1078, lng: 101.5910, accessible: true },
  { id: "ara-damansara", name: "Ara Damansara", town: "Petaling Jaya", lat: 3.1110, lng: 101.5800, accessible: true },
  { id: "glenmarie", name: "Glenmarie", town: "Shah Alam", lat: 3.0950, lng: 101.5720, accessible: true },
  { id: "subang-jaya", name: "Subang Jaya", town: "Subang Jaya", lat: 3.0835, lng: 101.5850, accessible: true },
  { id: "ss15", name: "SS15", town: "Subang Jaya", lat: 3.0770, lng: 101.5860, accessible: true },
  { id: "ss18", name: "SS18", town: "Subang Jaya", lat: 3.0680, lng: 101.5865, accessible: true },
  { id: "usj7", name: "USJ7", town: "Subang Jaya", lat: 3.0601, lng: 101.5880, accessible: true },
  { id: "taipan", name: "Taipan", town: "Subang Jaya", lat: 3.0490, lng: 101.5900, accessible: true },
  { id: "wawasan", name: "Wawasan", town: "Subang Jaya", lat: 3.0410, lng: 101.5920, accessible: true },
  { id: "usj21", name: "USJ21", town: "Subang Jaya", lat: 3.0330, lng: 101.5950, accessible: true },
  { id: "alam-megah", name: "Alam Megah", town: "Shah Alam", lat: 3.0280, lng: 101.6000, accessible: true },
  { id: "subang-alam", name: "Subang Alam", town: "Shah Alam", lat: 3.0225, lng: 101.6050, accessible: true },
  { id: "putra-heights", name: "Putra Heights", town: "Subang Jaya", lat: 3.0150, lng: 101.6150, accessible: true },

  // ——— MRT Kajang (KG)
  { id: "sungai-buloh", name: "Sungai Buloh", town: "Sungai Buloh", lat: 3.2168, lng: 101.5745, accessible: true },
  { id: "kampung-selamat", name: "Kampung Selamat", town: "Sungai Buloh", lat: 3.2105, lng: 101.5790, accessible: true },
  { id: "kwasa-damansara", name: "Kwasa Damansara", town: "Sungai Buloh", lat: 3.1706, lng: 101.5772, accessible: true },
  { id: "kwasa-sentral", name: "Kwasa Sentral", town: "Kota Damansara", lat: 3.1660, lng: 101.5860, accessible: true },
  { id: "kota-damansara", name: "Kota Damansara", town: "Kota Damansara", lat: 3.1610, lng: 101.5930, accessible: true },
  { id: "surian", name: "Surian", town: "Kota Damansara", lat: 3.1560, lng: 101.5990, accessible: true },
  { id: "mutiara-damansara", name: "Mutiara Damansara", town: "Mutiara Damansara", lat: 3.1500, lng: 101.6060, accessible: true },
  { id: "bandar-utama", name: "Bandar Utama", town: "Bandar Utama", lat: 3.1460, lng: 101.6130, accessible: true },
  { id: "ttdi", name: "Taman Tun Dr Ismail", town: "TTDI", lat: 3.1380, lng: 101.6320, accessible: true },
  { id: "phileo-damansara", name: "Phileo Damansara", town: "Petaling Jaya", lat: 3.1330, lng: 101.6380, accessible: true },
  { id: "pusat-bandar-damansara", name: "Pusat Bandar Damansara", town: "Damansara", lat: 3.1360, lng: 101.6590, accessible: true },
  { id: "semantan", name: "Semantan", town: "Damansara", lat: 3.1460, lng: 101.6620, accessible: true },
  { id: "muzium-negara", name: "Muzium Negara", town: "Brickfields", lat: 3.1390, lng: 101.6870, accessible: true },
  { id: "merdeka", name: "Merdeka", town: "City Centre", lat: 3.1450, lng: 101.7005, accessible: true },
  { id: "bukit-bintang", name: "Bukit Bintang", town: "Bukit Bintang", lat: 3.1460, lng: 101.7090, accessible: true },
  { id: "trx", name: "Tun Razak Exchange", town: "City Centre", lat: 3.1427, lng: 101.7195, accessible: true },
  { id: "cochrane", name: "Cochrane", town: "Maluri", lat: 3.1380, lng: 101.7240, accessible: true },
  { id: "maluri", name: "Maluri", town: "Maluri", lat: 3.1270, lng: 101.7280, accessible: true },
  { id: "taman-pertama", name: "Taman Pertama", town: "Cheras", lat: 3.1200, lng: 101.7310, accessible: true },
  { id: "taman-midah", name: "Taman Midah", town: "Cheras", lat: 3.1130, lng: 101.7335, accessible: true },
  { id: "taman-mutiara", name: "Taman Mutiara", town: "Cheras", lat: 3.1050, lng: 101.7370, accessible: true },
  { id: "taman-connaught", name: "Taman Connaught", town: "Cheras", lat: 3.0970, lng: 101.7415, accessible: true },
  { id: "taman-suntex", name: "Taman Suntex", town: "Cheras", lat: 3.0830, lng: 101.7455, accessible: true },
  { id: "sri-raya", name: "Sri Raya", town: "Cheras", lat: 3.0740, lng: 101.7465, accessible: true },
  { id: "bandar-tun-hussein-onn", name: "Bandar Tun Hussein Onn", town: "Cheras", lat: 3.0640, lng: 101.7475, accessible: true },
  { id: "batu-11-cheras", name: "Batu 11 Cheras", town: "Cheras", lat: 3.0540, lng: 101.7480, accessible: true },
  { id: "bukit-dukung", name: "Bukit Dukung", town: "Kajang", lat: 3.0450, lng: 101.7460, accessible: true },
  { id: "sungai-jernih", name: "Sungai Jernih", town: "Kajang", lat: 3.0340, lng: 101.7440, accessible: true },
  { id: "stadium-kajang", name: "Stadium Kajang", town: "Kajang", lat: 3.0220, lng: 101.7410, accessible: true },
  { id: "kajang", name: "Kajang", town: "Kajang", lat: 3.0080, lng: 101.7400, accessible: true },

  // ——— MRT Putrajaya (PY)
  { id: "sri-damansara-sentral", name: "Sri Damansara Sentral", town: "Sri Damansara", lat: 3.1930, lng: 101.5900, accessible: true },
  { id: "sri-damansara-barat", name: "Sri Damansara Barat", town: "Sri Damansara", lat: 3.2010, lng: 101.5980, accessible: true },
  { id: "bandar-sri-damansara", name: "Bandar Sri Damansara", town: "Sri Damansara", lat: 3.2100, lng: 101.6050, accessible: true },
  { id: "metro-prima", name: "Metro Prima", town: "Kepong", lat: 3.2140, lng: 101.6200, accessible: true },
  { id: "kepong-baru", name: "Kepong Baru", town: "Kepong", lat: 3.2100, lng: 101.6350, accessible: true },
  { id: "jinjang", name: "Jinjang", town: "Kepong", lat: 3.2060, lng: 101.6490, accessible: true },
  { id: "sri-delima", name: "Sri Delima", town: "Kepong", lat: 3.2020, lng: 101.6600, accessible: true },
  { id: "kampung-batu", name: "Kampung Batu", town: "Sentul", lat: 3.1980, lng: 101.6700, accessible: true },
  { id: "kentonmen", name: "Kentonmen", town: "Sentul", lat: 3.1940, lng: 101.6800, accessible: true },
  { id: "jalan-ipoh", name: "Jalan Ipoh", town: "Sentul", lat: 3.1880, lng: 101.6900, accessible: true },
  { id: "sentul-barat", name: "Sentul Barat", town: "Sentul", lat: 3.1830, lng: 101.6940, accessible: true },
  { id: "titiwangsa", name: "Titiwangsa", town: "Titiwangsa", lat: 3.1780, lng: 101.6960, accessible: true },
  { id: "hospital-kuala-lumpur", name: "Hospital Kuala Lumpur", town: "City Centre", lat: 3.1710, lng: 101.7000, accessible: true },
  { id: "raja-uda", name: "Raja Uda", town: "City Centre", lat: 3.1640, lng: 101.7070, accessible: true },
  { id: "persiaran-klcc", name: "Persiaran KLCC", town: "City Centre", lat: 3.1530, lng: 101.7210, accessible: true },
  { id: "conlay", name: "Conlay", town: "City Centre", lat: 3.1470, lng: 101.7230, accessible: true },
  { id: "chan-sow-lin", name: "Chan Sow Lin", town: "City Centre", lat: 3.1310, lng: 101.7160, accessible: true },
  { id: "sungai-besi", name: "Sungai Besi", town: "Sungai Besi", lat: 3.0630, lng: 101.7080, accessible: true },
  { id: "serdang-raya-utara", name: "Serdang Raya Utara", town: "Seri Kembangan", lat: 3.0450, lng: 101.7050, accessible: true },
  { id: "serdang-raya-selatan", name: "Serdang Raya Selatan", town: "Seri Kembangan", lat: 3.0370, lng: 101.7040, accessible: true },
  { id: "serdang-jaya", name: "Serdang Jaya", town: "Seri Kembangan", lat: 3.0280, lng: 101.7030, accessible: true },
  { id: "upm", name: "UPM", town: "Serdang", lat: 3.0050, lng: 101.7050, accessible: true },
  { id: "taman-equine", name: "Taman Equine", town: "Seri Kembangan", lat: 2.9900, lng: 101.6650, accessible: true },
  { id: "16-sierra", name: "16 Sierra", town: "Puchong", lat: 2.9700, lng: 101.6650, accessible: true },
  { id: "cyberjaya-utara", name: "Cyberjaya Utara", town: "Cyberjaya", lat: 2.9550, lng: 101.6600, accessible: true },
  { id: "cyberjaya-city-centre", name: "Cyberjaya City Centre", town: "Cyberjaya", lat: 2.9400, lng: 101.6600, accessible: true },
  { id: "putrajaya-sentral", name: "Putrajaya Sentral", town: "Putrajaya", lat: 2.9300, lng: 101.6700, accessible: true },

  // ——— LRT Ampang (AG) & Sri Petaling (SP)
  { id: "sentul-timur", name: "Sentul Timur", town: "Sentul", lat: 3.1890, lng: 101.6920, accessible: true },
  { id: "sentul", name: "Sentul", town: "Sentul", lat: 3.1830, lng: 101.6930, accessible: true },
  { id: "pwtc", name: "PWTC", town: "City Centre", lat: 3.1720, lng: 101.6990, accessible: true },
  { id: "sultan-ismail", name: "Sultan Ismail", town: "City Centre", lat: 3.1660, lng: 101.7010, accessible: true },
  { id: "bandaraya", name: "Bandaraya", town: "City Centre", lat: 3.1580, lng: 101.7000, accessible: true },
  { id: "plaza-rakyat", name: "Plaza Rakyat", town: "City Centre", lat: 3.1450, lng: 101.7000, accessible: true },
  { id: "hang-tuah", name: "Hang Tuah", town: "City Centre", lat: 3.1400, lng: 101.7060, accessible: true },
  { id: "pudu", name: "Pudu", town: "Pudu", lat: 3.1350, lng: 101.7120, accessible: true },
  { id: "miharja", name: "Miharja", town: "Maluri", lat: 3.1230, lng: 101.7220, accessible: true },
  { id: "pandan-jaya", name: "Pandan Jaya", town: "Pandan", lat: 3.1320, lng: 101.7390, accessible: true },
  { id: "pandan-indah", name: "Pandan Indah", town: "Pandan", lat: 3.1340, lng: 101.7480, accessible: true },
  { id: "cahaya", name: "Cahaya", town: "Ampang", lat: 3.1290, lng: 101.7560, accessible: true },
  { id: "cempaka", name: "Cempaka", town: "Ampang", lat: 3.1240, lng: 101.7620, accessible: true },
  { id: "ampang", name: "Ampang", town: "Ampang", lat: 3.1200, lng: 101.7690, accessible: true },
  { id: "cheras", name: "Cheras", town: "Cheras", lat: 3.1250, lng: 101.7170, accessible: true },
  { id: "salak-selatan", name: "Salak Selatan", town: "Salak South", lat: 3.1180, lng: 101.7070, accessible: true },
  { id: "bandar-tun-razak", name: "Bandar Tun Razak", town: "Bandar Tun Razak", lat: 3.0900, lng: 101.7120, accessible: true },
  { id: "bandar-tasik-selatan", name: "Bandar Tasik Selatan", town: "Bandar Tasik Selatan", lat: 3.0760, lng: 101.7100, accessible: true },
  { id: "bukit-jalil", name: "Bukit Jalil", town: "Bukit Jalil", lat: 3.0500, lng: 101.6910, accessible: true },
  { id: "sri-petaling", name: "Sri Petaling", town: "Sri Petaling", lat: 3.0615, lng: 101.6880, accessible: true },
  { id: "awan-besar", name: "Awan Besar", town: "Bukit Jalil", lat: 3.0560, lng: 101.6770, accessible: true },
  { id: "muhibbah", name: "Muhibbah", town: "Bukit Jalil", lat: 3.0570, lng: 101.6690, accessible: true },
  { id: "alam-sutera", name: "Alam Sutera", town: "Puchong", lat: 3.0500, lng: 101.6600, accessible: true },
  { id: "kinrara-bk5", name: "Kinrara BK5", town: "Puchong", lat: 3.0410, lng: 101.6530, accessible: true },
  { id: "ioi-puchong-jaya", name: "IOI Puchong Jaya", town: "Puchong", lat: 3.0310, lng: 101.6470, accessible: true },
  { id: "pusat-bandar-puchong", name: "Pusat Bandar Puchong", town: "Puchong", lat: 3.0220, lng: 101.6370, accessible: true },
  { id: "taman-perindustrian-puchong", name: "Taman Perindustrian Puchong", town: "Puchong", lat: 3.0150, lng: 101.6300, accessible: true },
  { id: "bandar-puteri", name: "Bandar Puteri", town: "Puchong", lat: 3.0130, lng: 101.6230, accessible: true },
  { id: "puchong-perdana", name: "Puchong Perdana", town: "Puchong", lat: 3.0100, lng: 101.6170, accessible: true },
  { id: "puchong-prima", name: "Puchong Prima", town: "Puchong", lat: 3.0090, lng: 101.6100, accessible: true },

  // ——— KL Monorail (MR)
  { id: "tun-sambanthan", name: "Tun Sambanthan", town: "Brickfields", lat: 3.1310, lng: 101.6905, accessible: true },
  { id: "maharajalela", name: "Maharajalela", town: "City Centre", lat: 3.1360, lng: 101.7000, accessible: true },
  { id: "imbi", name: "Imbi", town: "Bukit Bintang", lat: 3.1425, lng: 101.7075, accessible: true },
  { id: "raja-chulan", name: "Raja Chulan", town: "Bukit Bintang", lat: 3.1490, lng: 101.7085, accessible: true },
  { id: "bukit-nanas", name: "Bukit Nanas", town: "City Centre", lat: 3.1530, lng: 101.7050, accessible: true },
  { id: "medan-tuanku", name: "Medan Tuanku", town: "City Centre", lat: 3.1590, lng: 101.7020, accessible: true },
  { id: "chow-kit", name: "Chow Kit", town: "Chow Kit", lat: 3.1660, lng: 101.7000, accessible: true },

  // ——— KTM Komuter (Port Klang line)
  { id: "kuala-lumpur", name: "Kuala Lumpur", town: "City Centre", lat: 3.1450, lng: 101.6930, accessible: true },
  { id: "bank-negara", name: "Bank Negara", town: "City Centre", lat: 3.1550, lng: 101.6930, accessible: true },
  { id: "mid-valley", name: "Mid Valley", town: "Bangsar", lat: 3.1180, lng: 101.6770, accessible: true },
  { id: "seputeh", name: "Seputeh", town: "Seputeh", lat: 3.1080, lng: 101.6760, accessible: true },
  { id: "petaling", name: "Petaling", town: "Petaling Jaya", lat: 3.0900, lng: 101.6550, accessible: true },
  { id: "jalan-templer", name: "Jalan Templer", town: "Petaling Jaya", lat: 3.0800, lng: 101.6400, accessible: true },
  { id: "seri-setia", name: "Seri Setia", town: "Petaling Jaya", lat: 3.0750, lng: 101.6250, accessible: true },
  { id: "setia-jaya", name: "Setia Jaya", town: "Subang Jaya", lat: 3.0800, lng: 101.6100, accessible: true },
  { id: "batu-tiga", name: "Batu Tiga", town: "Shah Alam", lat: 3.0700, lng: 101.5500, accessible: true },
  { id: "shah-alam", name: "Shah Alam", town: "Shah Alam", lat: 3.0600, lng: 101.5200, accessible: true },
  { id: "bukit-badak", name: "Bukit Badak", town: "Klang", lat: 3.0500, lng: 101.4800, accessible: true },
  { id: "klang", name: "Klang", town: "Klang", lat: 3.0430, lng: 101.4500, accessible: true },
  { id: "port-klang", name: "Port Klang", town: "Port Klang", lat: 3.0000, lng: 101.3900, accessible: true },

  // ——— KLIA Ekspres (ERL)
  { id: "salak-tinggi", name: "Salak Tinggi", town: "Sepang", lat: 2.8250, lng: 101.7150, accessible: true },
  { id: "klia-t1", name: "KLIA T1", town: "Sepang", lat: 2.7450, lng: 101.7010, accessible: true },
  { id: "klia-t2", name: "KLIA T2", town: "Sepang", lat: 2.7350, lng: 101.6900, accessible: true },
];

export interface LineDef {
  id: string;
  name: string;
  shortName: string;
  mode: "mrt" | "lrt" | "monorail" | "ktm" | "erl";
  colour: string;
  operator: string;
  liveTracking: boolean;
  headwayMins: number;
  status: "normal" | "delayed" | "suspended";
  note?: string;
  stops: string[];
}

const kjStations = [
  "gombak", "taman-melati", "wangsa-maju", "sri-rampai", "setiawangsa", "jelatek",
  "dato-keramat", "damai", "ampang-park", "klcc", "kampung-baru", "dang-wangi",
  "masjid-jamek", "pasar-seni", "kl-sentral", "bangsar", "abdullah-hukum",
  "kerinchi", "universiti", "taman-jaya", "asia-jaya", "taman-paramount",
  "taman-bahagia", "kelana-jaya", "lembah-subang", "ara-damansara", "glenmarie",
  "subang-jaya", "ss15", "ss18", "usj7", "taipan", "wawasan", "usj21",
  "alam-megah", "subang-alam", "putra-heights",
];

const kgStations = [
  "sungai-buloh", "kampung-selamat", "kwasa-damansara", "kwasa-sentral",
  "kota-damansara", "surian", "mutiara-damansara", "bandar-utama", "ttdi",
  "phileo-damansara", "pusat-bandar-damansara", "semantan", "muzium-negara",
  "kl-sentral", "pasar-seni", "merdeka", "bukit-bintang", "trx", "cochrane",
  "maluri", "taman-pertama", "taman-midah", "taman-mutiara", "taman-connaught",
  "taman-suntex", "sri-raya", "bandar-tun-hussein-onn", "batu-11-cheras",
  "bukit-dukung", "sungai-jernih", "stadium-kajang", "kajang",
];

const pyStations = [
  "kwasa-damansara", "sri-damansara-sentral", "sri-damansara-barat",
  "bandar-sri-damansara", "metro-prima", "kepong-baru", "jinjang", "sri-delima",
  "kampung-batu", "kentonmen", "jalan-ipoh", "sentul-barat", "titiwangsa",
  "hospital-kuala-lumpur", "raja-uda", "ampang-park", "persiaran-klcc", "conlay",
  "trx", "chan-sow-lin", "sungai-besi", "serdang-raya-utara",
  "serdang-raya-selatan", "serdang-jaya", "upm", "taman-equine", "16-sierra",
  "cyberjaya-utara", "cyberjaya-city-centre", "putrajaya-sentral",
];

const agStations = [
  "sentul-timur", "sentul", "titiwangsa", "pwtc", "sultan-ismail", "bandaraya",
  "masjid-jamek", "plaza-rakyat", "hang-tuah", "pudu", "chan-sow-lin",
  "miharja", "maluri", "pandan-jaya", "pandan-indah", "cahaya", "cempaka", "ampang",
];

const spStations = [
  "sentul-timur", "sentul", "titiwangsa", "pwtc", "sultan-ismail", "bandaraya",
  "masjid-jamek", "plaza-rakyat", "hang-tuah", "pudu", "chan-sow-lin", "cheras",
  "salak-selatan", "bandar-tun-razak", "bandar-tasik-selatan", "sungai-besi",
  "bukit-jalil", "sri-petaling", "awan-besar", "muhibbah", "alam-sutera",
  "kinrara-bk5", "ioi-puchong-jaya", "pusat-bandar-puchong",
  "taman-perindustrian-puchong", "bandar-puteri", "puchong-perdana",
  "puchong-prima", "putra-heights",
];

const mrStations = [
  "kl-sentral", "tun-sambanthan", "maharajalela", "hang-tuah", "imbi",
  "bukit-bintang", "raja-chulan", "bukit-nanas", "medan-tuanku", "chow-kit", "titiwangsa",
];

const ktmStations = [
  "kl-sentral", "kuala-lumpur", "bank-negara", "mid-valley", "seputeh",
  "petaling", "jalan-templer", "seri-setia", "setia-jaya", "subang-jaya",
  "batu-tiga", "shah-alam", "bukit-badak", "klang", "port-klang",
];

const erlStations = [
  "kl-sentral", "bandar-tasik-selatan", "putrajaya-sentral", "salak-tinggi",
  "klia-t1", "klia-t2",
];

export const lineDefs: LineDef[] = [
  {
    id: "kj",
    name: "Kelana Jaya Line",
    shortName: "KJ",
    mode: "lrt",
    colour: "#D94F52",
    operator: "Rapid Rail",
    liveTracking: true,
    headwayMins: 4,
    status: "normal",
    stops: kjStations,
  },
  {
    id: "kg",
    name: "Kajang Line",
    shortName: "KG",
    mode: "mrt",
    colour: "#16A878",
    operator: "Rapid Rail",
    liveTracking: true,
    headwayMins: 5,
    status: "normal",
    stops: kgStations,
  },
  {
    id: "py",
    name: "Putrajaya Line",
    shortName: "PY",
    mode: "mrt",
    colour: "#C7A22B",
    operator: "Rapid Rail",
    liveTracking: true,
    headwayMins: 6,
    status: "delayed",
    note: "Trains are running about 4 minutes behind schedule between Sentul Barat and Jalan Ipoh.",
    stops: pyStations,
  },
  {
    id: "ag",
    name: "Ampang Line",
    shortName: "AG",
    mode: "lrt",
    colour: "#E9A23B",
    operator: "Rapid Rail",
    liveTracking: true,
    headwayMins: 6,
    status: "normal",
    stops: agStations,
  },
  {
    id: "sp",
    name: "Sri Petaling Line",
    shortName: "SP",
    mode: "lrt",
    colour: "#8C5A9E",
    operator: "Rapid Rail",
    liveTracking: true,
    headwayMins: 6,
    status: "normal",
    stops: spStations,
  },
  {
    id: "mr",
    name: "KL Monorail",
    shortName: "MR",
    mode: "monorail",
    colour: "#3978B8",
    operator: "Rapid Rail",
    liveTracking: true,
    headwayMins: 5,
    status: "normal",
    stops: mrStations,
  },
  {
    id: "ktm",
    name: "Port Klang Line",
    shortName: "KTM",
    mode: "ktm",
    colour: "#7A8F9F",
    operator: "KTM Komuter",
    liveTracking: false,
    headwayMins: 22,
    status: "normal",
    stops: ktmStations,
  },
  {
    id: "erl",
    name: "KLIA Ekspres",
    shortName: "ERL",
    mode: "erl",
    colour: "#5B4B9E",
    operator: "Express Rail Link",
    liveTracking: false,
    headwayMins: 20,
    status: "normal",
    stops: erlStations,
  },
];
