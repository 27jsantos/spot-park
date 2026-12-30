-- Demo requests from the front page. Run once in the SPOT PARK SQL editor.
-- Visitors can only add a request. Only the Park Aura admin login can read them.
begin;

create table public.demo_requests (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  name text not null check (length(btrim(name)) > 0 and length(name) <= 100),
  company text not null default '' check (length(company) <= 120),
  email text not null check (length(email) <= 200 and email ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
  lots text not null default '' check (length(lots) <= 100)
);
create index demo_requests_newest on public.demo_requests (created_at desc);

alter table public.demo_requests enable row level security;

-- Take away everything first, then give back only what is needed.
revoke all on public.demo_requests from public, anon, authenticated;
grant insert (name, company, email, lots) on public.demo_requests to anon, authenticated;
grant select on public.demo_requests to authenticated;

create policy "demo requests add" on public.demo_requests
  for insert to anon, authenticated with check (true);
create policy "demo requests admin read" on public.demo_requests
  for select to authenticated using (auth.uid() = '95827d6e-d632-4807-bb8e-90c693998120');

-- At most 30 requests an hour in total. It counts everyone together, never by email or name,
-- so the answer can't tell anyone who has written to us.
create function public.demo_requests_cap() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_catalog.pg_advisory_xact_lock(715001); -- one at a time, so two at once can't slip past
  if (select count(*) from public.demo_requests where created_at > now() - interval '1 hour') >= 30 then
    raise exception 'Too many requests right now';
  end if;
  return new;
end $$;
revoke all on function public.demo_requests_cap() from public, anon, authenticated;
create trigger demo_requests_cap before insert on public.demo_requests
  for each row execute function public.demo_requests_cap();

commit;
