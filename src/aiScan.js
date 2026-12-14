// AI Scan: sends one pole camera photo to the Park Aura spot AI (Roboflow v4)
// and turns the boxes it finds into open / taken spots on the lot map.
// The key below is Roboflow's public "publishable" key: it can only run the AI, nothing else.

export const AI_MODEL = "park-aura-spots/4";
const AI_KEY = "rf_StzFFNGUQZQ1QUN8oubshTYe5PB3";

// base64 = the photo as base64 text (no "data:" prefix)
export async function scanPhoto(base64) {
  const url = "https://serverless.roboflow.com/" + AI_MODEL + "?api_key=" + AI_KEY + "&confidence=40&overlap=50";
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: base64,
  });
  if (!res.ok) throw new Error("AI scan failed (" + res.status + ")");
  const data = await res.json();
  const preds = (data.predictions || []).map((p) => ({
    x: p.x, y: p.y, w: p.width, h: p.height, empty: p.class === "empty",
  }));
  return { width: (data.image && data.image.width) || 1, height: (data.image && data.image.height) || 1, preds, time: new Date() };
}

// Put the AI's spots onto the lot map in reading order (row by row, left to right).
// Close, but not an exact spot-for-spot match until each camera is calibrated.
export function takenFromScan(spotIds, preds) {
  const sorted = [...preds].sort((a, b) => a.y - b.y);
  const rows = [];
  sorted.forEach((p) => {
    const last = rows[rows.length - 1];
    if (last && Math.abs(p.y - last.y) < Math.max(p.h, last.h) * 0.6) { last.items.push(p); last.y = (last.y + p.y) / 2; }
    else rows.push({ y: p.y, items: [p] });
  });
  const ordered = [];
  rows.forEach((r) => r.items.sort((a, b) => a.x - b.x).forEach((p) => ordered.push(p)));
  const taken = new Set();
  spotIds.forEach((id, i) => {
    const p = ordered[i];
    if (!p || !p.empty) taken.add(id); // no AI box for this spot = treat as taken (safer)
  });
  return taken;
}
