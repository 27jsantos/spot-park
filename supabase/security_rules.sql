-- Park Aura: stricter rules for what a signed-in person can write. Safe to run more than once. Deletes nothing.
-- The guards only look at people using the app or website. The server (payments, cancellations, Lot Box) is not affected.

-- 1) Bookings: a person can only ASK for a long-term stay. Only the server marks a booking paid.
create or replace function public.guard_reservation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s record; me uuid := auth.uid();
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') then return case when tg_op = 'DELETE' then old else new end; end if;
  if tg_op = 'DELETE' then
    if old.status = 'paid' then raise exception 'A paid booking has to be cancelled, not deleted'; end if;
    return old;
  end if;
  if tg_op = 'INSERT' then
    select * into s from public.spaces where id = new.space_id;
    if s.id is null or s.owner_id is null then raise exception 'Space not found'; end if;
    if s.owner_id = me then raise exception 'You can''t book your own space'; end if;
    if new.start_date is null or new.end_date is null or new.end_date < new.start_date or coalesce(s.daily_price, 0) <= 0 then
      raise exception 'Pick a start and end date';
    end if;
    new.user_id := me;
    new.user_email := auth.jwt() ->> 'email';
    new.owner_id := s.owner_id;
    new.owner_email := null;
    new.space_name := s.name;
    new.price := round((new.end_date - new.start_date + 1) * s.daily_price);
    new.booking_type := 'long_term';
    new.status := 'pending';
    new.payment_intent_id := null;
    new.start_time := null;
    new.hours := null;
    new.created_at := now();
    return new;
  end if;
  -- UPDATE: the host answers a waiting request, and nothing else changes.
  if old.status is distinct from 'pending' or new.status not in ('confirmed', 'declined') or new.status is null
     or (to_jsonb(new) - 'status') is distinct from (to_jsonb(old) - 'status') then
    raise exception 'Only a waiting request can be approved or declined';
  end if;
  return new;
end $$;
drop trigger if exists guard_reservation on public.reservations;
create trigger guard_reservation before insert or update or delete on public.reservations
  for each row execute function public.guard_reservation();

-- 2) Messages: only between a listing's host and a driver, never to someone who blocked you.
create or replace function public.guard_message() returns trigger
language plpgsql security definer set search_path = '' as $$
declare host uuid; me uuid := auth.uid();
begin
  if coalesce(auth.role(), '') not in ('anon', 'authenticated') then return new; end if;
  select owner_id into host from public.spaces where id = new.space_id;
  if host is null or new.driver_id is null or new.driver_id = host
     or not ((me = new.driver_id and new.recipient_id = host) or (me = host and new.recipient_id = new.driver_id)) then
    raise exception 'You can only message about a listing';
  end if;
  if me = host and not exists (select 1 from public.messages m where m.space_id = new.space_id and m.driver_id = new.driver_id)
     and not exists (select 1 from public.reservations r where r.space_id = new.space_id and r.user_id = new.driver_id) then
    raise exception 'You can only answer drivers who booked or wrote to you';
  end if;
  if exists (select 1 from public.blocked_users b where b.blocker_id = new.recipient_id and b.blocked_id = me)
     or exists (select 1 from public.blocks b where b.blocker_id = new.recipient_id and b.blocked_id = me) then
    raise exception 'This person can''t get messages from you';
  end if;
  if length(coalesce(new.body, '')) not between 1 and 5000 then raise exception 'That message is empty or too long'; end if;
  if me = new.driver_id then new.driver_email := auth.jwt() ->> 'email';
  else new.driver_email := (select m.driver_email from public.messages m where m.space_id = new.space_id and m.driver_id = new.driver_id and m.driver_email is not null order by m.id desc limit 1);
  end if;
  new.sender_id := me;
  new.read_at := null;
  new.created_at := now();
  return new;
end $$;
drop trigger if exists guard_message on public.messages;
create trigger guard_message before insert on public.messages
  for each row execute function public.guard_message();
revoke all on function public.guard_reservation(), public.guard_message() from public, anon, authenticated;

-- 3) Listing photos: log in first, only photos, 15 MB at most, and the file name starts with your own account number
--    (the app and the website already name them that way).
drop policy if exists "Anyone can upload photos 12zho2w_0" on storage.objects;
drop policy if exists "space photo add own" on storage.objects;
create policy "space photo add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'space-photos' and name like auth.uid()::text || '-%');
update storage.buckets set file_size_limit = 15728640, allowed_mime_types = array['image/*'] where id = 'space-photos';

-- 4) Camera alerts: the email server gets only the alert's number and sends each one once.
alter table public.lot_alerts add column if not exists emailed_at timestamptz;
create or replace function public.check_lot_cameras() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare r record; last_kind text; newest timestamptz; say text; n bigint;
begin
  for r in select p.id from public.parking_lots p where p.update_mode = 'camera' loop
    select max(updated_at) into newest from public.lot_live where lot_id = r.id::text or lot_id like r.id::text || ':%';
    continue when newest is null;
    select kind into last_kind from public.lot_alerts where lot_id = r.id order by at desc limit 1;
    say := case when newest < now() - interval '5 minutes' and coalesce(last_kind, 'camera_back') <> 'camera_down' then 'camera_down'
                when newest >= now() - interval '5 minutes' and last_kind = 'camera_down' then 'camera_back' end;
    continue when say is null;
    insert into public.lot_alerts (lot_id, kind) values (r.id, say) returning id into n;
    perform net.http_post(url := 'https://ppywqlxnjiiufxjhxjah.supabase.co/functions/v1/send-notification', body := jsonb_build_object('alert_id', n));
  end loop;
end $$;
revoke all on function public.check_lot_cameras() from public, anon, authenticated;

select 'security rules ready' as result;
