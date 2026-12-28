// "Is this normal?" for the owner website: what a usual day looks like, and which lots need a look.
import { loadHours, increases } from "./reports";
import { rowsByLot } from "./fetchAll";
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
