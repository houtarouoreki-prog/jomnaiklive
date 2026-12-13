import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { config } from "./config.js";

/**
 * SQLite is used because the project had no database and the machine has no
 * PostgreSQL/Supabase instance. Node's built-in node:sqlite keeps the backend
 * dependency-free. The schema is intentionally portable to Postgres/PostGIS:
 * coordinates are stored as numeric lat/lon and all identifiers are text.
 */

let database: DatabaseSync | null = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS operators (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  region TEXT NOT NULL,
  modes TEXT NOT NULL,
  timezone TEXT NOT NULL,
  static_url TEXT NOT NULL,
  realtime_url TEXT,
  license TEXT NOT NULL,
  last_static_refresh TEXT,
  last_static_hash TEXT,
  last_realtime_success TEXT,
  last_realtime_error TEXT
);

CREATE TABLE IF NOT EXISTS routes (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  short_name TEXT NOT NULL,
  long_name TEXT NOT NULL,
  route_type INTEGER,
  mode TEXT NOT NULL,
  colour TEXT NOT NULL,
  text_colour TEXT NOT NULL DEFAULT 'FFFFFF',
  stop_count INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_routes_operator ON routes(operator_id);

CREATE TABLE IF NOT EXISTS stops (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  name TEXT NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  location_type INTEGER NOT NULL DEFAULT 0,
  parent_station TEXT,
  platform_code TEXT
);
CREATE INDEX IF NOT EXISTS idx_stops_lat ON stops(lat);
CREATE INDEX IF NOT EXISTS idx_stops_lon ON stops(lon);
CREATE INDEX IF NOT EXISTS idx_stops_operator ON stops(operator_id);
CREATE INDEX IF NOT EXISTS idx_stops_name ON stops(name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS trips (
  id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  route_id TEXT NOT NULL,
  service_id TEXT NOT NULL,
  headsign TEXT,
  direction_id INTEGER,
  shape_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_trips_route ON trips(route_id);
CREATE INDEX IF NOT EXISTS idx_trips_service ON trips(service_id);

CREATE TABLE IF NOT EXISTS stop_times (
  trip_id TEXT NOT NULL,
  stop_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  arrival_s INTEGER,
  departure_s INTEGER,
  PRIMARY KEY (trip_id, seq)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS idx_stop_times_stop ON stop_times(stop_id, departure_s);

CREATE TABLE IF NOT EXISTS shapes (
  shape_id TEXT NOT NULL,
  seq INTEGER NOT NULL,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  PRIMARY KEY (shape_id, seq)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS calendars (
  service_id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  mon INTEGER NOT NULL,
  tue INTEGER NOT NULL,
  wed INTEGER NOT NULL,
  thu INTEGER NOT NULL,
  fri INTEGER NOT NULL,
  sat INTEGER NOT NULL,
  sun INTEGER NOT NULL,
  start_date TEXT,
  end_date TEXT
);

CREATE TABLE IF NOT EXISTS calendar_dates (
  service_id TEXT NOT NULL,
  date TEXT NOT NULL,
  exception_type INTEGER NOT NULL,
  PRIMARY KEY (service_id, date)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS route_stops (
  route_id TEXT NOT NULL,
  stop_id TEXT NOT NULL,
  direction_id INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (route_id, stop_id, direction_id)
) WITHOUT ROWID;

CREATE TABLE IF NOT EXISTS vehicle_positions (
  vehicle_id TEXT PRIMARY KEY,
  operator_id TEXT NOT NULL,
  route_id TEXT,
  trip_id TEXT,
  lat REAL,
  lon REAL,
  bearing REAL,
  speed REAL,
  label TEXT,
  reported_at TEXT,
  received_at TEXT NOT NULL,
  stale INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS feed_status (
  operator_id TEXT PRIMARY KEY,
  last_success TEXT,
  last_error TEXT,
  last_error_at TEXT,
  entity_count INTEGER NOT NULL DEFAULT 0,
  last_duration_ms INTEGER
);
`;

export function getDb(): DatabaseSync {
  if (database) return database;
  mkdirSync(dirname(config.dbPath), { recursive: true });
  database = new DatabaseSync(config.dbPath);
  database.exec("PRAGMA journal_mode = WAL;");
  database.exec("PRAGMA synchronous = NORMAL;");
  database.exec(SCHEMA);
  return database;
}

export function closeDb() {
  database?.close();
  database = null;
}

export function getMeta(key: string): string | null {
  const row = getDb().prepare("SELECT value FROM meta WHERE key = ?").get(key) as
    | { value: string }
    | undefined;
  return row?.value ?? null;
}

export function setMeta(key: string, value: string) {
  getDb()
    .prepare(
      "INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value"
    )
    .run(key, value);
}
