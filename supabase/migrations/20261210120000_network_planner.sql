-- Network map, timetable routing and ingestion observability.
--
-- Additive migration. No existing transport data is rebuilt.
--
--  1. map_route_shapes(): one simplified GeoJSON LineString per route, built
--     from the route's longest GTFS shape. Used to draw the whole network.
--  2. map_stops(): every published stop with its modes and a representative
--     route colour, for clustered stop rendering.
--  3. planner_trips(): compact timetable for a set of service dates. The
--     routing service expands frequencies and runs a Connection Scan
--     Algorithm; no demo network is involved.
--  4. route_schedule(): operating days and first/last departures per route.
--  5. ingestion_runs: success/failure history for static and realtime runs.
--  6. stop_scheduled_arrivals(): now also includes after-midnight trips from
--     the previous service day.

-- ---------------------------------------------------------------------------
-- Map: complete route geometry
-- ---------------------------------------------------------------------------
create or replace function public.map_route_shapes(p_operator text default null)
returns table (
  route_id text,
  operator_id text,
  short_name text,
  long_name text,
  mode text,
  colour text,
  geojson jsonb
)
language sql
stable
security invoker
set search_path = public
as $$
  with route_shape as (
    select
      r.id,
      r.operator_id,
      r.short_name,
      r.long_name,
      r.mode,
      r.colour,
      (
        select t.shape_id
        from public.trips t
        where t.route_id = r.id
          and t.shape_id is not null
        group by t.shape_id
        order by count(*) desc, t.shape_id
        limit 1
      ) as shape_id
    from public.routes r
    where p_operator is null or r.operator_id = p_operator
  )
  select
    rs.id,
    rs.operator_id,
    rs.short_name,
    rs.long_name,
    rs.mode,
    rs.colour,
    st_asgeojson(
      st_simplifypreservetopology(
        st_makeline(array_agg(st_setsrid(st_makepoint(s.lon, s.lat), 4326) order by s.seq)),
        0.00025
      )
    )::jsonb as geojson
  from route_shape rs
  join public.shapes s on s.shape_id = rs.shape_id
  group by rs.id, rs.operator_id, rs.short_name, rs.long_name, rs.mode, rs.colour
  having count(*) >= 2;
$$;

revoke all on function public.map_route_shapes(text) from public;
grant execute on function public.map_route_shapes(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Map: all published stops
-- ---------------------------------------------------------------------------
create or replace function public.map_stops()
returns table (
  id text,
  name text,
  lat double precision,
  lon double precision,
  operator_id text,
  modes text[],
  route_count integer,
  colour text
)
language sql
stable
security invoker
set search_path = public
as $$
  select
    s.id,
    s.name,
    s.lat,
    s.lon,
    s.operator_id,
    coalesce(
      (
        select array_agg(distinct r.mode)
        from public.route_stops rs
        join public.routes r on r.id = rs.route_id
        where rs.stop_id = s.id
      ),
      '{}'::text[]
    ) as modes,
    (
      select count(distinct rs.route_id)
      from public.route_stops rs
      where rs.stop_id = s.id
    )::integer as route_count,
    coalesce(
      (
        select r.colour
        from public.route_stops rs
        join public.routes r on r.id = rs.route_id
        where rs.stop_id = s.id
        order by (r.mode <> 'bus') desc, r.id
        limit 1
      ),
      '#006CFF'
    ) as colour
  from public.stops s;
$$;

revoke all on function public.map_stops() from public;
grant execute on function public.map_stops() to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Routing: compact timetable per service date
-- ---------------------------------------------------------------------------
-- One row per (service date, trip). stop_times is a compact JSON array of
-- [stop_id, arrival_s, departure_s]. Frequencies are returned separately so
-- the routing service can expand them without inventing departures.
create or replace function public.planner_trips(p_dates date[])
returns table (
  service_date date,
  trip_id text,
  route_id text,
  direction_id integer,
  headsign text,
  stops jsonb,
  frequencies jsonb
)
language sql
stable
security invoker
set search_path = public
as $$
  with dates as (
    select distinct unnest(p_dates) as d
  ),
  active as (
    select d.d as service_date, c.service_id
    from dates d
    join public.calendars c on
      case extract(dow from d.d)::int
        when 0 then c.sun
        when 1 then c.mon
        when 2 then c.tue
        when 3 then c.wed
        when 4 then c.thu
        when 5 then c.fri
        else c.sat
      end = 1
      and (c.start_date is null or d.d >= c.start_date)
      and (c.end_date is null or d.d <= c.end_date)
      and not exists (
        select 1 from public.calendar_dates cd
        where cd.service_id = c.service_id
          and cd.date = d.d
          and cd.exception_type = 2
      )
    union
    select d.d, cd.service_id
    from dates d
    join public.calendar_dates cd
      on cd.date = d.d and cd.exception_type = 1
  )
  select
    a.service_date,
    t.id,
    t.route_id,
    t.direction_id,
    t.headsign,
    jsonb_agg(
      jsonb_build_array(st.stop_id, st.arrival_s, st.departure_s)
      order by st.seq
    ) as stops,
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_array(f.start_s, f.end_s, f.headway_s)
          order by f.start_s
        )
        from public.frequencies f
        where f.trip_id = t.id
      ),
      '[]'::jsonb
    ) as frequencies
  from active a
  join public.trips t on t.service_id = a.service_id
  join public.stop_times st on st.trip_id = t.id
  group by a.service_date, t.id, t.route_id, t.direction_id, t.headsign
  having count(*) >= 2;
$$;

revoke all on function public.planner_trips(date[]) from public;
grant execute on function public.planner_trips(date[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Route schedule: operating days and service span
-- ---------------------------------------------------------------------------
create or replace function public.route_schedule(p_route_id text)
returns table (
  direction_id integer,
  headsign text,
  trip_count integer,
  first_departure text,
  last_departure text,
  days text,
  frequency_based boolean
)
language sql
stable
security invoker
set search_path = public
as $$
  with route_trips as (
    select
      t.id,
      t.direction_id,
      coalesce(t.headsign, r.long_name) as headsign,
      t.service_id,
      exists (select 1 from public.frequencies f where f.trip_id = t.id) as frequency_based,
      (
        select min(st.departure_s) from public.stop_times st where st.trip_id = t.id
      ) as first_s,
      (
        select max(st.departure_s) from public.stop_times st where st.trip_id = t.id
      ) as last_s
    from public.trips t
    join public.routes r on r.id = t.route_id
    where t.route_id = p_route_id
  )
  select
    rt.direction_id,
    max(rt.headsign),
    count(*)::integer,
    to_char((min(rt.first_s) || ' seconds')::interval, 'HH24:MI'),
    to_char((max(rt.last_s) || ' seconds')::interval, 'HH24:MI'),
    (
      select string_agg(day, ',' order by ord)
      from (
        select d.day, d.ord
        from (
          select distinct c.service_id, c.mon, c.tue, c.wed, c.thu, c.fri, c.sat, c.sun
          from public.calendars c
          where c.service_id in (select service_id from route_trips)
        ) c
        cross join lateral (values
          ('mon', 1, c.mon), ('tue', 2, c.tue), ('wed', 3, c.wed),
          ('thu', 4, c.thu), ('fri', 5, c.fri), ('sat', 6, c.sat),
          ('sun', 7, c.sun)
        ) as d(day, ord, active)
        where d.active = 1
      ) days
    ) as days,
    bool_or(rt.frequency_based) as frequency_based
  from route_trips rt
  group by rt.direction_id
  order by rt.direction_id;
$$;

revoke all on function public.route_schedule(text) from public;
grant execute on function public.route_schedule(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Ingestion attempt log
-- ---------------------------------------------------------------------------
create table if not exists public.ingestion_runs (
  id            bigint generated always as identity primary key,
  kind          text not null check (kind in ('static','realtime')),
  operator_id   text not null,
  status        text not null check (status in ('success','skipped','failed')),
  started_at    timestamptz not null default now(),
  finished_at   timestamptz,
  duration_ms   integer,
  item_count    integer,
  message       text
);
create index if not exists ingestion_runs_recent_idx
  on public.ingestion_runs(started_at desc);

alter table public.ingestion_runs enable row level security;

drop policy if exists "public read ingestion runs" on public.ingestion_runs;
create policy "public read ingestion runs" on public.ingestion_runs
  for select to anon, authenticated using (true);

grant select on table public.ingestion_runs to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Scheduled departures including the previous service day after midnight
-- ---------------------------------------------------------------------------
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
      (ts::date - 1) as previous_date,
      extract(dow from ts)::int as dow,
      extract(epoch from (ts - ts::date))::int as secs
    from local_now
  ),
  active_today as (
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
  active_yesterday as (
    select c.service_id
    from public.calendars c, params p
    where case extract(dow from p.previous_date)::int
            when 0 then c.sun
            when 1 then c.mon
            when 2 then c.tue
            when 3 then c.wed
            when 4 then c.thu
            when 5 then c.fri
            else c.sat
          end = 1
      and (c.start_date is null or p.previous_date >= c.start_date)
      and (c.end_date is null or p.previous_date <= c.end_date)
      and not exists (
        select 1 from public.calendar_dates cd
        where cd.service_id = c.service_id
          and cd.date = p.previous_date
          and cd.exception_type = 2
      )
    union
    select cd.service_id
    from public.calendar_dates cd, params p
    where cd.date = p.previous_date
      and cd.exception_type = 1
  ),
  trip_first as (
    select trip_id, min(departure_s) as first_s
    from public.stop_times
    group by trip_id
  ),
  scheduled as (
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
      and t.service_id in (select service_id from active_today)
      and not exists (select 1 from public.frequencies f where f.trip_id = t.id)

    union all

    select
      t.id,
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
      ),
      ((p.service_date::timestamp + make_interval(
          secs => departure.s + st.departure_s - tf.first_s
        )) at time zone 'Asia/Kuala_Lumpur'),
      departure.s + st.departure_s - tf.first_s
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
      and t.service_id in (select service_id from active_today)

    union all

    -- Yesterday's service continuing after midnight (GTFS times > 24:00).
    select
      st.trip_id,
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
      ),
      ((p.service_date::timestamp + make_interval(secs => st.departure_s - 86400))
        at time zone 'Asia/Kuala_Lumpur'),
      st.departure_s
    from public.stop_times st
    join public.trips t on t.id = st.trip_id
    join public.routes r on r.id = t.route_id
    join public.operators o on o.id = r.operator_id
    cross join params p
    where st.stop_id = p_stop_id
      and st.departure_s >= 86400 + p.secs
      and st.departure_s <= 86400 + p.secs + 7200
      and t.service_id in (select service_id from active_yesterday)
      and not exists (select 1 from public.frequencies f where f.trip_id = t.id)
  )
  select *
  from scheduled
  order by expected_at
  limit least(greatest(p_limit, 1), 50);
$$;

revoke all on function public.stop_scheduled_arrivals(text, timestamptz, integer) from public;
grant execute on function public.stop_scheduled_arrivals(text, timestamptz, integer) to anon, authenticated;
