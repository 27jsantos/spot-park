// Stands in for the real database in the demo. Everything lives in memory: a refresh starts over.
import { PHOTOS } from "./photos";
import { DRAWINGS } from "./drawings";
import { spotNames } from "../src/liveLot";

export const cameFromReset = false, badEmailLink = false;
export const demoUser = { id: "demo", email: "you@example.com" };

// How full a normal lot is each hour of the day, in percent.
const DAY = [4, 3, 3, 3, 4, 8, 18, 34, 48, 60, 71, 82, 91, 94, 88, 80, 72, 60, 44, 30, 20, 12, 8, 5];
// Made-up spots around downtown Orlando, so the map has streets to show. They are not real lots.
const PLACES = Object.fromEntries([[28.5438, -81.3754], [28.5422, -81.3766], [28.5412, -81.3736], [28.5405, -81.3774], [28.5428, -81.3724], [28.5397, -81.3746]].map(([latitude, longitude], i) => [i + 1, { latitude, longitude }]));

const CAMS = [ // id, name, photo, how busy, minutes since the last scan
  { id: 1, name: "North Lot", busy: 0.76, ...PHOTOS.north, ...DRAWINGS.north },
  { id: 2, name: "Main Entrance", busy: 1.06, ...PHOTOS.main, ...DRAWINGS.main },
  { id: 3, name: "Pool Deck", busy: 1.05, ...PHOTOS.pool, ...DRAWINGS.pool },
  { id: 4, name: "Conference Center", busy: 0.8, ...PHOTOS.conference, ...DRAWINGS.conference },
  { id: 5, name: "Staff Lot", busy: 0.79, late: 48, ...PHOTOS.staff, ...DRAWINGS.staff },
];
const minute = 60000, hour = 60 * minute, day = 24 * hour;
const iso = (t) => new Date(t).toISOString();
const midnight = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const wave = (a) => { const v = Math.sin(a * 12.9898) * 43758.5453; return v - Math.floor(v); };
const start = Date.now();

CAMS.forEach((c) => {
  c.n = c.spots.length;
  c.taken = c.spots.map((b) => !b[4]);
  c.stay = 66 + c.id * 7;
  // Every spot: its place in the row, its row, and its 4 painted corners in the photo.
  const names = spotNames({ width: c.width, height: c.height, preds: c.spots.map(([x1, y1, x2, y2, , ...plan]) => ({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, w: x2 - x1, h: y2 - y1, plan })) });
  c.plan = c.spots.map((b, i) => [...b.slice(5), ...c.marks[names[i]].map((v) => (v * c.width) / 1320)]);
});

// Percent full for one lot at one time. Weekends are busier.
function percent(c, t) {
  const d = new Date(t), h = d.getHours(), m = d.getMinutes() / 60, next = DAY[(h + 1) % 24];
  const weekend = [0, 5, 6].includes(d.getDay()) ? 1.08 : 0.94;
  return Math.max(0, Math.min(100, (DAY[h] + (next - DAY[h]) * m) * c.busy * weekend * (0.96 + 0.08 * wave(midnight(t) / day + c.id))));
}
const carsAnHour = (c, t) => Math.round((percent(c, t) * c.n) / 210);

const stats = [], hours = [];
CAMS.forEach((c) => {
  const end = start - (c.late || 0) * minute;
  let cars = 0, passed = 0;
  // Two weeks of earlier days, only for the Insights page.
  for (let t = midnight(start) - 14 * day; t < midnight(start); t += 15 * minute) { const taken = Math.round((percent(c, t) * c.n) / 100); stats.push({ lot_id: String(c.id), at: iso(t), open_spots: c.n - taken, taken_spots: taken }); }
  for (let t = midnight(start); t <= end; t += 15 * minute) {
    const taken = Math.round((percent(c, t) * c.n) / 100);
    cars += carsAnHour(c, t) / 4; passed += carsAnHour(c, t) * 0.7;
    stats.push({ lot_id: String(c.id), at: iso(t), cars_in: Math.round(cars), passing_cars: Math.round(passed), avg_stay_min: c.stay, open_spots: c.n - taken, taken_spots: taken });
  }
  c.cars = Math.round(cars); c.passed = Math.round(passed);
  for (let d = 59; d >= 0; d--) for (let h = 0; h < 24; h++) {
    const at = new Date(midnight(start)); at.setDate(at.getDate() - d); at.setHours(h);
    const t = at.getTime();
    if (t > end) break;
    const k = carsAnHour(c, t), full = percent(c, t + 30 * minute) / 100;
    hours.push({ lot_id: String(c.id), hr: iso(t), n: 12, first_in: 0, last_in: k, first_pass: 0, last_pass: k * 3, max_full: Math.min(1, full * 1.04), avg_full: full, avg_stay: c.stay + 8 * wave(d + h) });
  }
});

const db = {
  parking_lots: [
    ...CAMS.map((c) => ({ id: c.id, name: c.name, total_spots: c.n, open_spots: c.taken.filter((x) => !x).length, updated_at: iso(start) })),
    { id: 6, name: "Overflow Field", total_spots: 200, open_spots: 162, updated_at: iso(start - 95 * minute) },
  ].map((l) => ({ ...l, ...PLACES[l.id], owner_id: "demo", address: `${l.id * 100} Example Avenue`, price: 6, hours: "6 AM – 11 PM" })),
  lot_team: [
    ["manager", "Manager", 160], ["security", "Manager", 121], ["frontdesk", "Viewer", 88], ["valet", "Viewer", 40], ["events", "Viewer", 9],
  ].map(([name, role, days], i) => ({ id: i + 1, owner_id: "demo", email: `${name}@example.com`, role, created_at: iso(start - days * day) })),
  lot_stats: stats,
};

// A new scan every 20 seconds. The photos stand still, so the counts do too.
function liveRows() {
  const turn = Math.floor((Date.now() - start) / 20000);
  return CAMS.map((c) => {
    const open = c.taken.filter((x) => !x).length;
    return {
      lot_id: String(c.id), cam_name: "Main Camera", cam_order: 1, width: c.width, height: c.height, image_path: String(c.id),
      open_spots: open, taken_spots: c.n - open, cars_in: c.cars, passing_cars: c.passed, avg_stay_min: c.stay,
      updated_at: iso(c.late ? start - c.late * minute : start + turn * 20000 - 4000),
      boxes: c.spots.map((b) => b.slice(0, 5)),
      plan: c.plan,
      drawing: c.drawing,
      moving: c.moving,
    };
  });
}

// A small copy of the database client: only the calls the owner pages use.
function query(name) {
  let rows = () => (name === "lot_live" ? liveRows() : db[name] || []);
  const tests = [], sorts = [];
  let action = null, from = 0, to = Infinity;
  const keep = (r) => tests.every((t) => t(r));
  const run = () => {
    if (action?.insert) {
      if (name === "lot_team" && db.lot_team.some((t) => t.email === action.insert.email)) return { data: null, error: { code: "23505" } };
      (db[name] ||= []).push({ id: Date.now(), created_at: iso(Date.now()), ...action.insert });
      return { data: null, error: null };
    }
    if (action?.update) { rows().filter(keep).forEach((r) => Object.assign(r, action.update)); return { data: null, error: null }; }
    if (action?.remove) { db[name] = rows().filter((r) => !keep(r)); return { data: null, error: null }; }
    const out = rows().filter(keep).map((r) => ({ ...r }));
    out.sort((a, b) => { for (const k of sorts) if (a[k] !== b[k]) return a[k] < b[k] ? -1 : 1; return 0; });
    return { data: out.slice(from, to + 1), error: null };
  };
  const q = {
    select: () => q,
    eq: (k, v) => { tests.push((r) => String(r[k]) === String(v)); return q; },
    ilike: (k, v) => { tests.push((r) => String(r[k]).toLowerCase() === v.toLowerCase()); return q; },
    in: (k, v) => { const set = new Set(v.map(String)); tests.push((r) => set.has(String(r[k]))); return q; },
    gte: (k, v) => { tests.push((r) => r[k] >= v); return q; },
    lte: (k, v) => { tests.push((r) => r[k] <= v); return q; },
    or: (text) => { const ids = new Set([...text.matchAll(/lot_id\.eq\.([^,]+)/g)].map((m) => m[1])); tests.push((r) => ids.has(r.lot_id)); return q; },
    order: (k) => { sorts.push(k); return q; },
    range: (a, b) => { from = a; to = b; return q; },
    limit: () => q,
    insert: (v) => { action = { insert: v }; return q; },
    update: (v) => { action = { update: v }; return q; },
    delete: () => { action = { remove: true }; return q; },
    then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
  };
  q.source = (list) => { rows = () => list; return q; };
  return q;
}

export const supabase = {
  from: query,
  rpc: (_, { p_lots, p_since }) => query("hours").source(hours).in("lot_id", p_lots).gte("hr", p_since),
  auth: { getSession: async () => ({ data: { session: { user: { id: "demo" } } } }) },
  storage: { from: () => ({ createSignedUrls: async (paths) => ({ data: paths.map((path) => ({ path, error: null, signedUrl: CAMS.find((c) => String(c.id) === path).uri })) }) }) },
  functions: { invoke: async (_, { body }) => (body.action === "status"
    ? { data: { price: 149, testMode: false, plan: { status: "active", next_bill: iso(start + 17 * day), card_last4: "4242" } } }
    : { data: { error: "Not part of the demo. On the real site this opens your card and invoices." } }) },
};
