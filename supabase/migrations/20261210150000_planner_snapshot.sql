-- One-request timetable snapshot for the routing service.
-- PostgREST's 1000-row cap forced dozens of round trips when loading every
-- trip for a date. Returning one compact JSON array makes the cold planner
-- load a single query while keeping the same published GTFS rows.
create or replace function public.planner_snapshot(p_dates date[])
returns jsonb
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
    join public.calendar_dates cd on cd.date = d.d and cd.exception_type = 1
  ),
  trips as (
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
          select jsonb_agg(jsonb_build_array(f.start_s, f.end_s, f.headway_s) order by f.start_s)
          from public.frequencies f
          where f.trip_id = t.id
        ),
        '[]'::jsonb
      ) as frequencies
    from active a
    join public.trips t on t.service_id = a.service_id
    join public.stop_times st on st.trip_id = t.id
    group by a.service_date, t.id, t.route_id, t.direction_id, t.headsign
    having count(*) >= 2
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_array(
        service_date, id, route_id, direction_id, headsign, stops, frequencies
      )
      order by service_date, id
    ),
    '[]'::jsonb
  )
  from trips;
$$;

alter function public.planner_snapshot(date[]) set statement_timeout = '120s';
revoke all on function public.planner_snapshot(date[]) from public;
grant execute on function public.planner_snapshot(date[]) to anon, authenticated;
