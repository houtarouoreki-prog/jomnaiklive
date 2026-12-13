-- Frontend read/realtime support.
--
-- 1. Enable Supabase Realtime for the tables the browser subscribes to.
--    Realtime respects the existing SELECT RLS policies.
-- 2. Expose a stable stop sequence for a route (route_stops has no seq column).
-- 3. Expose scheduled departures for a stop, filtered to services running today
--    in Asia/Kuala_Lumpur. These are timetable times, never live predictions.

-- ---------------------------------------------------------------------------
-- Realtime publication (idempotent)
-- ---------------------------------------------------------------------------
do $$
declare
  target text;
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    return;
  end if;

  foreach target in array array['live_vehicles', 'feed_status'] loop
    if not exists (
      select 1
      from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public'
        and tablename = target
    ) then
      execute format('alter publication supabase_realtime add table public.%I', target);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Ordered stops for a route
-- ---------------------------------------------------------------------------
-- route_stops stores the membership of stops but not their order. The sequence
-- comes from the stop_times of the trip that serves the most stops on the
-- route (usually the full-length working), which is the best available
-- representation without inventing ordering.
create or replace function public.route_stops_ordered(
  p_route_id text,
  p_direction_id integer default null
)
returns table (
  stop_id text,
  name text,
  lat double precision,
  lon double precision,
  seq integer,
  direction_id integer
)
language sql
stable
security invoker
set search_path = public
as $$
  with picked as (
    select t.id, t.direction_id
    from public.trips t
    where t.route_id = p_route_id
      and (p_direction_id is null or t.direction_id = p_direction_id)
    order by (
      select count(*) from public.stop_times st where st.trip_id = t.id
    ) desc, t.id
    limit 1
  )
  select
    st.stop_id,
    s.name,
    s.lat,
    s.lon,
    st.seq,
    picked.direction_id
  from picked
  join public.stop_times st on st.trip_id = picked.id
  join public.stops s on s.id = st.stop_id
  order by st.seq;
$$;

revoke all on function public.route_stops_ordered(text, integer) from public;
grant execute on function public.route_stops_ordered(text, integer) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Scheduled departures at a stop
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
  )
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
      select s2.name
      from public.stop_times st2
      join public.stops s2 on s2.id = st2.stop_id
      where st2.trip_id = t.id
      order by st2.seq desc
      limit 1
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
  order by st.departure_s
  limit least(greatest(p_limit, 1), 50);
$$;

revoke all on function public.stop_scheduled_arrivals(text, timestamptz, integer) from public;
grant execute on function public.stop_scheduled_arrivals(text, timestamptz, integer) to anon, authenticated;
