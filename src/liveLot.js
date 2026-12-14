// Live camera data from the Lot Box (the small computer at the lot).
// The Lot Box saves each camera's newest scan in the "lot_live" table and its photo in the "lot-cams" storage folder.
// Camera 1 of lot 5 is saved as "5", camera 2 as "5:2", camera 3 as "5:3", and so on.
import { supabase } from "./supabaseClient";

const STORAGE = "https://ppywqlxnjiiufxjhxjah.supabase.co/storage/v1/object/public/lot-cams/";
const FRESH_MS = 10 * 60 * 1000; // older than 10 minutes = camera is offline

// A camera that hasn't sent anything for 10 minutes is "offline": we still show its last picture.
function toCam(data) {
  if (!data || !data.updated_at) return null;
  const t = Date.parse(data.updated_at);
  if (!t) return null;
  return {
    offline: Date.now() - t > FRESH_MS,
    key: data.lot_id,
    name: data.cam_name || "Camera " + (data.cam_order || 1),
    order: data.cam_order || 1,
    uri: STORAGE + data.image_path + "?t=" + t,
    width: data.width || 1, height: data.height || 1,
    preds: (data.boxes || []).map(([x1, y1, x2, y2, empty]) => ({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, w: x2 - x1, h: y2 - y1, empty: !!empty })),
    time: new Date(t),
    carsIn: data.cars_in || 0, carsOut: data.cars_out || 0, avgStay: data.avg_stay_min,
  };
}

// Every live camera of a lot, in camera order. Empty list = no camera is sending.
export async function fetchLiveCams(lotId) {
  try {
    const id = String(lotId);
    const { data, error } = await supabase.from("lot_live").select("*").or(`lot_id.eq.${id},lot_id.like.${id}:*`);
    if (error || !data) return [];
    return data.map(toCam).filter(Boolean).sort((a, b) => a.order - b.order);
  } catch (e) {
    return [];
  }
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
export function diagramRows(cam) {
  const items = cam.preds.map((p, i) => ({ i, cx: p.x, cy: p.y, h: p.h, w: p.w, empty: p.empty }));
  items.sort((a, b) => a.cy - b.cy);
  const rows = [];
  items.forEach((it) => {
    const r = rows[rows.length - 1];
    if (r && it.cy - r.cy < 0.6 * Math.min(it.h, r.h)) {
      r.items.push(it);
      const n = r.items.length;
      r.cy = (r.cy * (n - 1) + it.cy) / n;
      r.h = Math.max(r.h, it.h);
    } else rows.push({ items: [it], cy: it.cy, h: it.h });
  });
  while (rows.length > 1) {
    const k = rows.findIndex((r) => r.items.length < 3);
    if (k < 0) break;
    const j = k > 0 ? k - 1 : 1;
    rows[j].items.push(...rows[k].items);
    rows.splice(k, 1);
  }
  return rows.map((r) => r.items.sort((a, b) => a.cx - b.cx));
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
