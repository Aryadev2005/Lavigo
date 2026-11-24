-- 010: Guest booking. Customers no longer need an account to book: create_hold_v3 now accepts
-- p_user = null (the booking simply isn't linked to an account). Everything else is unchanged:
-- dates of birth, child pricing, the adult rule, seat locking and the per-phone hold limits.
-- Run once in Supabase: SQL Editor -> paste -> Run. Safe to run more than once. Needs 008 first.
-- The website works before this is run too (it falls back to create_hold_v2 for guests).

create or replace function create_hold_v3(
  p_departure uuid, p_user uuid, p_phone text, p_email text, p_passengers jsonb,
  p_ticket_by text, p_from_city text, p_hold_minutes int default 1440,
  p_child_max_age int default 11, p_child_factor numeric default 0.6
) returns bookings language plpgsql security definer set search_path = public as $$
declare b bookings%rowtype; d departures%rowtype; e jsonb; dob date; a int; adults int := 0; total numeric := 0;
begin
  if p_passengers is null or jsonb_typeof(p_passengers) <> 'array' then raise exception 'bad_travellers'; end if;
  select * into d from departures where id = p_departure;
  if not found then raise exception 'departure_not_found'; end if;

  for e in select * from jsonb_array_elements(p_passengers) loop
    if coalesce(e->>'dob','') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'bad_dob'; end if;
    begin dob := (e->>'dob')::date; exception when others then raise exception 'bad_dob'; end;
    if dob > current_date then raise exception 'bad_dob'; end if;
    a := age_on(dob, d.depart_date);
    if a > 110 then raise exception 'bad_dob'; end if;
    if a > p_child_max_age then adults := adults + 1; total := total + d.price;
    else total := total + d.price * p_child_factor; end if;
  end loop;
  if adults = 0 then raise exception 'adult_required'; end if;

  select * into b from create_hold_v2(p_departure, p_phone, p_email, p_passengers, p_ticket_by, p_from_city, p_hold_minutes);
  update bookings set
    user_id = p_user,
    passengers = clean_passengers(p_passengers),
    amount_total = round(total),
    amount_advance = round(round(total) * 0.25)
  where id = b.id returning * into b;
  return b;
end $$;
revoke all on function create_hold_v3(uuid,uuid,text,text,jsonb,text,text,int,int,numeric) from public, anon, authenticated;
grant execute on function create_hold_v3(uuid,uuid,text,text,jsonb,text,text,int,int,numeric) to service_role;

-- ───────────── abuse guard for guest bookings ─────────────
-- A hashed (never raw) IP address on each website booking, so one connection can't block lots of
-- seats with made-up phone numbers. The limits themselves live in lib/config.ts.
alter table bookings add column if not exists client_ip_hash text;
create index if not exists bookings_ip_hold_idx on bookings(client_ip_hash, status) where client_ip_hash is not null;
