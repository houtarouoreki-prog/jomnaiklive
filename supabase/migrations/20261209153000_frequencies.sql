-- GTFS frequencies support.
--
-- Rapid Rail publishes frequency-based trips (frequencies.txt) instead of one
-- trip row per departure. Without expanding those rows the timetable contains
-- only the first/last template trip, so scheduled departures appear missing.
-- This migration is additive: non-frequency feeds keep working unchanged.

create table if not exists public.frequencies (
  trip_id    text not null references public.trips(id) on delete cascade,
  start_s    integer not null,
  end_s      integer not null,
  headway_s  integer not null check (headway_s > 0),
  primary key (trip_id, start_s)
);
create index if not exists frequencies_trip_idx on public.frequencies(trip_id);

create table if not exists public.staging_frequencies (
  run_id    uuid not null,
  trip_id   text not null,
  start_s   integer not null,
  end_s     integer not null,
  headway_s integer not null,
  primary key (run_id, trip_id, start_s)
);

alter table public.frequencies enable row level security;
alter table public.staging_frequencies enable row level security;

drop policy if exists "public read frequencies" on public.frequencies;
create policy "public read frequencies" on public.frequencies
  for select to anon, authenticated using (true);

grant select on table public.frequencies to anon, authenticated;
revoke all on table public.staging_frequencies from anon, authenticated;

create or replace function public.discard_static_feed(p_run uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.staging_stops            where run_id = p_run;
  delete from public.staging_routes           where run_id = p_run;
  delete from public.staging_trips            where run_id = p_run;
  delete from public.staging_stop_times       where run_id = p_run;
  delete from public.staging_frequencies      where run_id = p_run;
  delete from public.staging_shapes           where run_id = p_run;
  delete from public.staging_calendars        where run_id = p_run;
  delete from public.staging_calendar_dates   where run_id = p_run;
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
  v_frequencies integer;
  v_shape_points integer;
begin
  if not exists (select 1 from public.operators where id = p_operator) then
    raise exception 'unknown operator %', p_operator;
  end if;

  select count(*) into v_stops from public.staging_stops where run_id = p_run;
  select count(*) into v_routes from public.staging_routes where run_id = p_run;
  select count(*) into v_trips from public.staging_trips where run_id = p_run;
  select count(*) into v_times from public.staging_stop_times where run_id = p_run;
  select count(*) into v_frequencies from public.staging_frequencies where run_id = p_run;
  select count(*) into v_shape_points from public.staging_shapes where run_id = p_run;

  if v_stops = 0 or v_routes = 0 or v_trips = 0 or v_times = 0 then
    raise exception 'staging run % is incomplete (stops=%, routes=%, trips=%, stop_times=%)',
      p_run, v_stops, v_routes, v_trips, v_times;
  end if;

  delete from public.route_stops
    where route_id in (select id from public.routes where operator_id = p_operator);
  delete from public.frequencies
    where trip_id in (select id from public.trips where operator_id = p_operator);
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

  insert into public.trips
    (id, operator_id, route_id, service_id, headsign, direction_id, shape_id)
  select t.id, t.operator_id, t.route_id, t.service_id, t.headsign, t.direction_id, t.shape_id
  from public.staging_trips t
  where t.run_id = p_run
    and t.operator_id = p_operator
    and exists (select 1 from public.routes r where r.id = t.route_id);

  insert into public.frequencies (trip_id, start_s, end_s, headway_s)
  select f.trip_id, f.start_s, f.end_s, f.headway_s
  from public.staging_frequencies f
  where f.run_id = p_run
    and exists (select 1 from public.trips t where t.id = f.trip_id);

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
    'frequencies', v_frequencies,
    'shapePoints', v_shape_points
  );
end;
$$;

revoke all on function public.discard_static_feed(uuid) from public, anon, authenticated;
revoke all on function public.promote_static_feed(uuid, text, text, jsonb, timestamptz) from public, anon, authenticated;
grant execute on function public.discard_static_feed(uuid) to service_role;
grant execute on function public.promote_static_feed(uuid, text, text, jsonb, timestamptz) to service_role;

-- Scheduled departures, now expanding frequency-based trips.
create or replace function public.stop_scheduled_arrivals(
  p_stop_id text,
  p_from timestamptz default now(),
  p_limit integer default 12
)
returns table (
  trip_id text,
  route_id text,
  route_short_name text,
  route_long_name text,
  mode text,
  colour text,
  operator_name text,
  headsign text,
  destination text,
  expected_at timestamptz,
  departure_s integer
)
language sql
stable
security invoker
set search_path = public
as $$
  with local_now as (
    select (p_from at time zone 'Asia/Kuala_Lumpur') as ts
  ),
  params as (
    select
      ts::date as service_date,
      extract(dow from ts)::int as dow,
      extract(epoch from (ts - ts::date))::int as secs
    from local_now
  ),
  active as (
    select c.service_id
    from public.calendars c, params p
    where case p.dow
            when 0 then c.sun
            when 1 then c.mon
            when 2 then c.tue
            when 3 then c.wed
            when 4 then c.thu
            when 5 then c.fri
            else c.sat
          end = 1
      and (c.start_date is null or p.service_date >= c.start_date)
      and (c.end_date is null or p.service_date <= c.end_date)
      and not exists (
        select 1 from public.calendar_dates cd
        where cd.service_id = c.service_id
          and cd.date = p.service_date
          and cd.exception_type = 2
      )
    union
    select cd.service_id
    from public.calendar_dates cd, params p
    where cd.date = p.service_date
      and cd.exception_type = 1
  ),
  trip_first as (
    select trip_id, min(departure_s) as first_s
    from public.stop_times
    group by trip_id
  ),
  scheduled as (
    -- Ordinary trips: one departure per stop_time.
    select
      st.trip_id,
      t.route_id,
      r.short_name as route_short_name,
      r.long_name as route_long_name,
      r.mode,
      r.colour,
      o.name as operator_name,
      t.headsign,
      (
        select s2.name from public.stop_times st2
        join public.stops s2 on s2.id = st2.stop_id
        where st2.trip_id = t.id order by st2.seq desc limit 1
      ) as destination,
      ((p.service_date::timestamp + make_interval(secs => st.departure_s))
        at time zone 'Asia/Kuala_Lumpur') as expected_at,
      st.departure_s
    from public.stop_times st
    join public.trips t on t.id = st.trip_id
    join public.routes r on r.id = t.route_id
    join public.operators o on o.id = r.operator_id
    cross join params p
    where st.stop_id = p_stop_id
      and st.departure_s >= p.secs
      and st.departure_s <= p.secs + 7200
      and t.service_id in (select service_id from active)
      and not exists (select 1 from public.frequencies f where f.trip_id = t.id)

    union all

    -- Frequency-based trips: template stop_times offset from each start time.
    select
      t.id as trip_id,
      t.route_id,
      r.short_name,
      r.long_name,
      r.mode,
      r.colour,
      o.name,
      t.headsign,
      (
        select s2.name from public.stop_times st2
        join public.stops s2 on s2.id = st2.stop_id
        where st2.trip_id = t.id order by st2.seq desc limit 1
      ) as destination,
      ((p.service_date::timestamp + make_interval(
          secs => departure.s + st.departure_s - tf.first_s
        )) at time zone 'Asia/Kuala_Lumpur') as expected_at,
      departure.s + st.departure_s - tf.first_s as departure_s
    from public.stop_times st
    join public.trips t on t.id = st.trip_id
    join public.routes r on r.id = t.route_id
    join public.operators o on o.id = r.operator_id
    join public.frequencies f on f.trip_id = t.id
    join trip_first tf on tf.trip_id = t.id
    cross join params p
    cross join lateral generate_series(
      f.start_s,
      f.end_s - 1,
      greatest(f.headway_s, 60)
    ) as departure(s)
    where st.stop_id = p_stop_id
      and (departure.s + st.departure_s - tf.first_s) between p.secs and p.secs + 7200
      and t.service_id in (select service_id from active)
  )
  select *
  from scheduled
  order by expected_at
  limit least(greatest(p_limit, 1), 50);
$$;

revoke all on function public.stop_scheduled_arrivals(text, timestamptz, integer) from public;
grant execute on function public.stop_scheduled_arrivals(text, timestamptz, integer) to anon, authenticated;
