-- Admin-only export through the Supabase SQL editor/CLI. Contains no user IDs,
-- meeting coordinates, names, phone numbers, messages, prices, or route geometry.
-- Labels mean driver acceptance, not passenger satisfaction or trip safety.
with outcomes as (
 select ride,created,status,match_estimate m from public.bookings
 where status in ('approved','declined') and match_estimate is not null
), labelled as (
 select dense_rank() over(order by ride)::text as "group",
 to_char(to_timestamp(created/1000.0) at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') as at,
 (m->>'detourSeconds')::float8/60 as "detourMinutes",
 (m->>'pickupDistanceMetres')::float8/1000 as "pickupOffsetKm",
 (m->>'dropoffDistanceMetres')::float8/1000 as "dropoffOffsetKm",
 extract(epoch from ((m->>'dropoffAt')::timestamptz-(m->>'pickupAt')::timestamptz))/60 as "journeyMinutes",
 case when status='approved' then 1 else 0 end as accepted
 from outcomes
)
select * from labelled order by at;
