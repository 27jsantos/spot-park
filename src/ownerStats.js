// Owner Dashboard numbers. Reads what the Lot Box camera saves:
//   lot_stats = a row every 5 minutes (running totals), lot_live = the newest scan.
import { supabase } from "./supabaseClient";

const FRESH_MS = 5 * 60 * 1000; // no scan for 5 minutes = camera is offline

export function hourText(h) {
  if (h == null) return "—";
  const ap = h < 12 ? "AM" : "PM";
  const n = h % 12 === 0 ? 12 : h % 12;
  return n + " " + ap;
}

export function stayText(min) {
  if (min == null || isNaN(min)) return "—";
  const m = Math.round(min);
  if (m < 60) return m + "m";
  return Math.floor(m / 60) + "h " + String(m % 60).padStart(2, "0") + "m";
}

// Running totals reset when the Lot Box restarts, so count only the increases.
function addUp(rows, liveIn, field = "cars_in") {
  const hours = Array(24).fill(0);
  let total = 0;
  let prev = null;
  const step = (val, at) => {
    if (val == null) return;
    if (prev != null) {
      const d = val >= prev ? val - prev : val;
      total += d;
      hours[new Date(at).getHours()] += d;
    }
    prev = val;
  };
  rows.forEach((r) => step(r[field], r.at));
  if (liveIn) step(liveIn.value, liveIn.at);
  return { hours, total };
}

export async function loadOwnerStats(lots) {
  const ids = lots.map((l) => String(l.id));
  if (ids.length === 0) return { byLot: {}, all: null };
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const [statsRes, liveRes] = await Promise.all([
    supabase.from("lot_stats").select("lot_id,at,cars_in,avg_stay_min,passing_cars,open_spots,taken_spots").in("lot_id", ids).gte("at", start.toISOString()).order("at", { ascending: true }).limit(10000),
    supabase.from("lot_live").select("lot_id,open_spots,taken_spots,cars_in,avg_stay_min,passing_cars,updated_at").or(ids.map((i) => `lot_id.eq.${i},lot_id.like.${i}:*`).join(",")),
  ]);
  const stats = statsRes.data || [];
  const live = liveRes.data || [];
  const byLot = {};
  const allHours = Array(24).fill(0);
  let anyCount = false;
  let allIn = 0, allPass = 0, allOpen = 0, allTotal = 0, staySum = 0, stayW = 0, lastUpdate = null;

  lots.forEach((lot) => {
    const id = String(lot.id);
    const rows = stats.filter((r) => r.lot_id === id);
    // all cameras of this lot that sent something in the last 10 minutes, added up
    const camRows = live.filter((r) => (r.lot_id === id || r.lot_id.startsWith(id + ":")) && r.updated_at && Date.now() - Date.parse(r.updated_at) < FRESH_MS && r.open_spots !== -1); // -1 = too dark to see
    const hasCams = live.some((r) => r.lot_id === id || r.lot_id.startsWith(id + ":"));
    const fresh = camRows.length > 0;
    const stays = camRows.map((r) => r.avg_stay_min).filter((v) => v != null);
    const lv = fresh ? {
      open_spots: camRows.reduce((s, r) => s + (r.open_spots || 0), 0),
      taken_spots: camRows.reduce((s, r) => s + (r.taken_spots || 0), 0),
      cars_in: camRows.reduce((s, r) => s + (r.cars_in || 0), 0),
      passing_cars: camRows.reduce((s, r) => s + (r.passing_cars || 0), 0),
      avg_stay_min: stays.length ? stays.reduce((s, v) => s + Number(v), 0) / stays.length : null,
      updated_at: camRows.map((r) => r.updated_at).sort().pop(),
    } : null;
    const { hours, total } = addUp(rows, fresh && Date.parse(lv.updated_at) >= start.getTime() ? { value: lv.cars_in, at: lv.updated_at } : null);
    const today = fresh && Date.parse(lv.updated_at) >= start.getTime();
    const passing = addUp(rows, today ? { value: lv.passing_cars, at: lv.updated_at } : null, "passing_cars").total;
    let open, spots;
    if (fresh) { open = lv.open_spots || 0; spots = (lv.open_spots || 0) + (lv.taken_spots || 0); }
    else if (hasCams) { open = null; spots = null; } // camera offline or too dark: no number
    else { open = lot.open_spots || 0; spots = lot.total_spots || 0; }
    const full = open != null && spots > 0 ? Math.round(((spots - open) / spots) * 100) : null;
    let stay = fresh && lv.avg_stay_min != null ? lv.avg_stay_min : null;
    if (stay == null) for (let i = rows.length - 1; i >= 0; i--) if (rows[i].avg_stay_min != null) { stay = rows[i].avg_stay_min; break; }
    const best = total > 0 ? hours.indexOf(Math.max(...hours)) : null;
    const upd = fresh ? new Date(lv.updated_at) : lot.updated_at ? new Date(lot.updated_at) : null;
    // How full the lot got each hour today (highest % seen in that hour), for the "How Full By Hour" chart.
    const fullHours = Array(24).fill(null);
    rows.forEach((r) => {
      const t = (r.open_spots || 0) + (r.taken_spots || 0);
      if (t <= 0 || r.open_spots < 0) return;
      const h = new Date(r.at).getHours(), p = Math.round((r.taken_spots / t) * 100);
      if (fullHours[h] == null || p > fullHours[h]) fullHours[h] = p;
    });
    const fp = fullHours.filter((v) => v != null);
    const fullest = fp.length ? { hour: fullHours.indexOf(Math.max(...fp)), pct: Math.max(...fp) } : null;
    byLot[id] = { lot, carsIn: total, passing, hours, busiest: best, stay, open, spots, full, live: !!fresh, updated: upd, fullHours, fullest };
    hours.forEach((v, i) => (allHours[i] += v));
    allIn += total; allPass += passing; if (open != null) { allOpen += open; allTotal += spots; anyCount = true; }
    if (stay != null) { stayW += Math.max(1, total); staySum += stay * Math.max(1, total); }
    if (upd && (!lastUpdate || upd > lastUpdate)) lastUpdate = upd;
  });

  const all = {
    carsIn: allIn, passing: allPass, hours: allHours,
    busiest: allIn > 0 ? allHours.indexOf(Math.max(...allHours)) : null,
    stay: stayW ? staySum / stayW : null,
    open: anyCount ? allOpen : null, spots: anyCount ? allTotal : null,
    full: allTotal > 0 ? Math.round(((allTotal - allOpen) / allTotal) * 100) : null,
    updated: lastUpdate,
  };
  return { byLot, all };
}

export function updatedText(date) {
  if (!date) return "No Camera Data Yet";
  const s = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (s < 60) return "Updated " + s + " Sec Ago";
  const m = Math.round(s / 60);
  if (m < 60) return "Updated " + m + " Min Ago";
  return "Updated " + Math.round(m / 60) + " Hr Ago";
}

export function fullColor(p) {
  if (p == null) return "#0D2C64";
  return p > 90 ? "#DC2626" : p > 70 ? "#D97706" : "#16A34A";
}
