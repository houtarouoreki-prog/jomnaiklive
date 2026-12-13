-- Larger feeds (Rapid Bus KL, Rapid Penang, MRT feeder) promote more than
-- 200k stop_times in one transaction. PostgREST's default statement timeout
-- aborted those promotions, leaving the previous published dataset intact.
-- Give the atomic promote/discard functions enough time without weakening any
-- validation: a failed run still rolls back completely.
alter function public.promote_static_feed(uuid, text, text, jsonb, timestamptz)
  set statement_timeout = '180s';
alter function public.discard_static_feed(uuid)
  set statement_timeout = '60s';
alter function public.planner_trips(date[])
  set statement_timeout = '60s';

-- Frequency-based trips publish one template trip plus a service window. The
-- first/last service time must come from frequencies.txt, not the template.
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
      coalesce(
        (select min(f.start_s) from public.frequencies f where f.trip_id = t.id),
        (select min(st.departure_s) from public.stop_times st where st.trip_id = t.id)
      ) as first_s,
      coalesce(
        (select max(f.end_s) from public.frequencies f where f.trip_id = t.id),
        (select max(st.departure_s) from public.stop_times st where st.trip_id = t.id)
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
