// "Is this normal?" for the owner website: what a usual day looks like, and which lots need a look.
import { loadHours, increases } from "./reports";
import { supabase } from "./supabaseClient";
import { everyRow, rowsByLot } from "./fetchAll";
import { lastSeenText } from "./liveLot";

const DAY = 86400000;
const midnight = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
const average = (v) => v.reduce((s, x) => s + x, 0) / v.length;

// Usual day = the average of the 7 days before today. Needs at least 3 days with camera data.
// Gives { lotId: { full: 24 percents, cars: 24 counts } }. Lots without enough days are left out.
export async function loadUsual(lots) {
  const today = midnight(new Date());
  const since = midnight(new Date(today.getTime() - 6.5 * DAY));
  const rows = (await loadHours(lots.map((l) => String(l.id)), since)).filter((r) => new Date(r.hr) < today);
  const out = {};
  rowsByLot(rows).forEach((mine, id) => {
    const days = new Set(mine.map((r) => midnight(r.hr).getTime()));
    if (days.size < 3) return;
    const full = Array.from({ length: 24 }, () => []), cars = Array(24).fill(0);
    let before = null;
    mine.forEach((r) => {
      const h = new Date(r.hr).getHours();
      if (r.max_full != null) full[h].push(Number(r.max_full) * 100);
      cars[h] += increases(before ? [before, r] : [r], "first_in", "last_in") - (before ? increases([before], "first_in", "last_in") : 0);
      before = r;
    });
    out[id] = { full: full.map((v) => (v.length ? Math.round(average(v)) : null)), cars: cars.map((c) => c / days.size) };
  });
  return out;
}

// The newest day (in the last 60) this lot's camera counted, for when there is nothing from today. null = none.
export async function loadLastDay(id) {
  const rows = (await loadHours([String(id)], midnight(new Date(Date.now() - 60 * DAY)))).filter((r) => r.max_full != null);
  if (!rows.length) return null;
  const day = midnight(rows[rows.length - 1].hr);
  const mine = rows.filter((r) => midnight(r.hr).getTime() === day.getTime());
  const full = Array(24).fill(null);
  mine.forEach((r) => { full[new Date(r.hr).getHours()] = Math.round(Number(r.max_full) * 100); });
  const pct = Math.max(...full.filter((p) => p != null)), stays = mine.filter((r) => r.avg_stay != null).map((r) => Number(r.avg_stay));
  return { day, full, cars: increases(mine, "first_in", "last_in"), passing: increases(mine, "first_pass", "last_pass"), stay: stays.length ? average(stays) : null, fullest: { pct, hour: full.indexOf(pct) } };
}

// Cars usually parked by this time of day, to compare fairly with today so far.
export function usualCarsByNow(usual) {
  if (!usual) return null;
  const now = new Date(), h = now.getHours();
  return usual.cars.reduce((s, c, i) => s + (i < h ? c : i === h ? c * (now.getMinutes() / 60) : 0), 0);
}

// "+12%" compared with usual, or null when there is not enough to compare.
export function versusUsual(cars, usualCars) {
  if (cars == null || usualCars == null || usualCars < 5) return null;
  return Math.round(((cars - usualCars) / usualCars) * 100);
}

// Lots that need a look, most urgent first. Night (too dark to count) is normal, so it is never listed.
export function needsAttention(lots, stats, usual) {
  const out = [];
  const hour = new Date().getHours();
  lots.forEach((lot) => {
    const s = stats.byLot[String(lot.id)];
    if (!s) return;
    const add = (rank, level, title, text) => out.push({ lot, rank, level, title, text });
    if (s.cam === "offline") add(0, "bad", "Camera Offline", `No picture since ${lastSeenText(s.updated)}. Check its power and internet.`);
    else if (s.camsOff > 0) add(1, "bad", `${s.camsOff} Of ${s.cams} Cameras Offline`, "Those spots are missing from the count.");
    if (s.open === 0 && s.spots > 0) add(2, "bad", "Full", "No open spots left.");
    else if (s.full > 90) add(3, "warn", "Almost Full", `${s.open} ${s.open === 1 ? "spot" : "spots"} left.`);
    else {
      const normal = usual?.[String(lot.id)]?.full[hour];
      if (s.full != null && normal != null && s.full - normal >= 20) add(4, "warn", "Busier Than Usual", `${s.full}% full. Usually ${normal}% around this time.`);
    }
    if (!s.cam && s.updated && Date.now() - s.updated.getTime() > DAY) add(5, "warn", "Old Count", `Last changed ${lastSeenText(s.updated)}. Update it on the Lots page.`);
  });
  return out.sort((a, b) => a.rank - b.rank);
}

export const DAYS_NEEDED = 7; // days of counting before Insights says anything
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

// Everything on the Insights page, for one lot. Uses whole days only, so it ends yesterday.
export async function loadInsights(id, spots) {
  const today = midnight(new Date()), from = addDays(today, -28), two = addDays(today, -14), one = addDays(today, -7);
  // A lot counts as full when 2% or less is open. For a lot under 50 spots that means none.
  const almost = Math.floor((spots || 0) * 0.02);
  const [all, fullRows] = await Promise.all([
    loadHours([String(id)], from),
    everyRow(() => supabase.from("lot_stats").select("at,open_spots").eq("lot_id", String(id)).gte("at", two.toISOString()).gte("open_spots", 0).lte("open_spots", almost).order("at", { ascending: true })),
  ]);
  const rows = all.filter((r) => r.avg_full != null && new Date(r.hr) < today).map((r) => ({ at: new Date(r.hr), pct: Number(r.avg_full) * 100 }));
  const daysIn = (list) => new Set(list.map((r) => midnight(r.at).getTime()));
  const counted = daysIn(rows).size;
  const daytime = rows.filter((r) => r.at.getHours() >= 8 && r.at.getHours() < 20);
  if (counted < DAYS_NEEDED || !daytime.length) return { ready: false, counted };

  // Average for each weekday and hour, then the best one of each weekday, so three different days are listed.
  const top = (list, sign) => {
    const cells = new Map();
    list.forEach((r) => { const k = r.at.getDay() * 24 + r.at.getHours(); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(r.pct); });
    const sorted = [...cells].map(([k, v]) => ({ day: Math.floor(k / 24), hour: k % 24, raw: average(v), pct: Math.round(average(v)) })).sort((a, b) => (b.raw - a.raw) * sign);
    return sorted.filter((c, i) => sorted.findIndex((x) => x.day === c.day) === i).slice(0, 3);
  };
  const now = daytime.filter((r) => r.at >= one), before = daytime.filter((r) => r.at >= two && r.at < one);
  const change = daysIn(now).size >= 5 && daysIn(before).size >= 5 ? { now: Math.round(average(now.map((r) => r.pct))), before: Math.round(average(before.map((r) => r.pct))) } : null;

  // Counts come every 5 minutes. Full counts up to 16 minutes apart are the same full time, so one car leaving doesn't split it.
  const seen = daysIn(rows), hourOf = (d) => d.getHours() + d.getMinutes() / 60;
  const days = Array.from({ length: 14 }, (_, i) => ({ day: addDays(two, i) })).map((d) => {
    const next = addDays(d.day, 1), full = [];
    let last = 0;
    fullRows.forEach((r) => {
      const at = new Date(r.at);
      if (at < d.day || at >= next) return;
      const start = Math.round(hourOf(at) * 12) / 12, end = Math.min(24, start + 1 / 12);
      if (full.length && at.getTime() - last <= 16 * 60000) full[full.length - 1].to = end; else full.push({ from: start, to: end });
      last = at.getTime();
    });
    return { ...d, seen: seen.has(d.day.getTime()), full };
  });
  return { ready: true, counted, busy: top(rows, 1), slow: top(daytime, -1), change, days, almost };
}
