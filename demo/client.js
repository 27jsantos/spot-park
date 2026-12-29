// Stands in for the real database in the demo. Everything lives in memory: a refresh starts over.
import photo from "./lot-photo.jpg?inline";
import { scene, spotBoxes, WIDTH, HEIGHT } from "./scene";

export const cameFromReset = false, badEmailLink = false;
export const demoUser = { id: "demo", email: "you@example.com" };

const PHOTO = [[102.0, 193.3, 158.2, 240.3, 0], [163.1, 191.9, 213.0, 240.3, 0], [293.2, 187.6, 345.9, 238.2, 0], [423.3, 187.6, 469.0, 237.5, 0], [606.1, 201.0, 640.5, 237.5, 0], [120.2, 253.0, 214.5, 331.7, 0], [215.9, 272.0, 289.0, 327.5, 0], [302.3, 264.2, 376.9, 328.9, 0], [396.6, 265.6, 462.0, 328.2, 0], [578.7, 262.8, 647.6, 333.8, 0], [826.2, 260.0, 899.3, 343.7, 0], [0.0, 318.4, 80.2, 405.5, 0], [66.8, 307.1, 168.0, 404.8, 0], [184.2, 314.8, 274.9, 402.7, 0], [288.3, 314.8, 364.2, 388.6, 0], [376.2, 302.2, 454.9, 404.1, 0], [476.0, 324.0, 554.8, 405.5, 0], [590.6, 302.2, 678.5, 409.7, 0], [783.3, 319.1, 885.9, 402.7, 0], [216.6, 220.0, 296.0, 247.4, 1], [345.2, 220.0, 414.8, 248.1, 1], [474.6, 220.7, 542.1, 248.8, 1], [534.4, 221.4, 606.8, 249.5, 1], [831.8, 226.3, 900.0, 250.9, 1], [40.1, 295.9, 132.9, 314.8, 1], [471.8, 298.7, 566.0, 346.5, 1], [0.0, 201.0, 44.3, 244.6, 0], [0.0, 263.5, 38.0, 324.7, 0]];
// How full a normal lot is each hour of the day, in percent.
const DAY = [4, 3, 3, 3, 4, 8, 18, 34, 48, 60, 71, 82, 91, 94, 88, 80, 72, 60, 44, 30, 20, 12, 8, 5];
// Made-up spots around downtown Orlando, so the map has streets to show. They are not real lots.
const PLACES = Object.fromEntries([[28.5438, -81.3754], [28.5422, -81.3766], [28.5412, -81.3736], [28.5405, -81.3774], [28.5428, -81.3724], [28.5397, -81.3746]].map(([latitude, longitude], i) => [i + 1, { latitude, longitude }]));

const CAMS = [ // id, name, spots, rows, how busy, percent full now, minutes since the last scan
  { id: 1, name: "North Lot", n: 28, busy: 0.93, now: 75 },
  { id: 2, name: "Main Entrance", n: 48, rows: 4, busy: 1, now: 85 },
  { id: 3, name: "Pool Deck", n: 30, rows: 3, busy: 1.05, now: 93 },
  { id: 4, name: "Conference Center", n: 60, rows: 4, busy: 0.82, now: 70 },
  { id: 5, name: "Staff Lot", n: 24, rows: 2, busy: 0.85, now: 71, late: 48 },
];
const minute = 60000, hour = 60 * minute, day = 24 * hour;
const iso = (t) => new Date(t).toISOString();
const midnight = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const wave = (a) => { const v = Math.sin(a * 12.9898) * 43758.5453; return v - Math.floor(v); };
const start = Date.now();

CAMS.forEach((c) => {
  c.boxes = c.rows ? spotBoxes(c.n, c.rows) : PHOTO.map((b) => b.slice(0, 4));
  if (!c.rows) c.taken = PHOTO.map((b) => !b[4]);
  else {
    const open = c.n - Math.round((c.n * c.now) / 100);
    const order = c.boxes.map((_, i) => i).sort((a, b) => wave(a + c.id * 77) - wave(b + c.id * 77));
    c.taken = c.boxes.map((_, i) => order.indexOf(i) >= open);
  }
  c.stay = 66 + c.id * 7;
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

// Every 20 seconds a car comes or goes in the drawn lots.
let turn = 0;
function liveRows() {
  const now = Math.floor((Date.now() - start) / 20000);
  while (turn < now) {
    turn++;
    const c = CAMS[1 + (turn % 3)], open = c.taken.filter((x) => !x).length;
    const leaving = open < 2 || (open < c.n * 0.4 && wave(turn) > 0.5);
    const spots = c.taken.map((x, i) => (x === leaving ? i : -1)).filter((i) => i >= 0);
    const i = spots[Math.floor(wave(turn + 9) * spots.length)];
    c.taken[i] = !leaving; c.moved = turn;
    if (!leaving) c.cars++;
  }
  return CAMS.map((c) => {
    const open = c.taken.filter((x) => !x).length;
    return {
      lot_id: String(c.id), cam_name: "Main Camera", cam_order: 1, width: WIDTH, height: HEIGHT, image_path: String(c.id),
      open_spots: open, taken_spots: c.n - open, cars_in: c.cars, passing_cars: c.passed, avg_stay_min: c.stay,
      updated_at: iso(c.late ? start - c.late * minute : start + turn * 20000 - 4000),
      boxes: c.boxes.map((b, i) => [...b, c.taken[i] ? 0 : 1]),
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
  storage: { from: () => ({ createSignedUrls: async (paths) => ({ data: paths.map((path) => {
    const c = CAMS.find((x) => String(x.id) === path);
    if (c.rows && c.drawn !== (c.moved || 0)) { c.picture = scene(c.boxes, c.taken, c.id); c.drawn = c.moved || 0; }
    return { path, error: null, signedUrl: c.rows ? c.picture : photo };
  }) }) }) },
  functions: { invoke: async (_, { body }) => (body.action === "status"
    ? { data: { price: 149, testMode: false, plan: { status: "active", next_bill: iso(start + 17 * day), card_last4: "4242" } } }
    : { data: { error: "Not part of the demo. On the real site this opens your card and invoices." } }) },
};
