// Live camera data from the Lot Box (the small computer at the lot).
// The Lot Box saves its latest scan in the "lot_live" table and its photo in the "lot-cams" storage folder.
import { supabase } from "./supabaseClient";

const STORAGE = "https://ppywqlxnjiiufxjhxjah.supabase.co/storage/v1/object/public/lot-cams/";
const FRESH_MS = 10 * 60 * 1000; // older than 10 minutes = camera is offline, show demo instead

export async function fetchLive(lotId) {
  try {
    const { data, error } = await supabase.from("lot_live").select("*").eq("lot_id", String(lotId)).maybeSingle();
    if (error || !data || !data.updated_at) return null;
    const t = Date.parse(data.updated_at);
    if (!t || Date.now() - t > FRESH_MS) return null;
    return {
      uri: STORAGE + data.image_path + "?t=" + t,
      width: data.width || 1, height: data.height || 1,
      preds: (data.boxes || []).map(([x1, y1, x2, y2, empty]) => ({ x: (x1 + x2) / 2, y: (y1 + y2) / 2, w: x2 - x1, h: y2 - y1, empty: !!empty })),
      time: new Date(t),
      carsIn: data.cars_in || 0, carsOut: data.cars_out || 0, avgStay: data.avg_stay_min,
    };
  } catch (e) {
    return null;
  }
}

export function agoText(date) {
  const s = Math.max(0, Math.round((Date.now() - date.getTime()) / 1000));
  if (s < 60) return s + " Sec Ago";
  const m = Math.round(s / 60);
  return m + " Min Ago";
}
