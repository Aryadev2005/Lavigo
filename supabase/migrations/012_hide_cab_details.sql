-- 012: Keep the cab and driver details private. The website reads dates through the departures_public
-- view, which never had the cab. But the departures table itself could still be read with the site's
-- public key, including the cab column (driver's name and phone). This takes that column away from
-- the public roles. Confirmed travellers still see their cab on their booking page (that page is
-- read on the server with the secret key). Run once in Supabase: SQL Editor -> paste -> Run.
-- Safe to run more than once.

revoke select on departures from anon, authenticated;
grant select (id, trip_id, depart_date, price, seats_total, status, created_at) on departures to anon, authenticated;
do $$ begin
  -- columns added by later migrations, if this database has them
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'departures' and column_name = 'start_city') then
    execute 'grant select (start_city) on departures to anon, authenticated'; end if;
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'departures' and column_name = 'itinerary') then
    execute 'grant select (itinerary) on departures to anon, authenticated'; end if;
end $$;
