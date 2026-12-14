-- Park Aura: tables for the Lot Box camera system.
-- lot_live  = the newest scan for each lot (what the Live Lot View shows drivers)
-- lot_stats = a row every 5 minutes (for the Owner Dashboard)
-- lot-cams  = storage folder for the newest camera photo of each lot

create table if not exists public.lot_live (
  lot_id text primary key,
  open_spots int,
  taken_spots int,
  width int,
  height int,
  boxes jsonb,
  image_path text,
  cars_in int default 0,
  cars_out int default 0,
  avg_stay_min numeric,
  updated_at timestamptz default now()
);

-- Several cameras per lot: camera 1 of lot 5 is "5", camera 2 is "5:2", and so on.
alter table public.lot_live add column if not exists cam_name text;
alter table public.lot_live add column if not exists cam_order int default 1;

create table if not exists public.lot_stats (
  id bigserial primary key,
  lot_id text not null,
  at timestamptz default now(),
  open_spots int,
  taken_spots int,
  cars_in int,
  cars_out int,
  avg_stay_min numeric
);
create index if not exists lot_stats_lot_at on public.lot_stats (lot_id, at desc);

alter table public.lot_live enable row level security;
alter table public.lot_stats enable row level security;

-- Anyone using the app can see live open spots.
drop policy if exists "lot live read" on public.lot_live;
create policy "lot live read" on public.lot_live for select to anon, authenticated using (true);

-- Only the admin and the lot's owner can see the lot's stats.
drop policy if exists "lot stats owner read" on public.lot_stats;
create policy "lot stats owner read" on public.lot_stats for select to authenticated using (
  auth.uid() = '95827d6e-d632-4807-bb8e-90c693998120'
  or exists (select 1 from public.parking_lots p where p.id::text = lot_stats.lot_id and p.owner_id = auth.uid())
);

-- Public folder for the newest camera photo of each lot (only the Lot Box can upload; it uses the secret key).
insert into storage.buckets (id, name, public) values ('lot-cams', 'lot-cams', true)
on conflict (id) do nothing;
