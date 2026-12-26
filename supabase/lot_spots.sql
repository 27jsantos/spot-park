-- New lots: the AI scan and the spots the owner approved. Adds two tables and one private photo folder.
-- Nothing that exists is changed. Safe to run more than once.

-- 1) Scans: the owner sends a photo, the Lot Box answers with the spots it found.
create table if not exists public.lot_scans (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  photo_path text not null,
  status text not null default 'asked' check (status in ('asked', 'done', 'failed')),
  found jsonb,                                   -- [{"box": [x1, y1, x2, y2] as parts of the photo 0 to 1, "taken": true, "sure": true}]
  asked_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists lot_scans_waiting on public.lot_scans (status, id);
alter table public.lot_scans enable row level security;

-- At most 20 scans an hour for each person, so nobody can flood the Lot Box.
create or replace function public.lot_scans_left() returns boolean
language sql stable security definer set search_path = '' as $$
  select count(*) < 20 from public.lot_scans where owner_id = auth.uid() and asked_at > now() - interval '1 hour';
$$;
revoke all on function public.lot_scans_left() from public, anon;
grant execute on function public.lot_scans_left() to authenticated;

drop policy if exists "lot scans owner read" on public.lot_scans;
create policy "lot scans owner read" on public.lot_scans for select to authenticated using (owner_id = auth.uid());
drop policy if exists "lot scans owner ask" on public.lot_scans;
create policy "lot scans owner ask" on public.lot_scans for insert to authenticated with check (
  owner_id = auth.uid() and status = 'asked' and found is null and done_at is null
  and photo_path like auth.uid()::text || '/%' and photo_path not like '%..%' and public.lot_scans_left());

-- 2) The spots the owner approved for a lot. Only the owner can see or change them.
create table if not exists public.lot_spots (
  lot_id bigint not null references public.parking_lots(id) on delete cascade,
  cam_order int not null default 1,
  typed_total int check (typed_total between 1 and 5000),
  spots jsonb not null default '[]',             -- [{"name": "1", "box": [x1, y1, x2, y2]}]
  updated_at timestamptz not null default now(),
  primary key (lot_id, cam_order)
);
alter table public.lot_spots enable row level security;
drop policy if exists "lot spots owner all" on public.lot_spots;
create policy "lot spots owner all" on public.lot_spots for all to authenticated
  using (exists (select 1 from public.parking_lots p where p.id = lot_spots.lot_id and p.owner_id = auth.uid()))
  with check (exists (select 1 from public.parking_lots p where p.id = lot_spots.lot_id and p.owner_id = auth.uid()));

-- 3) Private folder for scan photos. Each person can only add to their own folder. The Lot Box deletes them after the scan.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('lot-scan-photos', 'lot-scan-photos', false, 15728640, array['image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do nothing;
drop policy if exists "lot scan photo add" on storage.objects;
create policy "lot scan photo add" on storage.objects for insert to authenticated
  with check (bucket_id = 'lot-scan-photos' and (storage.foldername(name))[1] = auth.uid()::text);
select 'lot scan ready' as result;
