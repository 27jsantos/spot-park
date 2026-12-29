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
    preds: (data.boxes || []).map(([x1, y1, x2, y2, empty], i) => ({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, w: x2 - x1, h: y2 - y1, empty: !!empty, plan: data.plan?.[i] })),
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
// Groups the spots the AI found into rows (back of the lot first), left to right,
// so the diagram always shows the same spots as the camera.
// Spots in one row stand on the same line, so rows are matched by the bottom of each box: boxes on open spots are much shorter than boxes on cars.
// It follows each row from one spot to the next, because rows often slope or curve in the photo.
export function diagramRows(cam) {
  // The example lots bring their own plan ([place, row] for each spot). The Lot Box never sends one.
  const items = cam.preds.map((p, i) => (p.plan?.length ? { i, cx: p.plan[0] * 100, cy: p.plan[1] * 100, h: 100, w: 100, empty: p.empty } : { i, cx: p.x, cy: p.y + p.h / 2, h: p.h, w: p.w, empty: p.empty }));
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

// Where each box goes in a diagram row of width `inner` (keeps left/right position, no overlaps).
export function placeRow(items, camWidth, inner, gap = 3, maxW = 30) {
  const n = items.length;
  const w = Math.max(8, Math.min(maxW, (inner - (n - 1) * gap) / n));
  let prev = -gap;
  let xs = items.map((it) => {
    const want = (it.cx / camWidth) * inner - w / 2;
    const x = Math.max(want, prev + gap);
    prev = x + w;
    return x;
  });
  const over = prev - inner;
  if (over > 0) xs = xs.map((x) => x - over);
  let lo = 0;
  xs = xs.map((x) => { const v = Math.max(x, lo); lo = v + w + gap; return v; });
  return items.map((it, k) => ({ ...it, x: xs[k], w }));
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
