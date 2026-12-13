-- The nationwide map is read on every first paint and only changes when an
-- operator's static feed is promoted. Materialised views make both map RPCs
-- index reads instead of several-second aggregations over every shape point.
create materialized view if not exists public.route_map_geometry as
with trip_shapes as (
  select t.route_id, t.shape_id, count(*) as points
  from public.trips t
  join public.shapes s on s.shape_id = t.shape_id
  group by t.route_id, t.shape_id
),
chosen as (
  select distinct on (route_id) route_id, shape_id
  from trip_shapes
  order by route_id, points desc, shape_id
)
select
  r.id as route_id,
  r.operator_id,
  r.short_name,
  r.long_name,
  r.mode,
  r.colour,
  st_simplifypreservetopology(
    st_makeline(array_agg(st_setsrid(st_makepoint(s.lon, s.lat), 4326) order by s.seq)),
    0.0003
  ) as geom
from chosen c
join public.routes r on r.id = c.route_id
join public.shapes s on s.shape_id = c.shape_id
group by r.id, r.operator_id, r.short_name, r.long_name, r.mode, r.colour
having count(*) >= 2;

create unique index if not exists route_map_geometry_route_idx
  on public.route_map_geometry(route_id);

create materialized view if not exists public.map_stop_points as
select
  s.id,
  s.name,
  s.lat,
  s.lon,
  s.operator_id,
  coalesce(array_agg(distinct r.mode) filter (where r.id is not null), '{}'::text[]) as modes,
  count(distinct rs.route_id)::integer as route_count,
  coalesce(
    (array_agg(r.colour order by (r.mode <> 'bus') desc, r.id))[1],
    '#006CFF'
  ) as colour
from public.stops s
left join public.route_stops rs on rs.stop_id = s.id
left join public.routes r on r.id = rs.route_id
group by s.id, s.name, s.lat, s.lon, s.operator_id;

create unique index if not exists map_stop_points_id_idx on public.map_stop_points(id);

grant select on public.route_map_geometry, public.map_stop_points to anon, authenticated;

create or replace function public.refresh_map_cache()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  refresh materialized view public.route_map_geometry;
  refresh materialized view public.map_stop_points;
end;
$$;

revoke all on function public.refresh_map_cache() from public, anon, authenticated;
grant execute on function public.refresh_map_cache() to service_role;

-- Refresh automatically after any static promotion (operators.last_static_refresh
-- is only updated by a successful promote_static_feed call).
create or replace function public.refresh_map_cache_on_static()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.last_static_refresh is distinct from old.last_static_refresh then
    perform public.refresh_map_cache();
  end if;
  return new;
end;
$$;

drop trigger if exists operators_refresh_map_cache on public.operators;
create trigger operators_refresh_map_cache
  after update of last_static_refresh on public.operators
  for each row execute function public.refresh_map_cache_on_static();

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
    id, name, lat, lon, operator_id, modes, route_count, colour
  from public.map_stop_points;
$$;

alter function public.map_stops() set statement_timeout = '30s';
revoke all on function public.map_stops() from public;
grant execute on function public.map_stops() to anon, authenticated;

create or replace function public.map_stops_json()
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_array(id, name, lat, lon, operator_id, modes, route_count, colour)
      order by id
    ),
    '[]'::jsonb
  )
  from public.map_stops();
$$;

alter function public.map_stops_json() set statement_timeout = '30s';
revoke all on function public.map_stops_json() from public;
grant execute on function public.map_stops_json() to anon, authenticated;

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
  select
    route_id,
    operator_id,
    short_name,
    long_name,
    mode,
    colour,
    st_asgeojson(geom)::jsonb
  from public.route_map_geometry
  where p_operator is null or operator_id = p_operator;
$$;

alter function public.map_route_shapes(text) set statement_timeout = '30s';
revoke all on function public.map_route_shapes(text) from public;
grant execute on function public.map_route_shapes(text) to anon, authenticated;

-- Populate immediately (the migration runs after the feeds are present).
refresh materialized view public.route_map_geometry;
refresh materialized view public.map_stop_points;
