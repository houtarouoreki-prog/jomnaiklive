-- Map queries run on first paint across the whole nationwide network, so they
-- must avoid per-stop correlated subqueries and per-shape counting.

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
$$;

alter function public.map_stops() set statement_timeout = '60s';
revoke all on function public.map_stops() from public;
grant execute on function public.map_stops() to anon, authenticated;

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
  with chosen as (
    select distinct on (t.route_id) t.route_id, t.shape_id
    from public.trips t
    where t.shape_id is not null
      and (p_operator is null or t.operator_id = p_operator)
      and exists (select 1 from public.shapes s where s.shape_id = t.shape_id)
    order by
      t.route_id,
      (select count(*) from public.stop_times st where st.trip_id = t.id) desc,
      t.id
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
        0.0003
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

alter function public.map_stops_json() set statement_timeout = '60s';
revoke all on function public.map_stops_json() from public;
grant execute on function public.map_stops_json() to anon, authenticated;
