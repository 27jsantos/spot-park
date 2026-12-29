// The drawing from above must always match the photo: same spots, same names, same open and taken,
// and it faces the same way. Run it with:  node tests/drawing.test.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), at = (p) => path.join(here, "..", p);
const load = async (file) => import("data:text/javascript;base64," + Buffer.from(fs.readFileSync(file, "utf8").replace(/^import .*supabaseClient.*$/m, "const supabase = globalThis.fakeDb;")).toString("base64"));
const src = fs.existsSync(at("src/liveLot.js")) ? "src/" : "";
const { lotDrawing, lotPlan, diagramRows, spotNames, camCounts } = await load(at(src + "liveLot.js"));
const { defaultLayout, fixLayout, allSpots } = await load(at(src + "lotLayout.js"));
const LOTS = JSON.parse(fs.readFileSync(path.join(here, "lots.json"), "utf8"));

let bad = 0, checks = 0;
const must = (ok, what) => { checks++; if (!ok) { bad++; if (bad < 40) console.log("  WRONG:", what); } };
const camOf = (l, boxes = l.boxes, plan = l.plan) => ({ key: "1", offline: false, dark: false, time: new Date(), width: l.width, height: l.height, moving: [], preds: boxes.map(([a, b, c, d, e], i) => ({ x: (a + c) / 2, y: (b + d) / 2, w: c - a, h: d - b, empty: !!e, plan: plan?.length === boxes.length ? plan[i] : null })) });

// What has to be true for every lot, on every screen (all of them draw lotDrawing).
const cornersOf = (s, less = 0.98) => { const a = (s.turn * Math.PI) / 180, c = Math.cos(a), n = Math.sin(a), w = s.w * less, h = s.h * less; return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [s.x + (p * w * c - q * h * n) / 2, s.y + (p * w * n + q * h * c) / 2]); };
function overlap(a, b) {
  if (Math.hypot(a.x - b.x, a.y - b.y) * 2 > Math.hypot(a.w, a.h) + Math.hypot(b.w, b.h)) return false;
  const A = cornersOf(a), B = cornersOf(b);
  return [a.turn, a.turn + 90, b.turn, b.turn + 90].every((t) => { const r = (t * Math.PI) / 180, on = (l) => l.map(([x, y]) => x * Math.cos(r) + y * Math.sin(r)), p = on(A), q = on(B); return Math.max(...p) > Math.min(...q) && Math.max(...q) > Math.min(...p); });
}
let pairs = 0, turnedAway = 0;
const ROOMS = [[{ width: 527, height: 367, cars: true }, 0], [{ width: 356, height: 220, cars: true }, 0], [{ width: 347, most: 44 }, 21]]; // owner page, owner page on a phone, lot view and app
function check(name, cam, straight) {
  const names = spotNames(cam), n = cam.preds.length;
  ROOMS.forEach(([room, small], at) => {
    const d = lotDrawing(cam, room, small);
    must(d.spots.length === n && new Set(d.spots.map((s) => s.i)).size === n, `${name}: ${d.spots.length} spots drawn, ${n} in the photo`);
    must(new Set(d.spots.map((s) => s.name)).size === n, `${name}: a name is used twice`);
    for (const s of d.spots) must(s.name === names[s.i] && s.empty === cam.preds[s.i].empty, `${name}: spot ${s.name} differs from the photo`);
    must(d.spots.filter((s) => s.empty).length === camCounts([cam])?.open || !n, `${name}: open count`);
    must(d.spots.every((s) => [s.x, s.y, s.w, s.h, s.turn].every(Number.isFinite)), `${name}: a spot has no place`);
    must(d.spots.every((s) => cornersOf(s, 1).every(([x, y]) => x >= 11.9 && y >= 11.9 && x <= d.width - 11.9 && y <= d.height - 11.9)), `${name}: a spot is outside the drawing`);
    must(d.spots.every((s) => Math.abs(s.w - d.spots[0].w) < 0.01 && Math.abs(s.h - d.spots[0].h) < 0.01), `${name}: spots differ in size`);
    if (n) must(Math.abs(Math.min(...d.spots.flatMap((s) => cornersOf(s, 1).map((c) => c[0]))) + Math.max(...d.spots.flatMap((s) => cornersOf(s, 1).map((c) => c[0]))) - d.width) < 1 || d.cars.length > 0, `${name}: not centered`);
    if (at) return;
    must(d.spots.every((a, i) => d.spots.every((b, j) => j <= i || !overlap(a, b))), `${name}: two spots on top of each other`);
    // Lanes: a car fits between two rows that face each other, and no dashed line runs over a spot.
    for (const l of d.lines) must(l.every((p) => Number.isFinite(p.x + p.y) && d.spots.every((q) => !overlap(q, { ...p, w: 1, h: 1, turn: 0 }))), `${name}: a lane line runs over a spot`);
    must(!n || d.lines.length > 0, `${name}: no lane at all`);
    for (const c of d.cars) must(d.spots.every((s) => !overlap(s, c)), `${name}: a car in the lane is on a spot`);
    if (straight) return;
    // Along every row, the drawing goes the same way as the photo.
    const by = Object.fromEntries(d.spots.map((s) => [s.i, s]));
    for (const row of diagramRows(cam)) for (let k = 1; k < row.length; k++) {
      const a = row[Math.max(0, k - 2)].i, b = row[k].i, foot = (i) => cam.preds[i].y + cam.preds[i].h / 2;
      const px = cam.preds[b].x - cam.preds[a].x, py = foot(b) - foot(a), dx = by[b].x - by[a].x, dy = by[b].y - by[a].y;
      pairs++;
      const way = (px * dx + py * dy) / Math.hypot(px, py) / Math.hypot(dx, dy);
      if (way < 0.7) turnedAway++;
      must(way > 0, `${name}: ${names[a]} to ${names[b]} goes the other way than in the photo`);
    }
  });
}

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const run = (title, f) => { const was = bad; f(); console.log(bad === was ? "ok   " : "FAIL ", title); };

run("the 5 example lots", () => { for (const [n, l] of Object.entries(LOTS.examples)) { check(n, camOf(l)); check(n + " from its boxes alone", camOf(l, l.boxes, null)); } });
run("the test lot and the window photo lot, 100 scans each with other cars", () => {
  for (const [n, l] of Object.entries(LOTS.real)) {
    check(n, camOf(l));
    const first = JSON.stringify(spotNames(camOf(l)));
    for (let k = 0; k < 100; k++) {
      const boxes = l.marks.map(([a, b, c, d]) => { if (rnd() < 0.4) return [a, b, c, d, 1]; const w = (c - a) * 0.8, h = w * (0.75 + 0.35 * rnd()), x = (a + c) / 2; return [x - w / 2, d - h, x + w / 2, d, 0]; });
      const cam = camOf(l, boxes);
      check(n, cam);
      must(JSON.stringify(spotNames(cam)) === first, `${n}: names changed when cars came and went`);
      check(n + " from its boxes alone", camOf(l, boxes, null));
    }
  }
});
// Made-up lots: rows of spots at any angle, as boxes in a photo of 1600 by 900.
function made(turn, rows, per, skip = []) {
  const r = (turn * Math.PI) / 180, boxes = [], plan = [];
  let line = 0;
  for (let k = 0; k < rows; k++) {
    if (k) line += k % 2 ? 1 : 2;
    for (let j = 0; j < per; j++) {
      if (skip.includes(k * per + j)) continue;
      const u = (j - (per - 1) / 2) * 62, v = (line - (rows - 1)) * 78, x = 800 + u * Math.cos(r) - v * Math.sin(r), y = 450 + u * Math.sin(r) + v * Math.cos(r);
      const open = rnd() < 0.4 ? 1 : 0;
      boxes.push([x - 28, y - 24, x + 28, y + 24, open]); plan.push([j, line]);
    }
  }
  return { width: 1600, height: 900, boxes, plan };
}
run("made-up lots: one row, slanted, up and down, seen from the other side", () => {
  for (const turn of [-170, -135, -100, -90, -60, -30, 0, 10, 20, 30, 60, 75, 90, 120, 150, 180]) for (const [rows, per] of [[1, 1], [1, 2], [1, 8], [2, 7], [4, 9]]) {
    const l = made(turn, rows, per);
    check(`${rows} x ${per} at ${turn}`, camOf(l));
    check(`${rows} x ${per} at ${turn} from its boxes alone`, camOf(l, l.boxes, null));
  }
});
run("a spot added or removed", () => {
  const all = made(80, 2, 9), less = made(80, 2, 9, [4]);
  check("before", camOf(all)); check("one removed", camOf(less));
  must(lotDrawing(camOf(all)).spots.length === lotDrawing(camOf(less)).spots.length + 1, "one spot less");
  const by = Object.fromEntries(lotDrawing(camOf(less)).spots.map((s) => [s.name, s])), far = (a, b) => Math.hypot(by[a].x - by[b].x, by[a].y - by[b].y);
  const gap = ["A", "B"].filter((r) => by[r + "8"] && !by[r + "9"])[0];
  must(Math.abs(far(gap + "4", gap + "5") / far(gap + "3", gap + "4") - 2) < 0.1, "the gap stays where it is in the photo");
  check("no spots at all", camOf({ width: 100, height: 100, boxes: [] }));
});
run("cars in the lanes never sit on a spot", () => {
  for (const [n, l] of Object.entries({ ...LOTS.examples, ...LOTS.real })) for (let k = 0; k < 40; k++) {
    const x = rnd() * l.width * 0.9, y = rnd() * l.height * 0.9, w = l.width * (0.03 + 0.05 * rnd()), cam = { ...camOf(l), moving: [[x, y, x + w, y + w * 0.7]], offSpot: k % 2 ? [[y, x / 2, y + w, x / 2 + w]] : [] };
    check(n + " with cars", cam, true);
  }
});
run("rows with a lane between them leave room for a car", () => {
  const room = (cam, name) => {
    const d = lotDrawing(cam), by = Object.fromEntries(d.spots.map((s) => [s.i, s])), rows = lotPlan(cam).rows;
    rows.slice(0, -1).forEach((r, k) => {
      if (!r.lane) return;
      const a = r.spots.map((s) => by[s.i]), b = rows[k + 1].spots.map((s) => by[s.i]);
      for (const s of a) for (const q of b) must(!overlap({ ...s, h: s.h + 2 * 1.17 * s.w }, q), `${name}: the lane by ${s.name} and ${q.name} is too narrow`);
    });
  };
  room(camOf(LOTS.real.test), "test lot"); room(camOf(LOTS.real.window || Object.values(LOTS.real)[1]), "window lot");
  for (const turn of [0, 15, 45, 80, 100, 150]) for (const n of [2, 3, 5, 12]) room(camOf(made(turn, n, 8)), `${n} rows at ${turn}`);
});
run("the drawing stays still when cars come and go", () => {
  const l = LOTS.real.test, open = l.marks.map(([a, b, c, d]) => [a, b, c, d, 1]), one = lotDrawing(camOf(l, open));
  for (let k = 0; k < 20; k++) {
    const d = lotDrawing(camOf(l, open.map(([a, b, c, e]) => (rnd() < 0.5 ? [a, b, c, e, 1] : [a + 4, b - (e - b) * 0.4, c - 4, e, 0]))));
    must(d.spots.every((s, i) => Math.hypot(s.x - one.spots[i].x, s.y - one.spots[i].y) < 0.01), "a spot moved");
  }
});
run("very big lots are fast, and names that can't be read are left out", () => {
  const cam = camOf(made(12, 20, 36)), was = performance.now(), d = lotDrawing(cam, { width: 527, height: 367 });
  must(performance.now() - was < 1500, "took too long: " + Math.round(performance.now() - was) + " ms"); must(d.spots.length === 720 && (d.font === 0 || d.font >= 7), "names");
});
run("a plan that doesn't fit the boxes is not used", () => { const l = made(0, 2, 8); check("short plan", camOf(l, l.boxes, l.plan.slice(1))); });
run("two cameras: each has its own drawing, and the counts add up", () => {
  const a = camOf(LOTS.examples.staff), b = camOf(made(0, 2, 6));
  check("camera 1", a); check("camera 2", b);
  must(camCounts([a, b]).total === lotDrawing(a).spots.length + lotDrawing(b).spots.length, "total of both");
});
run("no camera: the drawing has exactly the number of spots that was typed", () => {
  for (let n = 1; n <= 720; n++) { must(allSpots(defaultLayout({ total_spots: n })).length === n, `${n} typed`); must(allSpots(fixLayout(defaultLayout({ total_spots: n }))).length === n, `${n} typed, saved`); }
});
{
  const l = LOTS.examples.main, spots = l.boxes.map(([a, b, c, d], i) => ({ name: String(i + 1), box: [a / l.width, b / l.height, c / l.width, d / l.height], ratio: l.width / l.height }));
  const q = { select: () => q, eq: () => q, order: async () => ({ data: [{ cam_order: 1, spots }] }) };
  globalThis.fakeDb = { from: () => q };
  const { fetchApprovedSpots: get } = await import("data:text/javascript;base64," + Buffer.from(fs.readFileSync(at(src + "liveLot.js"), "utf8").replace(/^import .*supabaseClient.*$/m, "const supabase = globalThis.fakeDb; // 2")).toString("base64"));
  const [cam] = await get(1);
  run("a new lot from the AI scan is drawn from the approved spots", () => check("approved", { ...cam, time: new Date() }));
}
const other = at(src ? "../SpotAuraApp-blue-boxes/liveLot.js" : "../ParkHourly-blue-boxes/src/liveLot.js");
if (fs.existsSync(other)) run("website and app use the same drawing code", () => { const part = (f) => { const s = fs.readFileSync(f, "utf8"); return s.slice(s.indexOf("// ---------- Diagram")); }; must(part(other) === part(at(src + "liveLot.js")), "the two copies differ"); });
console.log(`     ${pairs} steps along rows compared with the photo, ${turnedAway} turned more than 45 degrees`);
console.log(bad ? `\n${bad} of ${checks} checks failed` : `\nAll ${checks} checks passed`);
process.exit(bad ? 1 : 0);
