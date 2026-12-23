-- 011: A day-by-day plan for each departure. The owner can give every date its own plan in /admin
-- (where the group goes each day, the hotel, meals, travel and photos with captions).
-- An empty plan ([]) means "use the trip's usual day-by-day plan", so existing dates don't change.
-- Run once in Supabase: SQL Editor -> paste -> Run. Safe to run more than once. Needs 005 first.
-- The website works before this is run too; the admin panel says the update is needed.

-- [{title, description, stay, meals, travel, highlights: [], images: [{src, caption}]}, ...]
alter table departures add column if not exists itinerary jsonb not null default '[]';

-- The website reads departures through this view (new columns go at the end).
-- The cab and driver stay out of it on purpose: only confirmed travellers see those.
create or replace view departures_public as
select d.id, d.trip_id, d.depart_date, d.price, d.seats_total, d.status,
       greatest(d.seats_total - seats_taken(d.id), 0) as seats_left,
       d.start_city,
       d.itinerary
from departures d
join trips t on t.id = d.trip_id and t.published;
grant select on departures_public to anon, authenticated;

-- let the API notice the new column straight away
notify pgrst, 'reload schema';
