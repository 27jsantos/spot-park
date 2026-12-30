-- Step 1 stops new requests and keeps the saved ones. This is enough in most cases.
revoke insert on public.demo_requests from anon, authenticated;
revoke insert (name, company, email, lots) on public.demo_requests from anon, authenticated;

-- To turn it back on:
-- grant insert (name, company, email, lots) on public.demo_requests to anon, authenticated;

-- Step 2 removes it all. THIS DELETES EVERY SAVED REQUEST. Take away the dashes only if you mean it.
-- drop table public.demo_requests;
-- drop function public.demo_requests_cap();
