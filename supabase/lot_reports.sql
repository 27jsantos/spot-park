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
