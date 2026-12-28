-- Listings can be read by anyone, so they must not hold the host's email.
-- The server finds it from owner_id when it needs to send an email.
create schema if not exists private;
revoke all on schema private from anon, authenticated;

create table if not exists private.old_space_emails as
  select id as space_id, owner_id, owner_email from public.spaces where owner_email is not null;

create or replace function public.clear_space_email() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.owner_email := null;
  return new;
end $$;

drop trigger if exists clear_space_email on public.spaces;
create trigger clear_space_email before insert or update on public.spaces
  for each row execute function public.clear_space_email();

update public.spaces set owner_email = null where owner_email is not null;
