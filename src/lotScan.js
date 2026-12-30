// AI lot scan: sends one photo of a new lot to the Lot Box and waits for the spots it finds.
// The Lot Box (the computer running scan_worker.py) does the looking, deletes the photo, and writes the answer back.
// Found spots never count by themselves: the owner checks them first (see LotSpots).
import { supabase } from "./supabaseClient";

const WAIT_MS = 90 * 1000;
export const SCAN_OFFLINE = "The AI scanner isn't answering right now. Type the number in, or try again later.";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// body = the photo (Blob on the website, bytes in the app). stopped() = true when the owner left the screen.
export async function scanLot(body, contentType, stopped = () => false) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) throw new Error("Please log in again, then scan your lot.");
  const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2)}.jpg`;
  const up = await supabase.storage.from("lot-scan-photos").upload(path, body, { contentType });
  if (up.error) throw new Error("Couldn't send the photo. Check your connection and try again.");
  const ask = await supabase.from("lot_scans").insert({ owner_id: user.id, photo_path: path }).select("id").single();
  if (ask.error) throw new Error("Couldn't start the scan. Please try again in a little while.");
  const end = Date.now() + WAIT_MS;
  while (Date.now() < end && !stopped()) {
    await sleep(2000);
    const { data } = await supabase.from("lot_scans").select("status, found").eq("id", ask.data.id).single();
    if (data && data.status === "done") return { spots: (data.found || []).map((s) => ({ box: s.box, taken: s.taken, sure: !!s.sure, keep: true, checked: !!s.sure })), plants: data.found?.[0]?.plants || [] };
    if (data && data.status === "failed") throw new Error("The AI couldn't read that photo. Try another one.");
  }
  throw new Error(SCAN_OFFLINE);
}

export const kept = (spots) => (spots || []).filter((s) => s.keep);
export const toCheck = (spots) => (spots || []).filter((s) => !s.checked);

// "They Match", "Only 1 Apart", "6 Apart"
export function compareText(typed, found) {
  const d = Math.abs(typed - found);
  return d === 0 ? "They Match" : d <= 2 ? `Only ${d} Apart` : `${d} Apart`;
}

// A spot the owner adds by tapping the photo: same size as the other spots near that height.
export function newSpot(spots, x, y) {
  const near = [...spots].sort((a, b) => Math.abs((a.box[1] + a.box[3]) / 2 - y) - Math.abs((b.box[1] + b.box[3]) / 2 - y)).slice(0, 3);
  const mid = (list, d) => (list.length ? [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)] : d);
  const w = mid(near.map((s) => s.box[2] - s.box[0]), 0.08), h = mid(near.map((s) => s.box[3] - s.box[1]), 0.08);
  const box = [x - w / 2, y - h * 0.6, x + w / 2, y + h * 0.4].map((v) => Math.round(Math.min(1, Math.max(0, v)) * 10000) / 10000);
  return { box, sure: true, keep: true, checked: true, added: true };
}

// Trees and bushes for the drawing, [x, y, size] as parts of the photo's width. y = part of its height, from a tap.
// A tap on a tree takes it away. A tap anywhere else puts one there, as big as the others.
export function tapTree(plants, x, y, ratio) {
  const at = [x, y / ratio], far = (p) => Math.hypot(p[0] - at[0], p[1] - at[1]) / Math.max(p[2], 0.022);
  const hit = plants.length ? plants.reduce((a, b) => (far(b) < far(a) ? b : a)) : null;
  if (hit && far(hit) <= 1) return plants.filter((p) => p !== hit);
  const sizes = plants.map((p) => p[2]).sort((a, b) => a - b), size = sizes.length ? sizes[Math.floor(sizes.length / 2)] : 0.025;
  return [...plants, [at[0], at[1], size].map((v) => Math.round(v * 10000) / 10000)];
}

// Where a spot's dot goes on the photo, in percent.
export const dotAt = (s) => ({ x: Math.min(97.5, Math.max(2.5, ((s.box[0] + s.box[2]) / 2) * 100)), y: Math.min(97, Math.max(3, (s.box[1] + 0.6 * (s.box[3] - s.box[1])) * 100)) });

// Saves the checked spots with the lot. Returns true when it worked.
// ratio = how wide the photo is compared with its height, so the drawing can be lined up with it.
export async function saveLotSpots(lotId, typed, spots, ratio, plants) {
  const list = kept(spots).map((s, i) => ({ name: String(i + 1), box: s.box, ...(ratio ? { ratio: Math.round(ratio * 1000) / 1000 } : {}) }));
  if (list.length && plants?.length) list[0].plants = plants; // the trees travel with the first spot
  const { error } = await supabase.from("lot_spots").upsert({ lot_id: lotId, cam_order: 1, typed_total: typed || null, spots: list, updated_at: new Date().toISOString() }); // a rescan replaces the old spots
  return !error;
}
