-- JomNaikLive – Malaysian public transport schema
-- Target: Supabase (PostgreSQL 15+) with PostGIS.
--
-- Reference/transport tables are publicly readable and written only by the
-- ingestion backend using the service-role key. User tables are protected by
-- row-level security and scoped to auth.uid().
--
-- Apply with:  supabase db push
-- or paste into the Supabase SQL editor.

create extension if not exists postgis;
create extension if not exists pg_trgm;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Transport reference data (GTFS Static)
-- ---------------------------------------------------------------------------

create table if not exists public.operators (
  id                  text primary key,
  name                text not null,
  short_name          text not null,
  region              text not null,
  modes               text[] not null default '{}',
  timezone            text not null default 'Asia/Kuala_Lumpur',
  static_url          text not null,
  realtime_url        text,
  license             text not null default 'CC BY 4.0',
  attribution         text,
  last_static_refresh timestamptz,
  last_static_hash    text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table if not exists public.routes (
  id          text primary key,              -- "<operator_id>:<gtfs route_id>"
  operator_id text not null references public.operators(id) on delete cascade,
  source_id   text not null,                 -- original GTFS route_id
  short_name  text not null,
  long_name   text not null,
  route_type  integer,
  mode        text not null check (mode in ('mrt','lrt','monorail','ktm','erl','bus')),
  colour      text not null default '#006CFF',
  text_colour text not null default '#FFFFFF',
  stop_count  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (operator_id, source_id)
);
create index if not exists routes_operator_idx on public.routes(operator_id);
create index if not exists routes_mode_idx on public.routes(mode);

create table if not exists public.stops (
  id            text primary key,            -- "<operator_id>:<gtfs stop_id>"
  operator_id   text not null references public.operators(id) on delete cascade,
  source_id     text not null,               -- original GTFS stop_id
  name          text not null,
  lat           double precision not null check (lat between -90 and 90),
  lon           double precision not null check (lon between -180 and 180),
  location_type integer not null default 0,
  parent_station text references public.stops(id) on delete set null,
  platform_code text,
  geog          geography(Point, 4326) generated always as (
                  st_setsrid(st_makepoint(lon, lat), 4326)::geography
                ) stored,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (operator_id, source_id)
);
create index if not exists stops_geog_idx on public.stops using gist (geog);
create index if not exists stops_operator_idx on public.stops(operator_id);
create index if not exists stops_name_trgm_idx on public.stops using gin (lower(name) gin_trgm_ops);

create table if not exists public.trips (
  id           text primary key,             -- "<operator_id>:<gtfs trip_id>"
  operator_id  text not null references public.operators(id) on delete cascade,
  route_id     text not null references public.routes(id) on delete cascade,
  service_id   text not null,
  headsign     text,
  direction_id integer not null default 0,
  shape_id     text,
  created_at   timestamptz not null default now()
);
create index if not exists trips_route_idx on public.trips(route_id);
create index if not exists trips_service_idx on public.trips(service_id);
create index if not exists trips_shape_idx on public.trips(shape_id);

create table if not exists public.stop_times (
  trip_id     text not null references public.trips(id) on delete cascade,
  stop_id     text not null references public.stops(id) on delete cascade,
  seq         integer not null,
  arrival_s   integer,                       -- seconds after local midnight (can exceed 86400)
  departure_s integer,
  primary key (trip_id, seq)
);
create index if not exists stop_times_stop_idx on public.stop_times(stop_id, departure_s);
create index if not exists stop_times_trip_idx on public.stop_times(trip_id, seq);

create table if not exists public.shapes (
  shape_id text not null,
  seq      integer not null,
  lat      double precision not null,
  lon      double precision not null,
  geog     geography(Point, 4326) generated always as (
             st_setsrid(st_makepoint(lon, lat), 4326)::geography
           ) stored,
  primary key (shape_id, seq)
);

create table if not exists public.calendars (
  service_id  text primary key,
  operator_id text not null references public.operators(id) on delete cascade,
  mon smallint not null default 0,
  tue smallint not null default 0,
  wed smallint not null default 0,
  thu smallint not null default 0,
  fri smallint not null default 0,
  sat smallint not null default 0,
  sun smallint not null default 0,
  start_date  date,
  end_date    date
);

create table if not exists public.calendar_dates (
  service_id     text not null,
  date           date not null,
  exception_type smallint not null check (exception_type in (1, 2)),
  primary key (service_id, date)
);
create index if not exists calendar_dates_date_idx on public.calendar_dates(date);

create table if not exists public.route_stops (
  route_id     text not null references public.routes(id) on delete cascade,
  stop_id      text not null references public.stops(id) on delete cascade,
  direction_id smallint not null default 0,
  primary key (route_id, stop_id, direction_id)
);
create index if not exists route_stops_stop_idx on public.route_stops(stop_id);

-- ---------------------------------------------------------------------------
-- Realtime state
-- ---------------------------------------------------------------------------

create table if not exists public.live_vehicles (
  vehicle_id   text primary key,
  operator_id  text not null references public.operators(id) on delete cascade,
  route_id     text references public.routes(id) on delete set null,
  trip_id      text references public.trips(id) on delete set null,
  label        text,
  lat          double precision check (lat between -90 and 90),
  lon          double precision check (lon between -180 and 180),
  bearing      double precision,
  speed        double precision,             -- metres per second, as supplied upstream
  reported_at  timestamptz,
  received_at  timestamptz not null default now(),
  stale        boolean not null default false,
  geog         geography(Point, 4326) generated always as (
                 case
                   when lat is null or lon is null then null
                   else st_setsrid(st_makepoint(lon, lat), 4326)::geography
                 end
               ) stored
);
create index if not exists live_vehicles_geog_idx on public.live_vehicles using gist (geog);
create index if not exists live_vehicles_route_idx on public.live_vehicles(route_id);

create table if not exists public.feed_status (
  operator_id      text primary key references public.operators(id) on delete cascade,
  feed_type        text not null default 'vehicle-positions',
  last_success     timestamptz,
  last_error       text,
  last_error_at    timestamptz,
  entity_count     integer not null default 0,
  last_duration_ms integer,
  updated_at       timestamptz not null default now()
);

create table if not exists public.service_alerts (
  id           text primary key,
  operator_id  text references public.operators(id) on delete cascade,
  source       text not null default 'manual' check (source in ('manual','gtfs-realtime')),
  severity     text not null default 'info' check (severity in ('info','minor','major','critical')),
  category     text not null default 'notice'
               check (category in ('delay','suspension','diversion','closure','maintenance','notice')),
  title        text not null,
  detail       text not null,
  affects      jsonb not null default '{"lines":[],"stops":[]}'::jsonb,
  active_from  timestamptz,
  active_until timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists service_alerts_active_idx on public.service_alerts(active_from, active_until);

-- Static GTFS snapshots are replaced atomically; record each refresh.
create table if not exists public.static_refresh_log (
  id           bigint generated always as identity primary key,
  operator_id  text not null references public.operators(id) on delete cascade,
  content_hash text not null,
  counts       jsonb not null default '{}'::jsonb,
  duration_ms  integer,
  refreshed_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- User data
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  home_stop_id text references public.stops(id) on delete set null,
  work_stop_id text references public.stops(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.saved_places (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references auth.users(id) on delete cascade,
  label      text not null,
  name       text not null,
  kind       text not null check (kind in ('home','work','favourite')),
  lat        double precision check (lat between -90 and 90),
  lng        double precision check (lng between -180 and 180),
  mode       text,
  stop_id    text references public.stops(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists saved_places_user_idx on public.saved_places(user_id);
create unique index if not exists saved_places_user_kind_name_idx
  on public.saved_places(user_id, kind, name);

create table if not exists public.journey_history (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null references auth.users(id) on delete cascade,
  origin_name       text not null,
  origin_lat        double precision not null,
  origin_lng        double precision not null,
  destination_name  text not null,
  destination_lat   double precision not null,
  destination_lng   double precision not null,
  departure_at      timestamptz not null,
  arrival_at        timestamptz,
  duration_mins     integer,
  transfers         integer,
  plan              jsonb not null default '{}'::jsonb,
  created_at        timestamptz not null default now()
);
create index if not exists journey_history_user_idx
  on public.journey_history(user_id, created_at desc);

-- Create a profile row for every new auth user.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'full_name', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Keep updated_at fresh for mutable tables.
drop trigger if exists operators_updated_at on public.operators;
create trigger operators_updated_at before update on public.operators
  for each row execute function public.set_updated_at();
drop trigger if exists routes_updated_at on public.routes;
create trigger routes_updated_at before update on public.routes
  for each row execute function public.set_updated_at();
drop trigger if exists stops_updated_at on public.stops;
create trigger stops_updated_at before update on public.stops
  for each row execute function public.set_updated_at();
drop trigger if exists alerts_updated_at on public.service_alerts;
create trigger alerts_updated_at before update on public.service_alerts
  for each row execute function public.set_updated_at();
drop trigger if exists profiles_updated_at on public.profiles;
create trigger profiles_updated_at before update on public.profiles
  for each row execute function public.set_updated_at();
drop trigger if exists saved_places_updated_at on public.saved_places;
create trigger saved_places_updated_at before update on public.saved_places
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Row Level Security
-- ---------------------------------------------------------------------------

alter table public.operators          enable row level security;
alter table public.routes             enable row level security;
alter table public.stops              enable row level security;
alter table public.trips              enable row level security;
alter table public.stop_times         enable row level security;
alter table public.shapes             enable row level security;
alter table public.calendars          enable row level security;
alter table public.calendar_dates     enable row level security;
alter table public.route_stops        enable row level security;
alter table public.live_vehicles      enable row level security;
alter table public.feed_status        enable row level security;
alter table public.service_alerts     enable row level security;
alter table public.static_refresh_log enable row level security;
alter table public.profiles           enable row level security;
alter table public.saved_places       enable row level security;
alter table public.journey_history    enable row level security;

-- Published open data: readable by everyone, no client-side writes.
do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'operators','routes','stops','trips','stop_times','shapes','calendars',
    'calendar_dates','route_stops','live_vehicles','feed_status','service_alerts',
    'static_refresh_log'
  ]
  loop
    execute format('drop policy if exists "public read %I" on public.%I', table_name, table_name);
    execute format(
      'create policy "public read %I" on public.%I for select to anon, authenticated using (true)',
      table_name, table_name
    );
  end loop;
end;
$$;

-- Own-profile access.
drop policy if exists "profiles select own" on public.profiles;
create policy "profiles select own" on public.profiles
  for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "profiles insert own" on public.profiles;
create policy "profiles insert own" on public.profiles
  for insert to authenticated with check ((select auth.uid()) = id);
drop policy if exists "profiles update own" on public.profiles;
create policy "profiles update own" on public.profiles
  for update to authenticated using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Saved places: strictly per-user CRUD.
drop policy if exists "saved places select own" on public.saved_places;
create policy "saved places select own" on public.saved_places
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "saved places insert own" on public.saved_places;
create policy "saved places insert own" on public.saved_places
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "saved places update own" on public.saved_places;
create policy "saved places update own" on public.saved_places
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
drop policy if exists "saved places delete own" on public.saved_places;
create policy "saved places delete own" on public.saved_places
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Journey history: strictly per-user.
drop policy if exists "journey history select own" on public.journey_history;
create policy "journey history select own" on public.journey_history
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "journey history insert own" on public.journey_history;
create policy "journey history insert own" on public.journey_history
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "journey history delete own" on public.journey_history;
create policy "journey history delete own" on public.journey_history
  for delete to authenticated using ((select auth.uid()) = user_id);

-- Published reference data is readable by both anon and authenticated roles.
grant select on table
  public.operators, public.routes, public.stops, public.trips, public.stop_times,
  public.shapes, public.calendars, public.calendar_dates, public.route_stops,
  public.live_vehicles, public.feed_status, public.service_alerts, public.static_refresh_log
  to anon, authenticated;

-- User tables: RLS policies above decide which rows are accessible.
grant select, insert, update, delete on table
  public.profiles, public.saved_places, public.journey_history
  to authenticated;

-- ---------------------------------------------------------------------------
-- Nearby stops RPC (uses the PostGIS GiST index)
-- ---------------------------------------------------------------------------

create or replace function public.nearby_stops(
  p_lat double precision,
  p_lon double precision,
  p_radius_m double precision default 1600,
  p_limit integer default 50,
  p_modes text[] default null
)
returns table (
  id text,
  operator_id text,
  name text,
  lat double precision,
  lon double precision,
  distance_m double precision,
  route_ids text[]
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    s.id,
    s.operator_id,
    s.name,
    s.lat,
    s.lon,
    st_distance(s.geog, st_setsrid(st_makepoint(p_lon, p_lat), 4326)::geography) as distance_m,
    coalesce(
      array(
        select distinct rs.route_id
        from public.route_stops rs
        join public.routes r on r.id = rs.route_id
        where rs.stop_id = s.id
          and (p_modes is null or r.mode = any (p_modes))
        order by rs.route_id
      ),
      '{}'::text[]
    ) as route_ids
  from public.stops s
  where st_dwithin(
    s.geog,
    st_setsrid(st_makepoint(p_lon, p_lat), 4326)::geography,
    least(greatest(p_radius_m, 50), 50000)
  )
  order by distance_m
  limit least(greatest(p_limit, 1), 200);
$$;

revoke all on function public.nearby_stops(double precision, double precision, double precision, integer, text[]) from public;
grant execute on function public.nearby_stops(double precision, double precision, double precision, integer, text[]) to anon, authenticated;
