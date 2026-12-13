-- Staged GTFS static ingestion.
--
-- The ingestion worker uploads parsed GTFS rows into staging_* tables in
-- batches using the service-role key. Calling promote_static_feed() then
-- replaces one operator's published dataset inside a single transaction, so
-- readers never observe a half-refreshed feed.
--
-- Staging tables are intentionally not readable by anon/authenticated.

create table if not exists public.staging_stops (
  run_id         uuid not null,
  id             text not null,
  operator_id    text not null,
  source_id      text not null,
  name           text not null,
  lat            double precision not null,
  lon            double precision not null,
  location_type  integer not null default 0,
  parent_station text,
  platform_code  text,
  primary key (run_id, id)
);

create table if not exists public.staging_routes (
  run_id       uuid not null,
  id           text not null,
  operator_id  text not null,
  source_id    text not null,
  short_name   text not null,
  long_name    text not null,
  route_type   integer,
  mode         text not null,
  colour       text not null,
  text_colour  text not null,
  primary key (run_id, id)
);

create table if not exists public.staging_trips (
  run_id       uuid not null,
  id           text not null,
  operator_id  text not null,
  route_id     text not null,
  service_id   text not null,
  headsign     text,
  direction_id integer not null default 0,
  shape_id     text,
  primary key (run_id, id)
);

create table if not exists public.staging_stop_times (
  run_id      uuid not null,
  trip_id     text not null,
  stop_id     text not null,
  seq         integer not null,
  arrival_s   integer,
  departure_s integer,
  primary key (run_id, trip_id, seq)
);

create table if not exists public.staging_shapes (
  run_id   uuid not null,
  shape_id text not null,
  seq      integer not null,
  lat      double precision not null,
  lon      double precision not null,
  primary key (run_id, shape_id, seq)
);

create table if not exists public.staging_calendars (
  run_id      uuid not null,
  service_id  text not null,
  operator_id text not null,
  mon smallint not null default 0,
  tue smallint not null default 0,
  wed smallint not null default 0,
  thu smallint not null default 0,
  fri smallint not null default 0,
  sat smallint not null default 0,
  sun smallint not null default 0,
  start_date  date,
  end_date    date,
  primary key (run_id, service_id)
);

create table if not exists public.staging_calendar_dates (
  run_id         uuid not null,
  service_id     text not null,
  operator_id    text not null,
  date           date not null,
  exception_type smallint not null,
  primary key (run_id, service_id, date)
);

alter table public.staging_stops          enable row level security;
alter table public.staging_routes         enable row level security;
alter table public.staging_trips          enable row level security;
alter table public.staging_stop_times     enable row level security;
alter table public.staging_shapes         enable row level security;
alter table public.staging_calendars      enable row level security;
alter table public.staging_calendar_dates enable row level security;

revoke all on table
  public.staging_stops, public.staging_routes, public.staging_trips,
  public.staging_stop_times, public.staging_shapes, public.staging_calendars,
  public.staging_calendar_dates
  from anon, authenticated;

-- Remove every staging row belonging to a run (used on failure and after promote).
create or replace function public.discard_static_feed(p_run uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.staging_stops          where run_id = p_run;
  delete from public.staging_routes         where run_id = p_run;
  delete from public.staging_trips          where run_id = p_run;
  delete from public.staging_stop_times     where run_id = p_run;
  delete from public.staging_shapes         where run_id = p_run;
  delete from public.staging_calendars      where run_id = p_run;
  delete from public.staging_calendar_dates where run_id = p_run;
end;
$$;

create or replace function public.promote_static_feed(
  p_run uuid,
  p_operator text,
  p_hash text,
  p_counts jsonb default '{}'::jsonb,
  p_refreshed_at timestamptz default now()
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_stops integer;
  v_routes integer;
  v_trips integer;
  v_times integer;
  v_shape_points integer;
begin
  if not exists (select 1 from public.operators where id = p_operator) then
    raise exception 'unknown operator %', p_operator;
  end if;

  select count(*) into v_stops from public.staging_stops where run_id = p_run;
  select count(*) into v_routes from public.staging_routes where run_id = p_run;
  select count(*) into v_trips from public.staging_trips where run_id = p_run;
  select count(*) into v_times from public.staging_stop_times where run_id = p_run;
  select count(*) into v_shape_points from public.staging_shapes where run_id = p_run;

  if v_stops = 0 or v_routes = 0 or v_trips = 0 or v_times = 0 then
    raise exception 'staging run % is incomplete (stops=%, routes=%, trips=%, stop_times=%)',
      p_run, v_stops, v_routes, v_trips, v_times;
  end if;

  -- Child rows first; shapes are keyed by the operator prefix.
  delete from public.route_stops
    where route_id in (select id from public.routes where operator_id = p_operator);
  delete from public.stop_times
    where trip_id in (select id from public.trips where operator_id = p_operator);
  delete from public.shapes where shape_id like p_operator || ':%';
  delete from public.trips where operator_id = p_operator;
  delete from public.routes where operator_id = p_operator;
  delete from public.stops where operator_id = p_operator;
  delete from public.calendar_dates where service_id like p_operator || ':%';
  delete from public.calendars where operator_id = p_operator;

  insert into public.routes
    (id, operator_id, source_id, short_name, long_name, route_type, mode, colour, text_colour)
  select id, operator_id, source_id, short_name, long_name, route_type, mode, colour, text_colour
  from public.staging_routes
  where run_id = p_run and operator_id = p_operator;

  insert into public.stops
    (id, operator_id, source_id, name, lat, lon, location_type, parent_station, platform_code)
  select id, operator_id, source_id, name, lat, lon, location_type, null, platform_code
  from public.staging_stops
  where run_id = p_run and operator_id = p_operator;

  -- Resolve parent stations only after all stops exist.
  update public.stops s
  set parent_station = st.parent_station
  from public.staging_stops st
  where st.run_id = p_run
    and st.id = s.id
    and st.operator_id = p_operator
    and st.parent_station is not null
    and exists (select 1 from public.stops p where p.id = st.parent_station);

  insert into public.calendars
    (service_id, operator_id, mon, tue, wed, thu, fri, sat, sun, start_date, end_date)
  select service_id, operator_id, mon, tue, wed, thu, fri, sat, sun, start_date, end_date
  from public.staging_calendars
  where run_id = p_run and operator_id = p_operator;

  insert into public.calendar_dates (service_id, date, exception_type)
  select service_id, date, exception_type
  from public.staging_calendar_dates
  where run_id = p_run and operator_id = p_operator;

  insert into public.shapes (shape_id, seq, lat, lon)
  select shape_id, seq, lat, lon
  from public.staging_shapes
  where run_id = p_run;

  -- Drop trips whose route was not present in this feed rather than failing the run.
  insert into public.trips
    (id, operator_id, route_id, service_id, headsign, direction_id, shape_id)
  select t.id, t.operator_id, t.route_id, t.service_id, t.headsign, t.direction_id, t.shape_id
  from public.staging_trips t
  where t.run_id = p_run
    and t.operator_id = p_operator
    and exists (select 1 from public.routes r where r.id = t.route_id);

  insert into public.stop_times (trip_id, stop_id, seq, arrival_s, departure_s)
  select st.trip_id, st.stop_id, st.seq, st.arrival_s, st.departure_s
  from public.staging_stop_times st
  where st.run_id = p_run
    and exists (select 1 from public.trips t where t.id = st.trip_id)
    and exists (select 1 from public.stops s where s.id = st.stop_id);

  insert into public.route_stops (route_id, stop_id, direction_id)
  select t.route_id, st.stop_id, coalesce(t.direction_id, 0)
  from public.stop_times st
  join public.trips t on t.id = st.trip_id
  where t.operator_id = p_operator
  on conflict do nothing;

  update public.routes r
  set stop_count = (
    select count(distinct rs.stop_id) from public.route_stops rs where rs.route_id = r.id
  )
  where r.operator_id = p_operator;

  update public.operators
  set last_static_refresh = p_refreshed_at,
      last_static_hash = p_hash
  where id = p_operator;

  insert into public.static_refresh_log (operator_id, content_hash, counts, duration_ms, refreshed_at)
  values (
    p_operator,
    p_hash,
    p_counts,
    nullif((p_counts ->> 'durationMs')::integer, 0),
    p_refreshed_at
  );

  perform public.discard_static_feed(p_run);

  return jsonb_build_object(
    'stops', v_stops,
    'routes', v_routes,
    'trips', v_trips,
    'stopTimes', v_times,
    'shapePoints', v_shape_points
  );
end;
$$;

revoke all on function public.discard_static_feed(uuid) from public, anon, authenticated;
revoke all on function public.promote_static_feed(uuid, text, text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.discard_static_feed(uuid) to service_role;
grant execute on function public.promote_static_feed(uuid, text, text, jsonb, timestamptz) to service_role;
