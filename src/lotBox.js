// "Camera Counts For Me": links a lot's camera to Park Aura. The website and the app use the same file.
// The order never changes: the AI scans a photo, the host confirms the number of spots, and only then is there a code for the camera.
// Talks to the lot-box function. Camera logins are never asked for here: they stay on the lot's own computer.
import { supabase } from "./supabaseClient";
import { kept } from "./lotScan";

export const CAMERA_PRICE = "$499 one time to set up, then $149 a month for each lot.";
const NET = "Couldn't reach Park Aura. Check your internet and try again.";
const OLD_MS = 7 * 24 * 60 * 60 * 1000; // no scan for a week = a camera that isn't used any more

async function ask(action, lotId) {
  const { data, error } = await supabase.functions.invoke("lot-box", { body: { action, lot_id: lotId } });
  if (!error) return data;
  let words = "";
  try { words = (await error.context.json()).error; } catch (e) {}
  throw new Error(words || NET);
}
export const linkCode = (lotId) => ask("code", lotId);     // { code, until }, works once for 1 hour
export const linkStatus = (lotId) => ask("status", lotId); // { linked, seen }

export const showCode = (code) => code.slice(0, 4) + "-" + code.slice(4);
// "code" = the code isn't used yet, "linked" = the computer is linked, "live" = the camera is counting
export function stage(status, since) {
  if (!status || !status.linked || Date.parse(status.linked) < since) return "code";
  return status.seen ? "live" : "linked";
}

// What the lot's cameras see now: { total } of all of them, or null without a camera.
export async function cameraSees(lotId) {
  const { data, error } = await supabase.from("lot_live").select("open_spots,taken_spots,updated_at").or(`lot_id.eq.${lotId},lot_id.like.${lotId}:*`);
  if (error) throw new Error(NET);
  const on = (data || []).filter((c) => c.updated_at && Date.now() - Date.parse(c.updated_at) < OLD_MS);
  if (!on.length) return null;
  const good = on.filter((c) => c.open_spots >= 0);
  return { total: good.reduce((n, c) => n + c.open_spots + c.taken_spots, 0) };
}

// The number of spots the host confirmed after an AI scan, or 0 when they still have to.
export async function confirmedSpots(lotId) {
  const { data, error } = await supabase.from("lot_spots").select("spots").eq("lot_id", lotId).eq("cam_order", 1);
  if (error) throw new Error(NET);
  const spots = data?.[0]?.spots;
  if (!Array.isArray(spots) || !spots.length) return 0;
  const lot = await supabase.from("parking_lots").select("total_spots").eq("id", lotId).single();
  if (lot.error) throw new Error(NET);
  return lot.data.total_spots || 0;
}

// Open spots for a new lot: from the scan when there was one, or all of them.
export const openAtStart = (r) => (r.spots ? Math.min(r.total, kept(r.spots).filter((s) => s.taken === false).length) : r.total);
