// Owner Reports for This Week / This Month: plain-English highlights from the Lot Box snapshots.
// The database adds the snapshots up by hour (lot_report_hours), so even a month loads fast.
import { supabase } from "./supabaseClient";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

function hour12(h) { return (h % 12 === 0 ? 12 : h % 12) + " " + (h < 12 ? "AM" : "PM"); }
export function stayWords(min) {
  if (min == null || isNaN(min)) return "—";
  const m = Math.round(min);
  if (m < 60) return m + " min";
  return Math.floor(m / 60) + " hr " + (m % 60) + " min";
}
function dayStart(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
function short(d) { return d.toLocaleDateString([], { month: "short", day: "numeric" }); }

// Running totals restart when the Lot Box restarts: count only the increases.
function increases(rows, a, b) {
  let prev = null, total = 0;
  rows.forEach((r) => {
    const f = r[a], l = r[b];
    if (f != null) { if (prev != null) total += f >= prev ? f - prev : f; prev = f; }
    if (f != null && l != null) { total += l >= f ? l - f : l; prev = l; }
  });
  return total;
}

function summarize(rows, from, to) {
  const inRange = rows.filter((r) => { const t = new Date(r.hr).getTime(); return t >= from.getTime() && t < to.getTime(); });
  if (inRange.length === 0) return null;
  const cars = increases(inRange, "first_in", "last_in");
  const passing = increases(inRange, "first_pass", "last_pass");
  let full = null;
  inRange.forEach((r) => { if (r.max_full != null && (!full || Number(r.max_full) > Number(full.max_full))) full = r; });
  // Most room: the quietest part of a day (Morning 7–11, Afternoon 12–4, Evening 5–9) with camera data.
  const parts = {};
  inRange.forEach((r) => {
    const d = new Date(r.hr), h = d.getHours();
    if (r.avg_full == null || h < 7 || h > 21) return;
    const part = h < 12 ? "Morning" : h < 17 ? "Afternoon" : "Evening";
    const k = DAYS[d.getDay()] + " " + part;
    (parts[k] = parts[k] || []).push(Number(r.avg_full));
  });
  let room = null;
  Object.entries(parts).forEach(([k, v]) => { const a = v.reduce((s, x) => s + x, 0) / v.length; if (!room || a < room.a) room = { k, a }; });
  const stays = inRange.map((r) => r.avg_stay).filter((v) => v != null).map(Number);
  const firstT = Math.min(...inRange.map((r) => new Date(r.hr).getTime()));
  const hoursSpan = Math.max(1, Math.round((Math.min(Date.now(), to.getTime()) - firstT) / 3600000));
  const hoursSeen = new Set(inRange.map((r) => r.hr)).size;
  return {
    cars, passing,
    fullest: full ? { when: DAYS[new Date(full.hr).getDay()] + " " + hour12(new Date(full.hr).getHours()), pct: Math.round(Number(full.max_full) * 100) } : null,
    room: room ? room.k : null,
    stay: stays.length ? stays.reduce((s, x) => s + x, 0) / stays.length : null,
    online: Math.min(100, Math.round((hoursSeen / hoursSpan) * 100)),
  };
}

// period: "week" (last 7 days) or "month" (last 30 days). Compares with the period before it.
export async function loadReport(lots, period) {
  const days = period === "month" ? 30 : 7;
  const to = new Date(dayStart(new Date()).getTime() + 86400000);
  const from = new Date(to.getTime() - days * 86400000);
  const before = new Date(from.getTime() - days * 86400000);
  const ids = lots.map((l) => String(l.id));
  const { data, error } = await supabase.rpc("lot_report_hours", { p_lots: ids, p_since: before.toISOString() });
  if (error) throw error;
  const rows = (data || []).sort((a, b) => new Date(a.hr) - new Date(b.hr));
  // Several lots: add each lot's numbers up separately, then together.
  const byLot = ids.map((id) => rows.filter((r) => r.lot_id === id));
  const cur = byLot.map((r) => summarize(r, from, to)).filter(Boolean);
  const prev = byLot.map((r) => summarize(r, before, from)).filter(Boolean);
  const range = short(from) + " – " + short(new Date(to.getTime() - 86400000));
  if (cur.length === 0) return { range, empty: true };
  const sum = (arr, k) => arr.reduce((s, x) => s + (x[k] || 0), 0);
  const cars = sum(cur, "cars"), prevCars = sum(prev, "cars");
  const fullest = cur.map((x) => x.fullest).filter(Boolean).sort((a, b) => b.pct - a.pct)[0] || null;
  const stays = cur.map((x) => x.stay).filter((v) => v != null);
  return {
    range, empty: false, cars,
    change: prevCars > 0 ? Math.round(((cars - prevCars) / prevCars) * 100) : null,
    fullest, room: cur.length === 1 ? cur[0].room : null,
    stay: stays.length ? stays.reduce((s, x) => s + x, 0) / stays.length : null,
    passing: sum(cur, "passing"),
    online: Math.round(cur.reduce((s, x) => s + x.online, 0) / cur.length),
  };
}

// One row per day (for the Excel download): date, cars parked, fullest %, fullest time, average stay, passing cars.
export async function loadDailyRows(lots, period) {
  const days = period === "month" ? 30 : 7;
  const to = new Date(dayStart(new Date()).getTime() + 86400000);
  const from = new Date(to.getTime() - days * 86400000);
  const ids = lots.map((l) => String(l.id));
  const { data, error } = await supabase.rpc("lot_report_hours", { p_lots: ids, p_since: from.toISOString() });
  if (error) throw error;
  const rows = (data || []).sort((a, b) => new Date(a.hr) - new Date(b.hr));
  const out = [];
  for (let d = 0; d < days; d++) {
    const a = new Date(from.getTime() + d * 86400000), b = new Date(a.getTime() + 86400000);
    let cars = 0, passing = 0, best = null; const stays = [];
    ids.forEach((id) => {
      const r = rows.filter((x) => x.lot_id === id && new Date(x.hr) >= a && new Date(x.hr) < b);
      cars += increases(r, "first_in", "last_in");
      passing += increases(r, "first_pass", "last_pass");
      r.forEach((x) => {
        if (x.max_full != null && (!best || Number(x.max_full) > Number(best.max_full))) best = x;
        if (x.avg_stay != null) stays.push(Number(x.avg_stay));
      });
    });
    out.push({
      date: a.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" }),
      cars, passing,
      fullest: best ? Math.round(Number(best.max_full) * 100) : null,
      fullestAt: best ? hour12(new Date(best.hr).getHours()) : "",
      stay: stays.length ? Math.round(stays.reduce((s, x) => s + x, 0) / stays.length) : null,
    });
  }
  return out;
}

// Turns the daily rows into a CSV file (opens in Excel or Google Sheets).
export function rowsToCsv(lotName, rows) {
  const q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  const head = ["Lot", "Date", "Cars Parked", "Fullest %", "Fullest Time", "Average Stay (Min)", "Cars Drove Past"];
  return [head.map(q).join(","), ...rows.map((r) => [lotName, r.date, r.cars, r.fullest == null ? "" : r.fullest, r.fullestAt, r.stay == null ? "" : r.stay, r.passing].map(q).join(","))].join("\r\n");
}
