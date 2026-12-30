-- Admin-only export through the Supabase SQL editor/CLI. Contains no user IDs,
-- meeting coordinates, names, phone numbers, messages, prices, or route geometry.
-- Labels mean driver acceptance, not passenger satisfaction or trip safety.
with outcomes as (
 select ride,created,status,match_estimate m from public.bookings
 where status in ('approved','declined') and match_estimate->>'matchingPolicy'='distance-v2'
), labelled as (
 select dense_rank() over(order by ride)::text as "group",
 to_char(to_timestamp(created/1000.0) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as at,
 (m->>'detourMetres')::float8/1000 as "detourKm",
 (m->>'pickupAccessMetres')::float8/1000 as "pickupAccessKm",
 (m->>'dropoffAccessMetres')::float8/1000 as "dropoffAccessKm",
 (m->>'pickupAlongRouteMetres')::float8/1000 as "pickupAlongRouteKm",
 case when status='approved' then 1 else 0 end as accepted
 from outcomes
)
select * from labelled order by at;
