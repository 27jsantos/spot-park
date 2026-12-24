-- Owner Reports: one row per lot per hour, added up inside the database (fast, even for a month).
-- Uses the normal lot_stats rules, so owners only get their own lots.
create or replace function public.lot_report_hours(p_lots text[], p_since timestamptz)
returns table (lot_id text, hr timestamptz, n int, first_in int, last_in int, first_pass int, last_pass int,
               max_full numeric, avg_full numeric, avg_stay numeric)
language sql stable security invoker set search_path = public as $$
  select s.lot_id, date_trunc('hour', s.at) as hr, count(*)::int,
    (array_agg(s.cars_in order by s.at))[1], (array_agg(s.cars_in order by s.at desc))[1],
    (array_agg(s.passing_cars order by s.at))[1], (array_agg(s.passing_cars order by s.at desc))[1],
    max(case when coalesce(s.open_spots,0) + coalesce(s.taken_spots,0) > 0 then s.taken_spots::numeric / (s.open_spots + s.taken_spots) end),
    avg(case when coalesce(s.open_spots,0) + coalesce(s.taken_spots,0) > 0 then s.taken_spots::numeric / (s.open_spots + s.taken_spots) end),
    avg(s.avg_stay_min)
  from public.lot_stats s
  where s.lot_id = any(p_lots) and s.at >= p_since and coalesce(s.open_spots, 0) >= 0
  group by 1, 2 order by 2;
$$;
grant execute on function public.lot_report_hours(text[], timestamptz) to authenticated;

-- ===================== Camera-down alerts =====================
-- Every minute: if a lot's camera hasn't sent anything for 5 minutes, email the lot owner once.
-- When it comes back, email "back online". Uses the existing send-notification email function.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

create table if not exists public.lot_alerts (
  id bigserial primary key,
  lot_id bigint not null,
  kind text not null,          -- 'camera_down' or 'camera_back'
  at timestamptz default now()
);
alter table public.lot_alerts enable row level security;
drop policy if exists "lot alerts owner read" on public.lot_alerts;
create policy "lot alerts owner read" on public.lot_alerts for select to authenticated using (
  exists (select 1 from public.parking_lots p where p.id = lot_alerts.lot_id and p.owner_id = auth.uid())
);

create or replace function public.check_lot_cameras() returns void
language plpgsql security definer set search_path = public, extensions as $$
declare r record; last_kind text; newest timestamptz; mail text; fn text := 'https://ppywqlxnjiiufxjhxjah.supabase.co/functions/v1/send-notification';
begin
  for r in select p.id, p.name, p.owner_id from public.parking_lots p where p.update_mode = 'camera' loop
    select max(updated_at) into newest from public.lot_live where lot_id = r.id::text or lot_id like r.id::text || ':%';
    continue when newest is null;
    select kind into last_kind from public.lot_alerts where lot_id = r.id order by at desc limit 1;
    select email into mail from auth.users where id = r.owner_id;
    if newest < now() - interval '5 minutes' and coalesce(last_kind, 'camera_back') <> 'camera_down' then
      insert into public.lot_alerts (lot_id, kind) values (r.id, 'camera_down');
      if mail is not null then
        perform net.http_post(url := fn, body := jsonb_build_object('email', mail,
          'subject', 'Park Aura: camera down at ' || r.name,
          'message', 'The camera at ' || r.name || ' stopped sending at ' || to_char(newest at time zone 'America/New_York', 'Mon DD, HH12:MI AM') ||
                     ' (New York time). Check that the Lot Box and camera are on and online. Drivers see "Offline" for this lot until it is back.'));
      end if;
    elsif newest >= now() - interval '5 minutes' and last_kind = 'camera_down' then
      insert into public.lot_alerts (lot_id, kind) values (r.id, 'camera_back');
      if mail is not null then
        perform net.http_post(url := fn, body := jsonb_build_object('email', mail,
          'subject', 'Park Aura: camera back online at ' || r.name,
          'message', 'The camera at ' || r.name || ' is sending again. Live counts are back on in the app.'));
      end if;
    end if;
  end loop;
end $$;

select cron.unschedule(jobid) from cron.job where jobname = 'park-aura-camera-check';
select cron.schedule('park-aura-camera-check', '* * * * *', 'select public.check_lot_cameras()');
