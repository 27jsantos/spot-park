// Owner Reports for This Week / This Month: plain-English highlights from the Lot Box snapshots.
// The database adds the snapshots up by hour (lot_report_hours), so even a month loads fast.
import { supabase } from "./supabaseClient";
import { everyRow, inGroups, rowsByLot } from "./fetchAll";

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

// How much a running total went up since the last one: [cars to add, total to compare with next].
// A big drop means the Lot Box restarted, so it counts from zero again. A small drop is the camera fixing its own count,
// so nothing is added until it passes the old total.
export function grew(before, now) {
  if (before == null) return [0, now];
  if (now >= before) return [now - before, now];
  return before >= 10 && now >= before * 0.7 ? [0, before] : [now, now];
}

export function increases(rows, a, b) {
  let prev = null, total = 0;
  rows.forEach((r) => {
    if (r[a] == null) return;
    for (const v of r[b] == null ? [r[a]] : [r[a], r[b]]) {
      const [add, next] = grew(prev, v);
      total += add; prev = next;
    }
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

// Hour-by-hour rows for these lots, oldest first.
export async function loadHours(ids, since) {
  const rows = await inGroups(ids, 20, (group) => everyRow(() =>
    supabase.rpc("lot_report_hours", { p_lots: group, p_since: since.toISOString() }).order("hr").order("lot_id")));
  return rows.sort((a, b) => new Date(a.hr) - new Date(b.hr));
}

const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const mean = (v) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null);

// Everything on the Reports pages (website and driver side), from one load.
// period: "week" (last 7 days) or "month" (last 30 days). Compares with the period before it.
// "until" ends the report on an earlier day instead of today.
// orLast: if there is nothing in these days, show the newest days that do have camera data (up to 60 days back).
export async function loadReport(lots, period, { orLast = false, until = new Date() } = {}) {
  const days = period === "month" ? 30 : 7;
  const to = addDays(dayStart(until), 1), from = addDays(to, -days), before = addDays(from, -days);
  const range = short(from) + " – " + short(addDays(to, -1));
  const rows = rowsByLot(await loadHours(lots.map((l) => String(l.id)), before));
  const byLot = lots.map((lot) => {
    const mine = rows.get(String(lot.id)) || [];
    const now = mine.filter((r) => new Date(r.hr) >= from);
    const cur = summarize(mine, from, to), prev = summarize(mine, before, from);
    return { lot, rows: now, cur, prev, change: percentChange(cur?.cars, prev?.cars), usualFull: mean(now.filter((r) => r.avg_full != null).map((r) => Number(r.avg_full) * 100)) };
  });
  const seen = byLot.filter((x) => x.cur);
  if (!seen.length && orLast) {
    const old = await loadHours(lots.map((l) => String(l.id)), addDays(dayStart(new Date()), -60));
    if (old.length) return { ...(await loadReport(lots, period, { until: new Date(old[old.length - 1].hr) })), past: true };
  }
  if (!seen.length) return { range, empty: true };
  const sum = (k) => seen.reduce((s, x) => s + x.cur[k], 0);
  // Compare only lots that were counting in both periods, so a new lot doesn't look like growth.
  const both = seen.filter((x) => x.prev);
  return {
    room: seen.length === 1 ? seen[0].cur.room : null,
    range, empty: false, days: dailyRows(byLot, from, days), week: weekPattern(seen),
    lots: byLot, cars: sum("cars"), passing: sum("passing"),
    change: percentChange(both.reduce((s, x) => s + x.cur.cars, 0), both.reduce((s, x) => s + x.prev.cars, 0)),
    fullest: seen.map((x) => x.cur.fullest).filter(Boolean).sort((a, b) => b.pct - a.pct)[0] || null,
    stay: mean(seen.map((x) => x.cur.stay).filter((v) => v != null)),
    online: Math.round(mean(seen.map((x) => x.cur.online))),
  };
}
function percentChange(now, before) {
  return before > 0 && now != null ? Math.round(((now - before) / before) * 100) : null;
}

// Average percent full for every weekday and hour: week[day 0-6][hour 0-23], null = no camera data.
function weekPattern(byLot) {
  const cells = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => []));
  byLot.forEach((x) => x.rows.forEach((r) => {
    if (r.avg_full == null) return;
    const d = new Date(r.hr);
    cells[d.getDay()][d.getHours()].push(Number(r.avg_full) * 100);
  }));
  return cells.map((day) => day.map((v) => (v.length ? Math.round(mean(v)) : null)));
}

// One row per day: date, cars parked, fullest %, fullest time, average stay, passing cars.
function dailyRows(byLot, from, days) {
  const out = [];
  const perLot = byLot.map((x) => {
    const map = new Map();
    x.rows.forEach((r) => { const k = dayStart(r.hr).getTime(); if (!map.has(k)) map.set(k, []); map.get(k).push(r); });
    return map;
  });
  for (let d = 0; d < days; d++) {
    const a = addDays(from, d);
    let cars = 0, passing = 0, best = null; const stays = [];
    perLot.forEach((map) => {
      const r = map.get(a.getTime()) || [];
      cars += increases(r, "first_in", "last_in");
      passing += increases(r, "first_pass", "last_pass");
      r.forEach((x) => {
        if (x.max_full != null && (!best || Number(x.max_full) > Number(best.max_full))) best = x;
        if (x.avg_stay != null) stays.push(Number(x.avg_stay));
      });
    });
    out.push({
      day: a, date: a.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" }),
      cars, passing,
      fullest: best ? Math.round(Number(best.max_full) * 100) : null,
      fullestAt: best ? hour12(new Date(best.hr).getHours()) : "",
      stay: stays.length ? Math.round(mean(stays)) : null,
    });
  }
  return out;
}

// Cars counted in each hour of one day, for all lots in the report: { parked, passed }, 24 numbers each.
export function hoursOf(report, day) {
  const parked = Array(24).fill(0), passed = Array(24).fill(0);
  report.lots.forEach((x) => {
    const rows = x.rows.filter((r) => dayStart(r.hr).getTime() === day.getTime());
    rows.forEach((r, i) => {
      const two = i ? [rows[i - 1], r] : [r], h = new Date(r.hr).getHours();
      const more = (a, b) => increases(two, a, b) - (i ? increases([rows[i - 1]], a, b) : 0);
      parked[h] += more("first_in", "last_in"); passed[h] += more("first_pass", "last_pass");
    });
  });
  return { parked, passed };
}

// Daily rows for one lot, for the Excel download.
export function lotDays(report, x) {
  return dailyRows([x], report.days[0].day, report.days.length);
}

// Turns the daily rows into a CSV file (opens in Excel or Google Sheets).
// lots: [{ name, days }]. One line per lot per day.
export function rowsToCsv(lots) {
  const q = (v) => '"' + String(v == null ? "" : v).replace(/"/g, '""') + '"';
  const head = ["Lot", "Date", "Cars Parked", "Fullest %", "Fullest Time", "Average Stay (Min)", "Cars Drove Past"];
  return [head.map(q).join(","), ...lots.flatMap(({ name, days }) => days.map((r) => [name, r.date, r.cars, r.fullest == null ? "" : r.fullest, r.fullestAt, r.stay == null ? "" : r.stay, r.passing].map(q).join(",")))].join("\r\n");
}
