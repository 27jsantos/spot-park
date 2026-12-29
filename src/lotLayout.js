// Shared lot layout logic for the Live Lot Map and Lot Setup screens.
// A layout is: { rows, perRow, lanes, removed: ["D-06"], cameras }.
// Rows are lettered (I and O skipped so they are not mixed up with 1 and 0).

export const ROW_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const CAM_COLORS = ["#2563EB", "#9333EA", "#DB2777", "#0891B2", "#EA580C", "#65A30D", "#CA8A04", "#4F46E5"];

const clamp = (n, a, b) => Math.max(a, Math.min(b, n));

export function defaultLayout(lot) {
  const total = (lot && lot.total_spots) || 96;
  const perRow = clamp(Math.max(Math.round(Math.sqrt(total * 1.5)), Math.ceil(total / 24)), 4, total > 480 ? 30 : 20);
  const rows = clamp(Math.ceil(total / perRow), 1, 24);
  // The drawing has exactly as many spots as the owner typed: the last row is shorter when they don't fill it.
  const removed = [];
  for (let k = total; k < rows * perRow; k++) removed.push(spotId(rows - 1, k - (rows - 1) * perRow));
  return { rows, perRow, lanes: Math.max(1, Math.ceil(rows / 2)), removed, cameras: Math.max(1, Math.min(8, Math.ceil(rows / 4))) };
}

export function fixLayout(l) {
  const rows = clamp(l.rows || 1, 1, 24);
  const perRow = clamp(l.perRow || 1, 2, 30);
  return {
    rows,
    perRow,
    lanes: clamp(l.lanes || 1, 1, rows),
    removed: (l.removed || []).filter((id) => { const p = parseSpot(id); return p && p.r < rows && p.c < perRow; }),
    cameras: clamp(l.cameras || 1, 1, Math.min(8, rows)),
  };
}

export function rowName(r) { return ROW_LETTERS[r] || "?"; }
export function spotId(r, c) { return rowName(r) + "-" + String(c + 1).padStart(2, "0"); }
export function parseSpot(id) {
  const [L, n] = String(id).split("-");
  const r = ROW_LETTERS.indexOf(L);
  const c = parseInt(n, 10) - 1;
  return r < 0 || isNaN(c) ? null : { r, c };
}

// Rows grouped into blocks, with a driving lane between blocks.
export function blocks(layout) {
  const size = Math.ceil(layout.rows / layout.lanes);
  const out = [];
  for (let r = 0; r < layout.rows; r += size) {
    const b = [];
    for (let k = r; k < Math.min(layout.rows, r + size); k++) b.push(k);
    out.push(b);
  }
  return out;
}

export function allSpots(layout) {
  const removed = new Set(layout.removed);
  const out = [];
  for (let r = 0; r < layout.rows; r++) for (let c = 0; c < layout.perRow; c++) { const id = spotId(r, c); if (!removed.has(id)) out.push(id); }
  return out;
}

// Rows split evenly between the cameras.
export function cameraRows(layout) {
  const n = Math.min(layout.cameras, layout.rows);
  const out = [];
  let start = 0;
  for (let i = 0; i < n; i++) {
    const count = Math.floor(layout.rows / n) + (i < layout.rows % n ? 1 : 0);
    out.push({ name: "Cam " + (i + 1), color: CAM_COLORS[i % CAM_COLORS.length], from: start, to: start + count - 1 });
    start += count;
  }
  return out;
}
export function cameraForRow(layout, r) {
  return cameraRows(layout).find((c) => r >= c.from && r <= c.to);
}

// Demo data: about 3 in 4 spots taken. Used until real cameras are connected.
export function demoTaken(layout) {
  const t = new Set();
  allSpots(layout).forEach((id) => { if (Math.random() < 0.75) t.add(id); });
  return t;
}
export function tickTaken(prev, layout, keep) {
  const t = new Set(prev);
  const spots = allSpots(layout);
  const moves = Math.max(1, Math.round(spots.length / 40));
  for (let i = 0; i < moves; i++) {
    const id = spots[Math.floor(Math.random() * spots.length)];
    if (!id || id === keep) continue;
    if (t.has(id)) t.delete(id); else t.add(id);
  }
  return t;
}

// The entrance is at the bottom middle of the lot. Closest open spot to it wins.
export function closestOpen(layout, taken) {
  let best = null, bestD = Infinity;
  allSpots(layout).forEach((id) => {
    if (taken.has(id)) return;
    const p = parseSpot(id);
    const d = (layout.rows - 1 - p.r) * 2 + Math.abs(p.c - (layout.perRow - 1) / 2) * 0.6;
    if (d < bestD) { bestD = d; best = id; }
  });
  return best;
}
