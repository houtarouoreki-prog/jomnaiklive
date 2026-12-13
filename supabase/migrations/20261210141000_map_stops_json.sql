-- One round trip for every map stop. PostgREST caps result sets at 1000 rows;
-- the nationwide network has several thousand stops, so returning one JSON
-- array avoids ten sequential paginated requests on first paint.
create or replace function public.map_stops_json()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_array(
        id, name, lat, lon, operator_id, modes, route_count, colour
      )
      order by id
    ),
    '[]'::jsonb
  )
  from public.map_stops();
$$;

alter function public.map_stops_json() set statement_timeout = '60s';
revoke all on function public.map_stops_json() from public;
grant execute on function public.map_stops_json() to anon, authenticated;
