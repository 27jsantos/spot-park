// Owner Dashboard numbers. Reads what the Lot Box camera saves:
//   lot_stats = a row every 5 minutes (running totals), lot_live = the newest scan.
import { supabase } from "./supabaseClient";
import { grew } from "./reports";
import { everyRow, inGroups, rowsByLot } from "./fetchAll";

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

// Adds up the increases of a running total, per hour (see "grew" in reports.js).
function addUp(rows, liveIn, field = "cars_in") {
  const hours = Array(24).fill(0);
  let total = 0;
  let prev = null;
  const step = (val, at) => {
    if (val == null) return;
    const [d, next] = grew(prev, val);
    total += d;
    hours[new Date(at).getHours()] += d;
    prev = next;
  };
  rows.forEach((r) => step(r[field], r.at));
  if (liveIn) step(liveIn.value, liveIn.at);
  return { hours, total };
}

// Today's 5-minute rows. After the first load, only the newest ones are fetched and added.
let kept = null; // { key, rows }
async function todaysRows(ids, start) {
  const key = start.toISOString() + ids.join();
  const old = kept?.key === key ? kept.rows : [];
  const last = old.length ? Math.max(...old.slice(-ids.length).map((r) => Date.parse(r.at))) : null;
  const from = last ? new Date(Math.max(start.getTime(), last - 15 * 60 * 1000)) : start; // 15 minutes back, in case a row came in late
  const fresh = await inGroups(ids, 25, (g) => everyRow(() => supabase.from("lot_stats").select("lot_id,at,cars_in,avg_stay_min,passing_cars,open_spots,taken_spots").in("lot_id", g).gte("at", from.toISOString()).order("at", { ascending: true }).order("lot_id")));
  const rows = [...old.filter((r) => Date.parse(r.at) < from.getTime()), ...fresh].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  kept = { key, rows };
  return rows;
}

export async function loadOwnerStats(lots) {
  const ids = lots.map((l) => String(l.id));
  if (ids.length === 0) return { byLot: {}, all: null };
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const [stats, live] = await Promise.all([
    todaysRows(ids, start),
    inGroups(ids, 50, (g) => everyRow(() => supabase.from("lot_live").select("lot_id,open_spots,taken_spots,cars_in,avg_stay_min,passing_cars,updated_at").or(g.map((i) => `lot_id.eq.${i},lot_id.like.${i}:*`).join(",")).order("lot_id"))),
  ]);
  const statsOf = rowsByLot(stats);
  const liveOf = rowsByLot(live.map((r) => ({ ...r, cam: r.lot_id, lot_id: String(r.lot_id).split(":")[0] })));
  const byLot = {};
  const allHours = Array(24).fill(0), allPassHours = Array(24).fill(0);
  const isOn = (r) => r.updated_at && Date.now() - Date.parse(r.updated_at) < FRESH_MS;
  let anyCount = false;
  let allIn = 0, allPass = 0, allOpen = 0, allTotal = 0, staySum = 0, stayW = 0, lastUpdate = null;

  lots.forEach((lot) => {
    const id = String(lot.id);
    const rows = statsOf.get(id) || [];
    const cams = liveOf.get(id) || [];
    // all cameras of this lot that sent something in the last 10 minutes, added up
    const camRows = cams.filter((r) => isOn(r) && r.open_spots !== -1); // -1 = too dark to see
    const hasCams = cams.length > 0;
    const camsOff = cams.filter((r) => !isOn(r)).length;
    const fresh = camRows.length > 0;
    // "live" = counting, "on" = on but not counting (night), "offline" = nothing sent for 5 minutes, null = no camera
    const cam = !hasCams ? null : fresh ? "live" : camsOff < cams.length ? "on" : "offline";
    const lastScan = cams.map((r) => r.updated_at).filter(Boolean).sort().pop();
    // While the cameras are off: the newest count they sent, from cameras that scanned around the same time.
    const counted = cams.filter((r) => r.updated_at && r.open_spots >= 0 && r.open_spots + r.taken_spots > 0);
    const newest = counted.length ? Math.max(...counted.map((r) => Date.parse(r.updated_at))) : null;
    const lastRows = cam === "offline" && newest ? counted.filter((r) => newest - Date.parse(r.updated_at) < 60 * 60 * 1000) : [];
    const lastOpen = lastRows.reduce((s, r) => s + r.open_spots, 0), lastSpots = lastOpen + lastRows.reduce((s, r) => s + r.taken_spots, 0);
    const last = lastRows.length ? { open: lastOpen, spots: lastSpots, full: Math.round(((lastSpots - lastOpen) / lastSpots) * 100), at: new Date(newest) } : null;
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
    const { hours: passHours, total: passing } = addUp(rows, today ? { value: lv.passing_cars, at: lv.updated_at } : null, "passing_cars");
    let open, spots;
    if (fresh) { open = lv.open_spots || 0; spots = (lv.open_spots || 0) + (lv.taken_spots || 0); }
    else if (hasCams) { open = null; spots = null; } // camera offline or too dark: no number
    else { open = lot.open_spots || 0; spots = lot.total_spots || 0; }
    const full = open != null && spots > 0 ? Math.round(((spots - open) / spots) * 100) : null;
    let stay = fresh && lv.avg_stay_min != null ? lv.avg_stay_min : null;
    if (stay == null) for (let i = rows.length - 1; i >= 0; i--) if (rows[i].avg_stay_min != null) { stay = rows[i].avg_stay_min; break; }
    const best = total > 0 ? hours.indexOf(Math.max(...hours)) : null;
    const upd = fresh ? new Date(lv.updated_at) : lastScan ? new Date(lastScan) : lot.updated_at ? new Date(lot.updated_at) : null;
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
    byLot[id] = { lot, carsIn: total, passing, hours, passHours, busiest: best, stay, open, spots, full, live: !!fresh, cam, cams: cams.length, camsOff, updated: upd, fullHours, fullest, last };
    hours.forEach((v, i) => (allHours[i] += v));
    passHours.forEach((v, i) => (allPassHours[i] += v));
    allIn += total; allPass += passing; if (open != null) { allOpen += open; allTotal += spots; anyCount = true; }
    if (stay != null) { stayW += Math.max(1, total); staySum += stay * Math.max(1, total); }
    if (upd && (!lastUpdate || upd > lastUpdate)) lastUpdate = upd;
  });

  const all = {
    carsIn: allIn, passing: allPass, hours: allHours, passHours: allPassHours,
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
