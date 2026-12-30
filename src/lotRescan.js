// "Rescan": counts a lot again and puts the right numbers back, for when someone typed in the wrong ones.
// With a camera: waits for the camera's next scan and saves that count over whatever was typed in.
// Without a camera: the owner scans a new photo (see LotSpots) and saveRescan saves what it found.
// The website and the app use the same file.
import { supabase } from "./supabaseClient";
import { kept, saveLotSpots } from "./lotScan";

const FRESH_MS = 5 * 60 * 1000; // no scan for 5 minutes = the camera is offline, like everywhere else
const GONE_MS = 7 * 24 * 60 * 60 * 1000; // no scan for a week = an old camera that is not used any more, so a rescan does not wait for its spots
const NET = "Couldn't rescan. Check your internet and try again.";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function camerasOf(id) {
  const { data, error } = await supabase.from("lot_live").select("lot_id,open_spots,taken_spots,updated_at").or(`lot_id.eq.${id},lot_id.like.${id}:*`);
  if (error) throw new Error(NET);
  return (data || []).filter((c) => c.updated_at);
}

// Gives { kind }: "photo" = no camera, scan a photo instead. "offline" (with since) or "dark" = the camera can't count now, nothing was changed.
// "done" = { open, total, was: the numbers that were saved before, off: cameras that didn't count, saved }.
// stopped() = true when the screen was closed.
export async function rescanLot(lot, { stopped = () => false, waitMs = 60 * 1000, everyMs = 3000 } = {}) {
  const id = String(lot.id), first = await camerasOf(id);
  if (!first.length) return { kind: "photo" };
  const isOn = (c) => Date.now() - Date.parse(c.updated_at) < FRESH_MS;
  const newest = (list) => new Date(Math.max(...list.map((c) => Date.parse(c.updated_at))));
  const before = new Map(first.map((c) => [c.lot_id, c.updated_at])), waiting = first.filter(isOn);
  if (!waiting.length) return { kind: "offline", since: newest(first) };
  const { data: was, error } = await supabase.from("parking_lots").select("open_spots,total_spots").eq("id", lot.id);
  if (error) throw new Error(NET);
  // A new scan has a new time. Compared with the camera's own last time, so it doesn't matter if this phone's clock is off.
  const isNew = (c) => isOn(c) && c.updated_at !== before.get(c.lot_id);
  let now = first;
  for (const end = Date.now() + waitMs; Date.now() < end && !stopped();) {
    await sleep(everyMs);
    now = await camerasOf(id).catch(() => now); // one missed answer is fine, keep waiting
    if (waiting.every((w) => now.some((c) => c.lot_id === w.lot_id && isNew(c)))) break;
  }
  if (stopped()) return { kind: "stopped" };
  const scanned = now.filter(isNew);
  if (!scanned.length) return { kind: "offline", since: newest(now) };
  const seeing = scanned.filter((c) => c.open_spots >= 0 && c.open_spots + c.taken_spots > 0);
  if (!seeing.length) return { kind: "dark" };
  const open = seeing.reduce((n, c) => n + c.open_spots, 0), total = open + seeing.reduce((n, c) => n + c.taken_spots, 0), off = now.filter((c) => !seeing.includes(c) && Date.now() - Date.parse(c.updated_at) < GONE_MS).length;
  // Saved only when every camera counted, or the lot would lose the spots of the missing one. A team member can look, but only the owner's lot row can be changed by the owner.
  let saved = false;
  if (!off && !lot.team) {
    const { error: e } = await supabase.from("parking_lots").update({ open_spots: open, total_spots: total, updated_at: new Date().toISOString() }).eq("id", lot.id);
    if (e) throw new Error("The camera counted, but the new numbers couldn't be saved. Try again.");
    saved = true;
  }
  return { kind: "done", open, total, was: was?.[0] || null, off, saved };
}

// After a photo rescan. r = what LotSpots gives back. Open spots come from the photo too. A spot the owner added by hand counts as taken until they say it's open.
export async function saveRescan(lot, r) {
  const total = r.total, seen = r.spots ? kept(r.spots).filter((s) => s.taken === false).length : lot.open_spots || 0, open = Math.min(total, seen);
  const { error } = await supabase.from("parking_lots").update({ total_spots: total, open_spots: open, updated_at: new Date().toISOString() }).eq("id", lot.id);
  if (error) throw new Error("Couldn't save the new numbers. Try again.");
  const drawn = !r.spots || (await saveLotSpots(lot.id, r.typed, r.spots, r.photo?.ratio, r.plants));
  return { kind: "done", open, total, was: { open_spots: lot.open_spots, total_spots: lot.total_spots }, off: 0, saved: true, drawn };
}

// What to tell the owner. when(date) writes a time, like "9:57 PM".
export function rescanText(r, when) {
  if (r.kind === "offline") return { ok: false, text: `The camera is offline since ${when(r.since)}, so it can't count right now. Nothing was changed. Turn the camera on, then rescan.` };
  if (r.kind === "dark") return { ok: false, text: "It's too dark for the camera to count right now. Nothing was changed. Rescan when it's light." };
  if (r.kind !== "done") return null;
  const count = `${r.open} of ${r.total} spots open.`, was = r.was;
  if (r.off) return { ok: true, text: `Rescanned: ${count} ${r.off === 1 ? "1 camera is" : r.off + " cameras are"} not counting, so those spots are missing here and the saved total was left alone.` };
  const fixed = r.saved && was && was.total_spots !== r.total ? ` Fixed the total, it said ${was.total_spots}.` : r.saved && was && was.open_spots !== r.open ? ` It said ${was.open_spots} open before.` : " The numbers were right.";
  return { ok: true, text: `Rescanned: ${count}${r.saved ? fixed : ""}${r.drawn === false ? " The drawing couldn't be saved, so rescan once more for that." : ""}` };
}
