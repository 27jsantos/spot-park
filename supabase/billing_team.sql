-- Park Aura: lot owner billing + team accounts. Safe to run more than once.

-- 1) Billing: one row per lot owner.
create table if not exists public.lot_billing (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  price_per_lot integer not null default 149,
  status text not null default 'none',          -- none | active | past_due | canceled
  stripe_customer text,
  stripe_subscription text,
  lots_on_plan integer not null default 0,
  next_bill timestamptz,
  card_brand text,
  card_last4 text,
  updated_at timestamptz not null default now()
);
alter table public.lot_billing enable row level security;
drop policy if exists "billing owner read" on public.lot_billing;
create policy "billing owner read" on public.lot_billing for select to authenticated using (owner_id = auth.uid());

-- 2) Team: people an owner lets see their lots (by email).
create table if not exists public.lot_team (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users(id) on delete cascade,
  email text not null,
  role text not null default 'Viewer' check (role in ('Manager', 'Viewer')),
  created_at timestamptz not null default now(),
  unique (owner_id, email)
);
alter table public.lot_team enable row level security;
drop policy if exists "team owner all" on public.lot_team;
create policy "team owner all" on public.lot_team for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());
drop policy if exists "team member read own" on public.lot_team;
create policy "team member read own" on public.lot_team for select to authenticated
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

-- 3) Team members can read the owner's lot reports and alerts.
drop policy if exists "lot stats team read" on public.lot_stats;
create policy "lot stats team read" on public.lot_stats for select to authenticated using (
  exists (select 1 from public.parking_lots p join public.lot_team t on t.owner_id = p.owner_id
          where p.id::text = lot_stats.lot_id and lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
);
drop policy if exists "lot alerts team read" on public.lot_alerts;
create policy "lot alerts team read" on public.lot_alerts for select to authenticated using (
  exists (select 1 from public.parking_lots p join public.lot_team t on t.owner_id = p.owner_id
          where p.id = lot_alerts.lot_id and lower(t.email) = lower(coalesce(auth.jwt() ->> 'email', '')))
);
select 'billing and team ready' as result;
