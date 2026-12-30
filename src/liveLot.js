// Live camera data from the Lot Box (the small computer at the lot).
// The Lot Box saves each camera's newest scan in the "lot_live" table and its photo in the "lot-cams" storage folder.
// Camera 1 of lot 5 is saved as "5", camera 2 as "5:2", camera 3 as "5:3", and so on.
import { supabase } from "./supabaseClient";
import { SCENES } from "./lotScenes";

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
    offSpot: data.off_spot || [], // cars parked where there is no spot, boxes like moving. They have their own count, never open or taken
    drawing: data.drawing || SCENES[data.lot_id]?.drawing || null, // a lot's own finished drawing, with trees and islands. Only when someone made one for it
    scene: SCENES[data.lot_id] || (data.plants?.length ? { plants: data.plants } : null), // what is really around its spots, marked by hand from its photo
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
// photos: false = don't even ask for the photos (the driver side).
export async function fetchLiveCams(lotId, { photos = true } = {}) {
  try {
    const id = String(lotId);
    const { data, error } = await supabase.from("lot_live").select("*").or(`lot_id.eq.${id},lot_id.like.${id}:*`);
    if (error || !data) return [];
    const cams = data.map(toCam).filter(Boolean).sort((a, b) => a.order - b.order);
    return photos ? addPhotos(cams) : cams;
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
      return { key: "new" + d.cam_order, name: "Camera " + d.cam_order, width, height, moving: [], offSpot: [], scene: d.spots[0].plants?.length ? { plants: d.spots[0].plants } : null, preds: d.spots.map(({ box: [x1, y1, x2, y2] }) => ({ x: ((x1 + x2) / 2) * width, y: ((y1 + y2) / 2) * height, w: (x2 - x1) * width, h: (y2 - y1) * height, empty: false, plan: null })) };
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
// With marked spots, the Lot Box sends a plan: [place in its row, row] for each spot, and maybe its 4 painted corners in the photo, worked out once from the painted lines.
// Then the drawing never changes when cars come and go. Without a plan, the rows are worked out from the boxes in the photo.
// When the rows clearly run up the photo or on a slant, they are followed that way instead of left to right.
const plans = new WeakMap(); // worked out once for each scan
function planOf(cam) {
  if (!plans.has(cam)) plans.set(cam, !cam.preds.length ? null : cam.preds.every((p) => p.plan?.length >= 2) ? cam.preds.map((p) => p.plan) : steepPlan(cam));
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
// It faces the way the photo does: every row keeps its place and its angle, and spots lean the way they do in the photo.
// All spots of a lot are the same size, rows that touch stand back to back, and a car fits in every lane. No two spots ever overlap.
// room: the space for it in pixels, { width, height }. Without a height, the drawing is as tall as it needs to be.
// most: the widest a spot may get. cars: also draw the cars that are not in a spot.
// "small" is the smallest a spot may get: a very wide lot then becomes wider than the room, and slides sideways.
// Gives { width, height, font, scale, left, top, spots, cars, scene }.
// A spot: { i, name, empty, x, y, q, wide, long, turn, stop, gray }. x and y are the middle, q the 4 corners (painted lines go from 0 to 1 and from 3 to 2),
// turn is which way the car's front points (0 = up), and stop is the wheel stop in front of it, [x1, y1, x2, y2].
// scene is in the units of the drawing itself: draw it at "translate(left, top) scale(scale)".
export function lotDrawing(cam, room = { width: 600 }, small = 0) {
  if (!cam.preds.length) return { width: room.width, height: room.height || 0, spots: [], cars: [], scene: null, font: 0, scale: 1, left: 0, top: 0 };
  const names = spotNames(cam), lay = layoutOf(cam, names), { pitch } = lay, shapes = cam.preds.map((_, i) => lay.spots[names[i]]);
  const cars = room.cars ? lay.cars && cam.moving?.length ? lay.cars.map((c) => ({ kind: "moving", ...c })) : looseCars(cam, shapes, pitch, lay.trees || []) : [];
  // Room for a lane, also where no car drives right now, so the drawing stays still. The spots stay in the middle.
  const all = [...shapes.flatMap((s) => s.q), ...(lay.room || [])], edge = Math.min(12, 0.03 * room.width), box = around(all), more = around([...all, ...(room.cars ? lay.beside || [] : []), ...cars.flatMap((c) => c.q)]);
  const sx = lay.room ? 0 : Math.max(box.left - more.left, more.right - box.right), sy = lay.room ? 0 : Math.max(box.top - more.top, more.bottom - box.bottom);
  const area = lay.room ? more : box, left = area.left - sx, top = area.top - sy, wide = area.right + sx - left, tall = area.bottom + sy - top;
  let k = Math.min((room.width - edge * 2) / wide, room.height ? (room.height - edge * 2) / tall : Infinity, (room.most || 60) / pitch);
  if (k < (0.85 * small) / pitch) k = small / pitch; // almost fits: a little smaller, so nothing has to slide
  const width = Math.max(room.width, wide * k + edge * 2), height = Math.max(room.height || 0, tall * k + edge * 2);
  const ox = (width - wide * k) / 2 - left * k, oy = (height - tall * k) / 2 - top * k, put = ([x, y]) => [x * k + ox, y * k + oy];
  const place = (s) => { const [x, y] = put([s.x, s.y]); return { ...s, x, y, q: s.q.map(put), wide: s.wide * k, long: s.long * k }; };
  const size = Math.min(22, Math.max(0.4 * pitch * k, Math.min(11, 0.5 * pitch * k))); // names that would be too small to read are left out
  return {
    width, height, scale: k, left: ox, top: oy, font: size < 7 ? 0 : size, scene: lay,
    spots: shapes.map((s, i) => { const p = place(s), a = put(s.stop), b = put(s.stop.slice(2)); return { ...p, stop: [...a, ...b], i, name: names[i], empty: cam.preds[i].empty }; }),
    cars: cars.map(place),
  };
}

const around = (l) => l.reduce((b, [x, y]) => ({ left: Math.min(b.left, x), right: Math.max(b.right, x), top: Math.min(b.top, y), bottom: Math.max(b.bottom, y) }), { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity });
const mean = (l) => l.reduce((t, v) => t + v, 0) / l.length;
const mid = (l) => [mean(l.map((p) => p[0])), mean(l.map((p) => p[1]))];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const move = (p, d, k = 1) => [p[0] + d[0] * k, p[1] + d[1] * k];
const less = (a, b) => [a[0] - b[0], a[1] - b[1]];
const unit = (v) => { const n = Math.hypot(v[0], v[1]) || 1; return [v[0] / n, v[1] / n]; };
const aim = (h) => (Math.atan2(h[0], -h[1]) * 180) / Math.PI; // which way something points: 0 = up, 90 = right

// Where every spot is drawn. It stays the same from scan to scan, so the drawing doesn't move when cars come and go.
// A lot can have its own finished drawing, with trees and islands. Otherwise it is worked out from the photo.
const known = new Map();
function layoutOf(cam, names) {
  const list = Object.values(names), own = cam.drawing;
  if (own && list.every((n) => own.spots[n])) {
    if (!known.has(own)) known.set(own, { ...own, spots: Object.fromEntries(Object.entries(own.spots).map(([n, s]) => [n, shapeOf(s.q, s.head, own.pitch, s.gray)])), cars: own.cars.map(([x, y, a, b]) => carAt([x, y], unit([a, b]), 0.7 * own.pitch)) });
    return known.get(own);
  }
  const key = cam.key + "|" + list.length + "|" + [...list].sort().join(), was = known.get(key), where = {};
  cam.preds.forEach((p, i) => { where[names[i]] = { x: p.x / cam.width, y: (p.y + p.h / 2) / cam.width, w: p.w / cam.width }; });
  if (was && !!marksOf(cam) === was.marked && median(list.map((k) => Math.hypot(where[k].x - was.where[k].x, where[k].y - was.where[k].y) / where[k].w)) < 0.35) return was.lay;
  let lay = layOut(cam, names);
  if (cam.scene) lay = dress(lay, names, cam.scene, cam);
  if (known.size > 300) known.clear();
  known.set(key, { lay, where, marked: !!marksOf(cam) });
  return lay;
}

// The painted corners of every spot, when they are known: 8 numbers after its place and row. Otherwise null.
export const marksOf = (cam) => (cam.preds.length && cam.preds.every((p) => p.plan?.length === 10 && p.plan.every(Number.isFinite)) ? cam.preds.map((p) => [2, 4, 6, 8].map((k) => [p.plan[k], p.plan[k + 1]])) : null);

// What an open spot looks like on the photo: its painted shape when the corners are known, otherwise its box. Green never covers a car,
// so "cars" is every car's box, to cut out of it. at = the clearest place for the spot's name.
export function photoSpots(cam) {
  const marks = marksOf(cam), box = (p) => [p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2];
  const cars = [...cam.preds.filter((p) => !p.empty).map(box), ...(cam.moving || []), ...(cam.offSpot || [])];
  const open = cam.preds.flatMap((p, i) => {
    if (!p.empty) return [];
    const [x, y, r, b] = box(p), q = marks ? marks[i] : [[x, y], [x, b], [r, b], [r, y]], c = mid(q), shape = marks ? q.map((v) => move(c, less(v, c), 0.88)) : q;
    return [{ i, shape, painted: !!marks, at: clearest(shape, cars) || c }];
  });
  return { cars, open };
}
// The point in a shape that is furthest from its edges and from the cars in front of it. null = a car hides all of it.
function clearest(q, cars) {
  let best = null, most = 0;
  const b = around(q), near = cars.filter(([l, u, r, d]) => l < b.right && r > b.left && u < b.bottom && d > b.top);
  if (!near.length) return mid(q);
  for (let i = 1; i < 16; i++) for (let j = 1; j < 16; j++) {
    const p = move(move(q[0], less(q[3], q[0]), i / 16), less(move(q[1], less(q[2], q[1]), i / 16), move(q[0], less(q[3], q[0]), i / 16)), j / 16);
    let far = Infinity;
    q.forEach((a, k) => { const d = less(q[(k + 1) % 4], a), e = less(p, a); far = Math.min(far, Math.abs(d[0] * e[1] - d[1] * e[0]) / (Math.hypot(d[0], d[1]) || 1)); });
    for (const [l, u, r, d] of near) far = Math.min(far, Math.hypot(Math.max(l - p[0], 0, p[0] - r), Math.max(u - p[1], 0, p[1] - d)));
    if (far > most * 1.02) { most = far; best = p; }
  }
  return best;
}

// One spot, ready to draw. head = from its middle to the front of the car, as long as the spot is deep.
function shapeOf(q, head, pitch, gray) {
  const [x, y] = mid(q), h = unit(head), long = Math.hypot(...head), side = [-h[1], h[0]], across = less(q[3], q[0]), wide = Math.abs(dot(across, side)), at = move([x, y], h, 0.475 * long), w = 0.27 * wide;
  return { x, y, q, wide, long, turn: aim(h), stop: [...move(at, side, -w), ...move(at, side, w)], gray: !!gray, u: unit(across), h };
}
// A car that is not in a spot, with the box around it.
function carAt([x, y], h, wide) {
  const long = 2.1 * wide, side = [-h[1], h[0]], c = (i, j) => [x + side[0] * i * wide * 0.66 + h[0] * j * long * 0.57, y + side[1] * i * wide * 0.66 + h[1] * j * long * 0.57];
  return { x, y, q: [c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], wide, long, turn: aim(h) };
}

const DEEP = 1.95, BACK = 0.2, LANE = 1.2; // how deep a spot is, compared with its width; the gap between rows back to back, compared with the depth; the narrowest lane, in spot widths
function layOut(cam, names) {
  const f = 1320 / cam.width, marks = marksOf(cam), rows = lotPlan(cam).rows;
  const base = rows.map((r) => r.spots.map(({ i }) => { const p = cam.preds[i]; return marks ? mid(marks[i]).map((v) => v * f) : [p.x * f, (p.y + p.h / 2) * f]; }));
  // Rows that touch are drawn as one block, side by side.
  const blocks = [];
  rows.forEach((r, k) => { if (k && !rows[k - 1].lane) blocks[blocks.length - 1].rows.push(k); else blocks.push({ rows: [k] }); });
  const steps = rows.flatMap((r, k) => r.spots.slice(1).map((s, j) => Math.hypot(...less(base[k][j + 1], base[k][j])) / Math.max(1, s.at - r.spots[j].at))).filter((v) => v > 1);
  const pitch = steps.length ? median(steps) : median(cam.preds.map((p) => p.w * f)), deep = DEEP * pitch, back = BACK * deep, wide = 0.965 * pitch;
  // Which way each block runs. One or two spots don't show it, so they follow the closest longer block.
  for (const b of blocks) {
    const all = b.rows.flatMap((k) => base[k]), ways = b.rows.filter((k) => base[k].length > 1).map((k) => { const l = base[k], n = l.length, d = unit(less(l[n - 1], l[0])); return [d[0] * n, d[1] * n]; });
    b.count = all.length; b.long = Math.max(...b.rows.map((k) => base[k].length)); b.mid = mid(b.rows.map((k) => mid(base[k]))); b.u = ways.length ? unit(ways.reduce((s, w) => move(s, w), [0, 0])) : [1, 0];
  }
  const clear = blocks.filter((b) => b.long > 2);
  for (const b of blocks) if (b.long < 3 && clear.length) {
    const o = [...clear].sort((p, q) => Math.hypot(...less(p.mid, b.mid)) - Math.hypot(...less(q.mid, b.mid)))[0].u, same = dot(o, b.u);
    if (b.long < 2) b.u = o; else if (Math.abs(same) > 0.8) b.u = same < 0 ? [-o[0], -o[1]] : o;
  }
  const middle = mid(blocks.map((b) => b.mid));
  for (const b of blocks) {
    let n = [-b.u[1], b.u[0]];
    const two = b.rows.length > 1;
    if (two ? dot(less(mid(base[b.rows[1]]), mid(base[b.rows[0]])), n) < 0 : dot(n, [0.01, 1]) < 0) n = [-n[0], -n[1]];
    const spot = (at, k) => at.at - rows[b.rows[0]].spots[0].at, places = b.rows.map((k) => rows[k].spots.reduce((l, s) => { l.push(l.length ? Math.max(spot(s), l[l.length - 1] + 1) : spot(s)); return l; }, []));
    const all = places.flat(), half = (Math.min(...all) + Math.max(...all)) / 2;
    b.n = n; b.spots = [];
    b.rows.forEach((k, r) => {
      // How much the painted lines lean, 64 to 90 degrees. Without painted corners nobody knows, so the spots are square.
      const lean = marks ? leanOf(rows[k].spots.map((s) => marks[s.i]), b.u, n) : (cam.scene?.lean?.[k] || 0) * (dot(b.u, [1, 0.01]) < 0 ? 1 : -1) * (n[1] < 0 ? -1 : 1);
      const dv = move([n[0] * deep, n[1] * deep], b.u, deep * lean), off = two ? (r ? 1 : -1) * (deep + back) / 2 : 0;
      // The front of a car points at the row behind it. In a single row it points away from the rest of the lot, or else up.
      const front = two ? (r ? -1 : 1) : blocks.length > 1 && Math.abs(dot(less(b.mid, middle), n)) > 0.3 * pitch ? Math.sign(dot(less(b.mid, middle), n)) : -1;
      rows[k].spots.forEach((s, j) => {
        const c = move(move(b.mid, b.u, (places[r][j] - half) * pitch), n, off), e = [b.u[0] * wide / 2, b.u[1] * wide / 2], h = [dv[0] * 0.485, dv[1] * 0.485];
        b.spots.push({ name: names[s.i], c, q: [move(move(c, e, -1), h, -1), move(move(c, e, -1), h), move(move(c, e), h), move(move(c, e), h, -1)], head: [dv[0] * front, dv[1] * front] });
      });
      (b.hulls ||= []).push({ q: hull(b.spots.filter((s) => rows[k].spots.some((o) => names[o.i] === s.name)), pitch) });
    });
  }
  makeLanes(blocks, pitch);
  const spots = {};
  for (const b of blocks) for (const s of b.spots) spots[s.name] = shapeOf(s.q, s.head, pitch);
  return { pitch, spots, ...lanesOf(blocks, pitch, deep) };
}

// Adds what is really around the spots of this lot (see lotScenes.js) to its drawing. Nothing ever lies on a spot.
function dress(lay, names, scene, cam) {
  const P = lay.pitch, rows = {}, trees = [], strips = [], islands = [], walls = [], lights = [], room = [], off = [];
  for (const n of Object.values(names)) (rows[ROW_LETTERS.indexOf(n[0])] ||= []).push(n);
  const row = (r) => {
    const list = (rows[r] || []).sort((a, b) => a.slice(1) - b.slice(1)).map((n) => lay.spots[n]);
    if (!list.length) return null;
    const a = list[0], b = list[list.length - 1], u = list.length > 1 ? unit(less([b.x, b.y], [a.x, a.y])) : a.u, n = [-u[1], u[0]], on = (d) => list.flatMap((s) => s.q.map((p) => dot(p, d))), U = on(u), N = on(n);
    return { list, u, n, from: Math.min(...U), to: Math.max(...U), up: Math.min(...N), down: Math.max(...N), at: (t, o) => [u[0] * t + n[0] * o, u[1] * t + n[1] * o] };
  };
  const spots = Object.values(lay.spots), clear = (p, r) => spots.every((s) => away(p, s.q) > r);
  // A tree is a few round shapes on top of each other, never the same twice.
  const tree = (x, y, r, k) => { trees.push([x, y, r]); for (let i = 0; i < 6; i++) trees.push([x + r * 0.62 * Math.cos(i * 1.05 + k), y + r * 0.62 * Math.sin(i * 1.05 + k), r * (0.5 + 0.07 * ((i + k) % 3))]); };
  for (const [i, e] of (scene.around || []).entries()) {
    const r = row(e.row < 0 ? Object.keys(rows).length + e.row : e.row);
    if (!r) continue;
    const s = e.side, edge = s < 0 ? r.up : r.down, from = r.from - (e.from || 0) * P, to = r.to + (e.to || 0) * P, out = (d) => edge + s * d * P, far = (e.off || 0.3) + (e.wall ? 0.1 : e.strip);
    if (e.wall) walls.push([...r.at(from, out(e.off || 0.3)), ...r.at(to, out(e.off || 0.3))]);
    else {
      const w = e.strip * P, o = out((e.off || 0.3) + e.strip / 2);
      strips.push([...r.at(from + w / 2, o), ...r.at(to - w / 2, o), w]);
      if (e.trees) { const R = e.trees * P, n = Math.max(1, Math.round((to - from - 2 * R) / (1.75 * R))); for (let k = 0; k <= n; k++) { const wave = ((k * 7 + i * 3) % 5) / 4; tree(...r.at(from + R + ((to - from - 2 * R) * k) / n, o + s * (wave - 0.3) * 0.35 * w), R * (0.62 + 0.2 * wave), k); } }
      if (e.bushes) { const R = e.bushes * P, n = Math.max(1, Math.round((to - from - w) / (2.6 * R))); for (let k = 0; k <= n; k++) trees.push([...r.at(from + w / 2 + ((to - from - w) * k) / n, e.trees ? out((e.off || 0.3) + 0.3) : o), R * (0.75 + 0.12 * (k % 3))]); }
    }
    room.push(r.at(from, out(far + (e.trees ? 0.42 : 0))), r.at(to, out(far + (e.trees ? 0.42 : 0))));
    off.push((p) => dot(p, r.u) > from - P && dot(p, r.u) < to + P && s * (dot(p, r.n) - edge) > 0 && s * (dot(p, r.n) - edge) < (far + 6) * P);
  }
  for (const g of scene.gaps || []) {
    // The widest gap in the first of these rows, and the one in the next row that is right below it.
    const sides = [];
    for (const k of g.rows) {
      const r = row(k); let best = null;
      r?.list.forEach((s, j) => { const p = r.list[j - 1], w = p ? Math.hypot(s.x - p.x, s.y - p.y) - P : 0; if (p && w > 0.8 * P && (!best || (!g.first && w > best.w))) best = { w, a: p, b: s, u: r.u }; });
      if (best) sides.push(best);
    }
    if (!sides.length) continue;
    const u = sides[0].u, inset = 0.09 * P, left = sides.flatMap(({ a }) => [move(a.q[3], u, inset), move(a.q[2], u, inset)]), right = sides.flatMap(({ b }) => [move(b.q[0], u, -inset), move(b.q[1], u, -inset)]).reverse(), n = left.length;
    const top = mid([left[0], right[n - 1]]), end = mid([left[n - 1], right[0]]), wide = Math.min(...sides.map((s) => s.w)), R = Math.min(0.85 * P, 0.31 * wide), c = mid([top, end]);
    const curb = [...left, ...right];
    if (!curb.every((a, k) => Array.from({ length: 50 }, (_, t) => t / 50).every((t) => clear(move(a, less(curb[(k + 1) % curb.length], a), t), 0.04 * P)))) continue; // no room for it in this lot
    islands.push(curb.flat());
    for (const [k, t] of (sides.length > 1 ? [-0.24, -0.08, 0.08, 0.24, 0.38] : [-0.24, 0.02, 0.27]).entries()) tree(...move(c, less(end, top), t), R * (k % 2 ? 1 : 0.86), k + 1);
    if (g.light) lights.push([...move(top, less(end, top), 0.09), 0.09 * P]);
  }
  for (const [k, past, up] of scene.lights || []) { const r = row(k); if (r) { const p = r.at(past < 0 ? r.from + past * P : r.to + past * P, r.up - up * P); lights.push([...p, 0.09 * P]); room.push(p); } }
  // Plants found in the photo, [x, y, size] as parts of its width. Each one goes next to the closest spot, where it is in the photo.
  if (scene.plants) {
    const marks = marksOf(cam), at = cam.preds.map((p, i) => (marks ? mid(marks[i]) : [p.x, p.y + p.h / 2])), size = cam.preds.map((p, i) => (marks ? Math.max(Math.hypot(...less(marks[i][3], marks[i][0])), Math.hypot(...less(marks[i][1], marks[i][0])) / 1.95) : p.w));
    for (const [k, [px, py, pr]] of scene.plants.entries()) {
      const c = [px * cam.width, py * cam.width], far = at.map((a, i) => Math.hypot(...less(c, a)) / size[i]), i = far.indexOf(Math.min(...far)), near = lay.spots[names[i]], z = P / size[i];
      const p = move([near.x, near.y], less(c, at[i]), z), r = Math.max(0.12 * P, Math.min(0.9 * P, 1.5 * pr * cam.width * z)), space = Math.min(...spots.map((s) => away(p, s.q)));
      if (space < 0.1 * P) continue; // under a tree, or so close that nobody can tell
      // Between two rows with a lane is where cars drive: there it is only a branch hanging over it. Between two rows that touch it can be a real plant.
      const ahead = spots.map((s) => { const v = less([s.x, s.y], p), d = Math.hypot(...v) || 1; return d < 3.2 * P ? dot(v, near.h) / d : 0; });
      if (space > 0.3 * P && Math.max(...ahead) > 0.75 && Math.min(...ahead) < -0.75) continue;
      const R = Math.min(r, space / 0.95);
      if (R > 0.3 * P) tree(...p, R * 0.62, k); else trees.push([...p, R]);
      room.push([p[0] - R, p[1] - R], [p[0] + R, p[1] + R]);
    }
  }
  const free = (l) => !off.some((f) => f(l)), bare = trees.filter(([x, y, r]) => clear([x, y], r * 0.8));
  return { ...lay, trees: bare, strips, islands, walls, lights, room, dashes: lay.dashes.filter((l) => free(l) && bare.every(([x, y, r]) => Math.hypot(l[0] - x, l[1] - y) > r + 0.1 * P)), beside: lay.beside.filter(free) };
}

// How far the painted lines lean along the row, for every step across it.
function leanOf(marks, u, n) {
  const l = marks.map((m) => { const [a, b] = [0, 1].map((k) => unit(less(m[k + 1], m[k]))), v = Math.abs(dot(a, u)) < Math.abs(dot(b, u)) ? a : b, up = dot(v, n); return Math.abs(up) < 0.05 ? 0 : dot(v, u) / up; });
  const most = 1 / Math.tan((64 * Math.PI) / 180), lean = median(l);
  return Math.max(-most, Math.min(most, lean));
}

// The shape of a whole row, from its first to its last spot.
function hull(spots) { const a = spots[0].q, b = spots[spots.length - 1].q; return [a[0], a[1], b[2], b[3]]; }

// How far, and which way, b has to move so that it is free of a. null = they don't touch. way = only look in this direction.
function push(a, b, way) {
  let best = null;
  for (const s of [a, b]) for (const k of [0, 1]) {
    const d = unit(less(s[k + 1], s[k])), n = [-d[1], d[0]], on = (l) => l.map((p) => dot(p, n)), A = on(a), B = on(b), go = way ? dot(way, n) : 1;
    const up = Math.max(...A) - Math.min(...B), down = Math.max(...B) - Math.min(...A);
    if (up <= 1e-6 || down <= 1e-6) return null;
    if (way) { if (Math.abs(go) > 0.05) { const far = go > 0 ? up / go : down / -go; if (!best || far < best.far) best = { far, way }; } }
    else if (!best || Math.min(up, down) < best.far) best = up < down ? { far: up, way: n } : { far: down, way: [-n[0], -n[1]] };
  }
  return best;
}
// The same row, with room for a lane on both sides of it.
const roomy = (q, n, lane) => { const out = dot(less(q[1], q[0]), n) > 0 ? 1 : -1; return [move(q[0], n, -out * lane), move(q[1], n, out * lane), move(q[2], n, out * lane), move(q[3], n, -out * lane)]; };

// Moves the blocks apart until a car fits between them. They stay in the same order as in the photo.
function makeLanes(blocks, pitch) {
  const slide = (b, d, k) => { b.mid = move(b.mid, d, k); for (const s of [...b.spots, ...b.hulls]) s.q = s.q.map((p) => move(p, d, k)); };
  // Two blocks next to each other move away from each other, straight across the longer one. Behind each other in one line, they move along it.
  const pairs = blocks.flatMap((a, i) => blocks.slice(i + 1).map((b) => {
    const big = a.long >= b.long ? a : b, d = less(b.mid, a.mid), over = dot(d, big.n), along = dot(d, big.u), like = Math.abs(dot(a.u, b.u)) > 0.9, side = Math.abs(over) > 0.35 * pitch || Math.abs(along) < pitch;
    const line = side ? big.n : big.u, s = (side ? over : along) < 0 ? -1 : 1;
    return { a, b, way: like ? [line[0] * s, line[1] * s] : null, apart: d };
  }));
  const need = ({ a, b, way }) => {
    let most = null;
    for (const p of a.hulls) for (const q of b.hulls) {
      const big = a.long >= b.long, m = push(big ? roomy(p.q, a.n, LANE * pitch) : p.q, big ? q.q : roomy(q.q, b.n, LANE * pitch), way);
      if (m && (!most || m.far > most.far)) most = m;
    }
    return most;
  };
  // First from the back of the lot to the front, each block taking the ones after it along.
  for (let k = 0; k + 1 < blocks.length; k++) { const p = pairs.find((q) => q.a === blocks[k] && q.b === blocks[k + 1]), m = p.way && need(p); if (m) blocks.slice(k + 1).forEach((b) => slide(b, m.way, m.far + 0.01 * pitch)); }
  for (let turn = 0; turn < 300; turn++) {
    let moved = false;
    for (const p of pairs) { const m = need(p); if (m) { moved = true; slide(p.a, m.way, -m.far / 2 - 0.01 * pitch); slide(p.b, m.way, m.far / 2 + 0.01 * pitch); } }
    if (!moved) return;
    // Still in each other's way: everything moves out from the middle.
    if (turn > 100) { const c = mid(blocks.map((b) => b.mid)); blocks.forEach((b, k) => slide(b, move(less(b.mid, c), [0, 0.01 * pitch * (k - blocks.length / 2)]), 0.03)); }
  }
}

// How far a point is from a shape with 4 corners (0 = inside).
function away(p, q) {
  let inside = 0, far = Infinity;
  for (let k = 0; k < 4; k++) {
    const a = q[k], d = less(q[(k + 1) % 4], a), e = less(p, a), t = Math.max(0, Math.min(1, dot(e, d) / dot(d, d)));
    inside += d[0] * e[1] - d[1] * e[0] > 0 ? 1 : -1;
    far = Math.min(far, Math.hypot(e[0] - d[0] * t, e[1] - d[1] * t));
  }
  return Math.abs(inside) === 4 ? 0 : far;
}

// The dashed line in the middle of every lane, next to the rows. beside: how much room the lanes around the lot need.
function lanesOf(blocks, pitch, deep) {
  const hulls = blocks.flatMap((b) => b.hulls.map((h) => h.q)), done = [], dashes = [], beside = [], step = 0.31 * pitch;
  for (const b of blocks) for (const side of [-1, 1]) {
    const n = [b.n[0] * side, b.n[1] * side], pts = b.spots.flatMap((s) => s.q), on = (d) => pts.map((p) => dot(less(p, b.mid), d)), out = Math.max(...on(n)), from = Math.min(...on(b.u)) - 0.5 * pitch, to = Math.max(...on(b.u)) + 0.5 * pitch;
    const others = hulls.filter((q) => !b.hulls.some((h) => h.q === q)), at = (t, o) => move(move(b.mid, b.u, t), n, o);
    // How wide the lane is: up to the next row, if there is one.
    const free = [];
    for (let t = from + 0.5 * pitch; t <= to - 0.5 * pitch + 1; t += pitch) { let d = 0; while (d < 3 * pitch && others.every((q) => away(at(t, out + d), q) > 0)) d += 0.1 * pitch; free.push(d); }
    const gap = Math.min(...free), off = out + (gap < 2.6 * pitch ? gap / 2 : 0.95 * pitch);
    if (gap >= 2.6 * pitch) beside.push(at(from + 0.5 * pitch, out + 1.5 * pitch), at(to - 0.5 * pitch, out + 1.5 * pitch));
    const line = [];
    for (let t = (from + to) / 2 - Math.floor((to - from) / 2 / step) * step; t <= to; t += step) {
      const p = at(t, off);
      if (hulls.every((q) => away(p, q) > 0.42 * pitch) && done.every((q) => Math.hypot(...less(p, q)) > 1.1 * pitch)) line.push(p);
    }
    done.push(...line);
    line.forEach((p) => dashes.push([...move(p, b.u, -0.083 * pitch), ...move(p, b.u, 0.083 * pitch)]));
  }
  return { dashes, beside };
}

// Cars that are not in a spot: driving by, or parked where there is no spot. Each keeps its place next to the closest spot, but never on one.
function looseCars(cam, shapes, pitch, trees) {
  const f = 1320 / cam.width, out = [], foot = (p) => [p.x * f, (p.y + p.h / 2) * f];
  for (const [kind, list] of [["off", cam.offSpot || []], ["moving", cam.moving || []]]) for (const [x1, y1, x2, y2] of list) {
    const c = [((x1 + x2) / 2) * f, y2 * f], far = cam.preds.map((p) => Math.hypot(...less(foot(p), c))), i = far.indexOf(Math.min(...far)), near = shapes[i], d = less(c, foot(cam.preds[i])), k = pitch / Math.max(1, cam.preds[i].w * f);
    const at = move([near.x, near.y], d, Math.min(k, (3 * pitch) / Math.max(1, Math.hypot(...d)))), h = kind === "off" ? near.h : near.u[1] > 0 ? [-near.u[0], -near.u[1]] : near.u;
    const free = (s) => shapes.every((o) => !push(s.q, o.q)) && out.every((o) => !push(s.q, o.q)) && trees.every(([x, y, r]) => away([x, y], s.q) > 0.8 * r);
    // The closest free place, looked for in circles around its own place.
    let best = null;
    for (let r = 0; r < 60 && !best; r++) for (let t = 0; t < (r ? 16 : 1) && !best; t++) { const a = (t * Math.PI) / 8, s = carAt(move(at, [Math.cos(a), Math.sin(a)], 0.12 * r * pitch), h, 0.7 * pitch); if (free(s)) best = s; }
    if (best) out.push({ kind, ...best });
  }
  return out;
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
