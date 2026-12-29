// Live camera data from the Lot Box (the small computer at the lot).
// The Lot Box saves each camera's newest scan in the "lot_live" table and its photo in the "lot-cams" storage folder.
// Camera 1 of lot 5 is saved as "5", camera 2 as "5:2", camera 3 as "5:3", and so on.
import { supabase } from "./supabaseClient";

const FRESH_MS = 5 * 60 * 1000; // no scan for 5 minutes = camera is offline

// A camera that hasn't sent anything for 5 minutes is "offline": we still show its last picture.
function toCam(data) {
  if (!data || !data.updated_at) return null;
  const t = Date.parse(data.updated_at);
  if (!t) return null;
  return {
    offline: Date.now() - t > FRESH_MS,
    dark: data.open_spots === -1, // the Lot Box sends -1 when it is too dark to see
    key: data.lot_id,
    name: data.cam_name || "Camera " + (data.cam_order || 1),
    order: data.cam_order || 1,
    photo: data.image_path || "", uri: null, // see addPhotos
    width: data.width || 1, height: data.height || 1,
    preds: (data.boxes || []).map(([x1, y1, x2, y2, empty], i) => ({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, w: x2 - x1, h: y2 - y1, empty: !!empty, plan: data.plan?.length === data.boxes.length ? data.plan[i] : null })),
    moving: data.moving || [], // cars driving by, [left, top, right, bottom]. Never counted as open or taken
    time: new Date(t),
    carsIn: data.cars_in || 0, carsOut: data.cars_out || 0, avgStay: data.avg_stay_min,
  };
}

// Camera photos are private: only the lot's owner, their team and Park Aura get a link, and it stops working after an hour.
// Everyone else (drivers, visitors) gets no photo, only the counts and the diagram.
const links = new Map(); // account + photo + scan time -> { uri, until }, so the same photo isn't asked for twice
async function addPhotos(cams) {
  try {
    const { data: me } = await supabase.auth.getSession();
    if (!me || !me.session) { links.clear(); return cams; }
    const keyOf = (c) => me.session.user.id + " " + c.photo + " " + c.time.getTime(); // links are never shared between accounts
    const need = [];
    for (const c of cams) {
      const had = links.get(keyOf(c));
      if (had && had.until > Date.now()) c.uri = had.uri; else if (c.photo) need.push(c);
    }
    if (need.length === 0) return cams;
    const { data } = await supabase.storage.from("lot-cams").createSignedUrls(need.map((c) => c.photo), 3600);
    if (links.size > 200) links.clear();
    (data || []).forEach((d) => {
      const c = need.find((x) => x.photo === d.path);
      if (!c || d.error || !d.signedUrl) return;
      c.uri = d.signedUrl;
      links.set(keyOf(c), { uri: c.uri, until: Date.now() + 50 * 60 * 1000 });
    });
  } catch (e) {}
  return cams;
}

// Every live camera of a lot, in camera order. Empty list = no camera is sending.
export async function fetchLiveCams(lotId) {
  try {
    const id = String(lotId);
    const { data, error } = await supabase.from("lot_live").select("*").or(`lot_id.eq.${id},lot_id.like.${id}:*`);
    if (error || !data) return [];
    return addPhotos(data.map(toCam).filter(Boolean).sort((a, b) => a.order - b.order));
  } catch (e) {
    return [];
  }
}

// A new lot with no camera yet: the spots its owner approved on the photo, so the drawing matches that photo from day one.
// Only the owner can read them. Nobody knows yet which ones are open.
export async function fetchApprovedSpots(lotId) {
  try {
    const { data } = await supabase.from("lot_spots").select("cam_order, spots").eq("lot_id", lotId).order("cam_order");
    return (data || []).filter((d) => d.spots && d.spots.length).map((d) => {
      const height = 1000, width = height * (d.spots[0].ratio || 16 / 9);
      return { key: "new" + d.cam_order, name: "Camera " + d.cam_order, width, height, moving: [], preds: d.spots.map(({ box: [x1, y1, x2, y2] }) => ({ x: ((x1 + x2) / 2) * width, y: ((y1 + y2) / 2) * height, w: (x2 - x1) * width, h: (y2 - y1) * height, empty: false, plan: null })) };
    });
  } catch (e) {
    return [];
  }
}

// One rule for "how many spots are open", used by the map pins, the Live list, the Lot View and the Diagram:
// only cameras that sent a scan in the last 5 minutes AND could see (not too dark) are counted.
export function camCounts(cams) {
  const seeing = (cams || []).filter((c) => !c.offline && !c.dark);
  if (seeing.length === 0) return null;
  return {
    open: seeing.reduce((s, c) => s + c.preds.filter((p) => p.empty).length, 0),
    total: seeing.reduce((s, c) => s + c.preds.length, 0),
    updated_at: new Date(Math.max(...seeing.map((c) => c.time.getTime()))).toISOString(),
  };
}

// "live" = a camera is counting, "dark" = cameras are on but it's too dark to see,
// "offline" = no camera sent anything for 5 minutes, null = this lot has no cameras.
export function camStatus(cams) {
  if (!cams || cams.length === 0) return null;
  if (cams.some((c) => !c.offline && !c.dark && c.preds.length > 0)) return "live";
  if (cams.some((c) => !c.offline && c.dark)) return "dark";
  return "offline";
}

// Adds the best count to each lot. Lots with cameras only ever show the camera's number:
// if the camera is offline or it's too dark, open_spots is null and count_source says why.
// Lots without cameras keep the owner's own numbers (count_source "owner").
export async function withBestCounts(lots) {
  if (!lots.length) return lots;
  let rows = [];
  try {
    const ids = lots.map((l) => String(l.id));
    const { data } = await supabase.from("lot_live").select("*").or(ids.map((i) => `lot_id.eq.${i},lot_id.like.${i}:*`).join(","));
    rows = data || [];
  } catch (e) {}
  const cams = rows.map(toCam).filter(Boolean);
  return lots.map((lot) => {
    const id = String(lot.id);
    const mine = cams.filter((c) => c.key === id || c.key.startsWith(id + ":"));
    const owner = { owner_open_spots: lot.open_spots, owner_total_spots: lot.total_spots, owner_updated_at: lot.updated_at };
    const status = camStatus(mine);
    if (!status) return { ...lot, ...owner, count_source: "owner" };
    const cc = camCounts(mine);
    if (status === "live" && cc) return { ...lot, ...owner, open_spots: cc.open, total_spots: cc.total, updated_at: cc.updated_at, count_source: "camera" };
    const newest = new Date(Math.max(...mine.map((c) => c.time.getTime()))).toISOString();
    return { ...lot, ...owner, open_spots: null, updated_at: newest, count_source: status };
  });
}

// Words for a lot whose camera can't count right now (list, map pin, popup).
export function noCountText(lot) {
  if (lot.count_source === "dark") return "Too Dark For The Camera Right Now";
  if (lot.count_source === "offline") return "Camera Offline Since " + lastSeenText(new Date(lot.updated_at));
  return "";
}
export function noCount(lot) {
  return lot.count_source === "dark" || lot.count_source === "offline";
}

// Just the first camera (older screens use this).
export async function fetchLive(lotId) {
  const cams = await fetchLiveCams(lotId);
  return cams[0] || null;
}

// "9:57 PM" today, or "Dec 12, 9:57 PM" for an older day.
export function lastSeenText(date) {
  const time = date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  if (new Date().toDateString() === date.toDateString()) return time;
  return date.toLocaleDateString([], { month: "short", day: "numeric" }) + ", " + time;
}

export function agoText(date) {
  const s = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (s < 60) return s + " Sec Ago";
  const m = Math.round(s / 60);
  return m + " Min Ago";
}

// ---------- Diagram built from the camera ----------
// With marked spots, the Lot Box sends a plan: [place in its row, row] for each spot, worked out once from the painted lines.
// Then the drawing never changes when cars come and go. Without a plan, the rows are worked out from the boxes in the photo.
// When the rows clearly run up the photo or on a slant, they are followed that way instead of left to right.
const plans = new WeakMap(); // worked out once for each scan
function planOf(cam) {
  if (!plans.has(cam)) plans.set(cam, !cam.preds.length ? null : cam.preds.every((p) => p.plan?.length === 2) ? cam.preds.map((p) => p.plan) : steepPlan(cam));
  return plans.get(cam);
}

// Rows that run up the photo or on a slant: [place in its row, row] for each spot, or null when the rows run left to right.
// Row 0 is the one furthest left and place 0 is at the top, just like in the photo.
function steepPlan(cam) {
  const spots = cam.preds.map((p, i) => ({ i, x: p.x, y: p.y, w: p.w, s: Math.sqrt(p.w * p.h) }));
  if (spots.length < 6) return null;
  const apart = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  for (const a of spots) a.z = median([...spots].sort((b, c) => apart(a, b) - apart(a, c)).slice(0, 5).map((b) => b.s)); // how big a spot is around here
  let best = null;
  for (let turn = 25; turn <= 155; turn += 5) {
    const links = [];
    for (const a of spots) for (const b of spots) {
      if (b.y <= a.y) continue;
      const far = (2 * apart(a, b)) / (a.z + b.z), off = Math.abs((Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI - turn);
      if (far < 3.5 && off < 40) links.push({ a, b, cost: far * (1 + (1.2 * off) / 40) });
    }
    links.sort((x, y) => x.cost - y.cost);
    const next = new Map(), before = new Map();
    let cost = 0;
    for (const l of links) if (!next.has(l.a) && !before.has(l.b)) { next.set(l.a, l.b); before.set(l.b, l.a); cost += l.cost; }
    const rows = spots.filter((a) => !before.has(a)).map((a) => { const row = []; for (let x = a; x; x = next.get(x)) row.push(x); return row; });
    const score = rows.length + cost / Math.max(1, next.size);
    if (!best || score < best.score) best = { score, rows, turn };
  }
  // Only when it explains the lot much better than rows from left to right.
  if (best.rows.length > 0.7 * flatRows(cam).length) return null;
  // Pieces of one row on both sides of a tree or an island belong together.
  const rows = best.rows, dir = { x: Math.cos((best.turn * Math.PI) / 180), y: Math.sin((best.turn * Math.PI) / 180) };
  const step = (row, end) => {
    if (row.length < 2) return { x: dir.x * row[0].z, y: dir.y * row[0].z };
    const k = end ? row.length - 1 : 0, j = end ? Math.max(0, k - 3) : Math.min(row.length - 1, 3), n = k - j;
    return { x: (row[k].x - row[j].x) / n, y: (row[k].y - row[j].y) / n };
  };
  for (;;) {
    let join = null;
    for (const a of rows) for (const b of rows) {
      if (a === b) continue;
      const p = a[a.length - 1], q = b[0], u = a.length > 1 ? step(a, true) : step(b, false), long = Math.hypot(u.x, u.y);
      const along = ((q.x - p.x) * u.x + (q.y - p.y) * u.y) / long / long, off = Math.abs((q.x - p.x) * u.y - (q.y - p.y) * u.x) / long / ((p.z + q.z) / 2);
      if (along > 0.5 && along < 6 && off < 0.2 + 0.15 * along && (!join || off < join.off)) join = { a, b, off };
    }
    if (!join) break;
    join.a.push(...join.b); rows.splice(rows.indexOf(join.b), 1);
  }
  const steps = rows.map((row) => row.slice(1).map((s, k) => apart(row[k], s)));
  const parts = rows.map((row, r) => {
    let at = 0;
    row.forEach((s, k) => {
      if (k) { const near = [...steps[r].slice(Math.max(0, k - 3), k - 1), ...steps[r].slice(k, k + 2)], much = near.length > 1 ? steps[r][k - 1] / median(near) : 1; at += much >= 1.6 ? Math.min(Math.round(much), 6) : 1; }
      s.at = at;
    });
    return row;
  });
  // What a row has at one height of the photo. Past its ends, the row goes on the same way.
  const level = (row, y, key) => {
    if (row.length < 2) return key === "at" ? row[0].at + (y - row[0].y) / (dir.y * row[0].z) : row[0][key] + (key === "x" ? ((y - row[0].y) * dir.x) / dir.y : 0);
    let k = row.findIndex((s) => s.y > y); k = Math.min(row.length - 1, Math.max(1, k < 0 ? row.length : k));
    const a = row[k - 1], b = row[k], t = (y - a.y) / Math.max(1, b.y - a.y);
    return a[key] + (key === "w" ? Math.min(1, Math.max(0, t)) : t) * (b[key] - a[key]);
  };
  const shared = (a, b) => { const lo = Math.max(a[0].y, b[0].y), hi = Math.min(a[a.length - 1].y, b[b.length - 1].y); return lo < hi ? [0.1, 0.3, 0.5, 0.7, 0.9].map((t) => lo + t * (hi - lo)) : [(lo + hi) / 2]; };
  const middle = parts.reduce((t, r) => t + r.reduce((n, s) => n + s.y, 0), 0) / spots.length;
  parts.sort((a, b) => level(a, middle, "x") - level(b, middle, "x"));
  const plan = [];
  let line = 0, shift = 0, joined = false;
  parts.forEach((row, r) => {
    if (r) {
      const last = parts[r - 1], ys = shared(last, row);
      shift += Math.round(median(ys.map((y) => level(last, y, "at") - level(row, y, "at"))));
      joined = !joined && median(ys.map((y) => (level(row, y, "x") - level(last, y, "x")) / ((level(row, y, "w") + level(last, y, "w")) / 2))) < 1.35; // never more than two rows touching
      line += joined ? 1 : 2;
    }
    row.forEach((s) => { plan[s.i] = [s.at + shift, line]; });
  });
  const first = Math.min(...plan.map((p) => p[0]));
  return plan.map(([at, row]) => [at - first, row]);
}

// Groups the spots the AI found into rows (back of the lot first), left to right,
// so the diagram always shows the same spots as the camera.
// Spots in one row stand on the same line, so rows are matched by the bottom of each box: boxes on open spots are much shorter than boxes on cars.
// It follows each row from one spot to the next, because rows often slope or curve in the photo.
const spotItems = (cam) => cam.preds.map((p, i) => ({ i, cx: p.x, cy: p.y + p.h / 2, h: p.h, w: p.w, empty: p.empty }));
export function diagramRows(cam) {
  const plan = planOf(cam);
  if (!plan) return flatRows(cam);
  const rows = new Map();
  spotItems(cam).forEach((it, i) => { const [at, row] = plan[i]; rows.set(row, [...(rows.get(row) || []), { ...it, at, row }]); });
  return [...rows.keys()].sort((a, b) => a - b).map((r) => rows.get(r).sort((a, b) => a.at - b.at));
}

// Rows that run from left to right in the photo.
function flatRows(cam) {
  const items = spotItems(cam);
  const links = [];
  for (const a of items) for (const b of items) {
    const dx = b.cx - a.cx, dy = Math.abs(b.cy - a.cy), h = Math.max(a.h, b.h), w = (a.w + b.w) / 2;
    if (dx > 0.25 * w && dx < 4 * w && dy < 0.45 * h) links.push({ a, b, cost: dx / w + (3 * dy) / h });
  }
  links.sort((x, y) => x.cost - y.cost);
  const right = new Map(), left = new Map();
  for (const { a, b } of links) if (!right.has(a) && !left.has(b)) { right.set(a, b); left.set(b, a); }
  let rows = items.filter((it) => !left.has(it)).map((it) => { const r = []; for (let x = it; x; x = right.get(x)) r.push(x); return r; });
  // A lone spot or two joins the row it sits beside, unless that row already has a spot there.
  const heightAt = (row, x) => row.reduce((n, it) => (Math.abs(it.cx - x) < Math.abs(n.cx - x) ? it : n));
  rows.sort((a, b) => b.length - a.length);
  const kept = [];
  for (const row of rows) {
    const home = row.length < 3 && kept.map((k) => ({ k, off: Math.max(...row.map((it) => { const n = heightAt(k, it.cx); return Math.abs(n.cx - it.cx) < 0.5 * Math.min(n.w, it.w) ? Infinity : Math.abs(n.cy - it.cy) / Math.max(n.h, it.h); })) })).sort((a, b) => a.off - b.off)[0];
    if (home && home.off < 0.7) home.k.push(...row); else kept.push([...row]);
  }
  const middle = (r) => r.reduce((s, it) => s + it.cy, 0) / r.length;
  return kept.sort((a, b) => middle(a) - middle(b)).map((r) => r.sort((a, b) => a.cx - b.cx));
}

const median = (list) => { const s = [...list].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

// The lot from straight above, worked out from the photo. Everything is measured in spots:
// "at" is how far a spot is from the left edge, so an empty stretch in the photo is a gap here too.
// "lane" says if cars drive between this row and the next one, or if the two rows touch.
export function lotPlan(cam) {
  if (planOf(cam)) {
    const rows = diagramRows(cam), first = Math.min(...rows.map((r) => r[0].at));
    return {
      rows: rows.map((r, k) => ({ spots: r.map((s) => ({ ...s, at: s.at - first })), lane: !rows[k + 1] || rows[k + 1][0].row - r[0].row > 1 })), // rows one apart touch
      width: Math.max(...rows.map((r) => r[r.length - 1].at)) - first + 1,
    };
  }
  const rows = diagramRows(cam).map((spots) => {
    const steps = spots.slice(1).map((s, k) => s.cx - spots[k].cx);
    // Spots look smaller far away, so each step is compared with the steps around it.
    const usual = (k) => (steps.length > 2 ? median([...steps.slice(Math.max(0, k - 2), k), ...steps.slice(k + 1, k + 3)]) : median(spots.map((s) => s.w)) * 1.05);
    const pitch = steps.length > 2 ? median(steps) : usual(0);
    let at = Math.round((spots[0].cx - cam.width / 2) / pitch); // whole spots, so rows line up
    const placed = spots.map((s, k) => {
      if (k) { const step = steps[k - 1] / usual(k - 1); at += step >= 1.5 ? Math.min(Math.round(step), 5) : 1; }
      return { ...s, at };
    });
    return { spots: placed, cy: spots.reduce((t, s) => t + s.cy, 0) / spots.length, h: Math.max(median(spots.map((s) => s.h)), median((spots.some((s) => !s.empty) ? spots.filter((s) => !s.empty) : spots).map((s) => s.h))) };
  });
  // The longest row sets how wide the lot is. A short row far away slides in to fit.
  const end = (r) => r.spots[r.spots.length - 1].at;
  const long = Math.max(0, ...rows.map((r) => r.spots.length)) / 2;
  const main = rows.filter((r) => r.spots.length >= long).sort((a, b) => end(b) - b.spots[0].at - end(a) + a.spots[0].at)[0];
  rows.forEach((r) => {
    const by = r.spots[0].at < main.spots[0].at ? main.spots[0].at - r.spots[0].at : Math.min(0, Math.max(end(main) - end(r), main.spots[0].at - r.spots[0].at));
    r.spots.forEach((s) => { s.at += by; });
  });
  const first = Math.min(...rows.map((r) => r.spots[0].at));
  let joined = false; // never more than two rows touching: cars have to get out
  rows.forEach((r, k) => {
    r.spots.forEach((s) => { s.at -= first; });
    const next = rows[k + 1];
    r.lane = !next || joined || (next.cy - r.cy) / ((r.h + next.h) / 2) > 1.35;
    joined = !r.lane;
    // An island that cuts through two touching rows is the same size in both.
    const gap = (row) => row.spots.findIndex((s, i) => i > 0 && s.at - row.spots[i - 1].at > 1);
    const a = gap(r), b = joined ? gap(next) : -1;
    if (a > 0 && b > 0) {
      const extra = (r.spots[a].at - r.spots[a - 1].at) - (next.spots[b].at - next.spots[b - 1].at);
      const wide = extra > 0 ? r.spots.slice(a) : next.spots.slice(b);
      if (Math.abs(extra) === 1) wide.forEach((s) => { s.at -= 1; });
    }
  });
  return { rows, width: Math.max(...rows.map(end)) + 1 };
}

// The finished drawing of the lot, the same for the owner page, the Wall Screen, the lot view and the app.
// It is lined up with the photo next to it: rows that run up the photo run up here too, left stays left and top stays top.
// It is always drawn straight. Sizes are in drawing units: a spot is 46 by 78.
// shape: how wide the space for it is, compared with its height. Driving lanes get wider to fill it, up to their real width.
export const DRAW = { W: 46, H: 78, LANE: 40, WIDE: 94, SIDE: 34, TOUCH: 4, EDGE: 12 };
export function lotDrawing(cam, shape = 0) {
  const { W, H, LANE, WIDE, SIDE, TOUCH, EDGE } = DRAW, plan = lotPlan(cam), names = spotNames(cam), n = plan.rows.length;
  if (!n) return { width: 0, height: 0, turned: false, spots: [], letters: [], lanes: [] };
  const face = facing(cam, plan);
  // Each row keeps its letter, also when it is drawn from the other side.
  let rows = plan.rows.map((r, k) => ({ spots: r.spots, touch: k < n - 1 && !r.lane, letter: ROW_LETTERS[k] || "Z" }));
  if (face.rowsBack) rows = rows.map((r, k) => ({ ...rows[n - 1 - k], touch: k < n - 1 && rows[n - 2 - k].touch }));
  const long = plan.width * W + SIDE * 2;
  // Cars reach every row from a lane: between rows, and outside of two rows that touch.
  const before = rows[0].touch, after = n === 1 || rows[n - 2].touch, pairs = rows.filter((r) => r.touch).length;
  const count = n - 1 - pairs + (before ? 1 : 0) + (after ? 1 : 0), rest = n * H + pairs * TOUCH + (before ? 0 : EDGE) + (after ? 0 : EDGE);
  const lane = shape ? Math.max(LANE, Math.min(WIDE, ((face.turned ? long * shape : long / shape) - rest) / count)) : LANE;
  let deep = before ? lane : EDGE;
  const lines = before ? [lane / 2] : [], spots = [], letters = [];
  rows.forEach((r, k) => {
    letters.push({ letter: r.letter, x: SIDE / 2, y: deep + H / 2 });
    r.spots.forEach((s) => spots.push({ i: s.i, empty: s.empty, name: names[s.i], x: SIDE + (face.placesBack ? plan.width - 1 - s.at : s.at) * W, y: deep, w: W, h: H, open: r.touch ? "start" : "end" }));
    deep += H;
    if (r.touch) deep += TOUCH;
    else if (k < n - 1 || after) { lines.push(deep + lane / 2); deep += lane; }
    else deep += EDGE;
  });
  const lanes = lines.map((y) => ({ x1: 14, y1: y, x2: long - 14, y2: y }));
  if (!face.turned) return { width: long, height: deep, turned: false, spots, letters, lanes };
  return {
    width: deep, height: long, turned: true,
    spots: spots.map((s) => ({ ...s, x: s.y, y: s.x, w: H, h: W })),
    letters: letters.map((l) => ({ ...l, x: l.y, y: l.x })),
    lanes: lanes.map((l) => ({ x1: l.y1, y1: l.x1, x2: l.y2, y2: l.x2 })),
  };
}

// Which way the drawing has to face to match the photo. It looks at how a spot moves in the photo
// when you go one place along its row, and when you go one row further.
function facing(cam, plan) {
  const list = plan.rows.flatMap((r, k) => r.spots.map((s) => ({ x: cam.preds[s.i].x, y: cam.preds[s.i].y, at: s.at, row: k })));
  const mean = (f) => list.reduce((t, s) => t + f(s), 0) / list.length;
  const mid = { x: mean((s) => s.x), y: mean((s) => s.y), at: mean((s) => s.at), row: mean((s) => s.row) };
  const both = (a, b) => mean((s) => (s[a] - mid[a]) * (s[b] - mid[b]));
  const aa = both("at", "at"), rr = both("row", "row"), ar = both("at", "row"), det = aa * rr - ar * ar;
  const unit = (v) => { const n = Math.hypot(v.x, v.y); return n ? { x: v.x / n, y: v.y / n } : { x: 0, y: 0 }; };
  const slope = (p, q, pp, qq) => (det > 1e-6 ? (both(p, "@") * qq - both(q, "@") * ar) / det : pp > 0 ? both(p, "@") / pp : 0);
  const solve = (key) => { list.forEach((s) => { s["@"] = s[key]; }); mid["@"] = mid[key]; return [slope("at", "row", aa, rr), slope("row", "at", rr, aa)]; };
  const [ax, rx] = solve("x"), [ay, ry] = solve("y"), along = unit({ x: ax, y: ay }), across = unit({ x: rx, y: ry });
  const turned = Math.abs(along.y) + Math.abs(across.x) > Math.abs(along.x) + Math.abs(across.y) + 0.1;
  return { turned, placesBack: (turned ? along.y : along.x) < -1e-9, rowsBack: (turned ? across.x : across.y) < -1e-9 };
}

export const ROW_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";

// Spot names like "A1", "F4": row letter (back row = A) + place in the row, left to right.
// The same name is used on the camera photo and on the diagram.
export function spotNames(cam) {
  const names = {};
  diagramRows(cam).forEach((items, r) => items.forEach((it, k) => { names[it.i] = (ROW_LETTERS[r] || "Z") + (k + 1); }));
  return names;
}

// The open spot closest to the bottom of the photo (closest to the camera / entrance).
export function nearestOpen(cam) {
  let best = null;
  cam.preds.forEach((p, i) => { if (p.empty && (best === null || p.y + p.h / 2 > cam.preds[best].y + cam.preds[best].h / 2)) best = i; });
  return best;
}
