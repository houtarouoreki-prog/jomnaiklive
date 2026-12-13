-- The nationwide network has grown from ~90k to several hundred thousand shape
-- points. The original per-route correlated subquery exceeded PostgREST's
-- statement timeout. Pick each route's longest shape in one pass and allow a
-- longer budget; the frontend caches the result for five minutes.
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
  with trip_shapes as (
    select t.route_id, t.shape_id, count(*) as points
    from public.trips t
    join public.shapes s on s.shape_id = t.shape_id
    where p_operator is null or t.operator_id = p_operator
    group by t.route_id, t.shape_id
  ),
  chosen as (
    select distinct on (route_id) route_id, shape_id
    from trip_shapes
    order by route_id, points desc, shape_id
  )
  select
    r.id,
    r.operator_id,
    r.short_name,
    r.long_name,
    r.mode,
    r.colour,
    st_asgeojson(
      st_simplifypreservetopology(
        st_makeline(array_agg(st_setsrid(st_makepoint(s.lon, s.lat), 4326) order by s.seq)),
        0.00025
      )
    )::jsonb as geojson
  from chosen c
  join public.routes r on r.id = c.route_id
  join public.shapes s on s.shape_id = c.shape_id
  group by r.id, r.operator_id, r.short_name, r.long_name, r.mode, r.colour
  having count(*) >= 2;
$$;

alter function public.map_route_shapes(text) set statement_timeout = '90s';
revoke all on function public.map_route_shapes(text) from public;
grant execute on function public.map_route_shapes(text) to anon, authenticated;
