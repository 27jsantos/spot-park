// The drawing from above must always match the photo: same spots, same names, same open and taken,
// and it faces the same way. Run it with:  node tests/drawing.test.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), at = (p) => path.join(here, "..", p);
const load = async (file) => import("data:text/javascript;base64," + Buffer.from(fs.readFileSync(file, "utf8").replace(/^import .*supabaseClient.*$/m, "const supabase = globalThis.fakeDb;")).toString("base64"));
const src = fs.existsSync(at("src/liveLot.js")) ? "src/" : "";
const { lotDrawing, diagramRows, spotNames, camCounts } = await load(at(src + "liveLot.js"));
const { defaultLayout, fixLayout, allSpots } = await load(at(src + "lotLayout.js"));
const LOTS = JSON.parse(fs.readFileSync(path.join(here, "lots.json"), "utf8"));

let bad = 0, checks = 0;
const must = (ok, what) => { checks++; if (!ok) { bad++; if (bad < 40) console.log("  WRONG:", what); } };
const camOf = (l, boxes = l.boxes, plan = l.plan) => ({ key: "1", offline: false, dark: false, time: new Date(), width: l.width, height: l.height, moving: [], preds: boxes.map(([a, b, c, d, e], i) => ({ x: (a + c) / 2, y: (b + d) / 2, w: c - a, h: d - b, empty: !!e, plan: plan?.length === boxes.length ? plan[i] : null })) });

// What has to be true for every lot, on every screen (all of them draw lotDrawing).
function check(name, cam, turned) {
  for (const shape of [0, 1.4]) {
    const d = lotDrawing(cam, shape), names = spotNames(cam), n = cam.preds.length;
    must(d.spots.length === n && new Set(d.spots.map((s) => s.i)).size === n, `${name}: ${d.spots.length} spots drawn, ${n} in the photo`);
    must(new Set(d.spots.map((s) => s.name)).size === n, `${name}: a name is used twice`);
    for (const s of d.spots) must(s.name === names[s.i] && s.empty === cam.preds[s.i].empty, `${name}: spot ${s.name} differs from the photo`);
    must(d.spots.filter((s) => s.empty).length === camCounts([cam])?.open || !n, `${name}: open count`);
    must(d.spots.every((s) => s.x >= 0 && s.y >= 0 && s.x + s.w <= d.width + 0.01 && s.y + s.h <= d.height + 0.01), `${name}: a spot is outside the drawing`);
    must(d.spots.every((a) => d.spots.every((b) => a.i >= b.i || a.x + a.w <= b.x + 0.01 || b.x + b.w <= a.x + 0.01 || a.y + a.h <= b.y + 0.01 || b.y + b.h <= a.y + 0.01)), `${name}: two spots on top of each other`);
    if (turned !== undefined) must(d.turned === turned, `${name}: should run ${turned ? "up and down" : "left to right"}`);
    // In one row: from one end to the other, the drawing goes the same way as the photo.
    const by = Object.fromEntries(d.spots.map((s) => [s.i, s])), key = d.turned ? "y" : "x";
    for (const row of diagramRows(cam)) for (let k = 3; k < row.length; k++) {
      const a = row[k - 3].i, b = row[k].i, photo = cam.preds[b][key] - cam.preds[a][key];
      if (Math.abs(photo) > 0.25 * (cam.preds[a].w + cam.preds[b].w)) must(Math.sign(photo) === Math.sign(by[b][key] - by[a][key]), `${name}: ${names[a]} and ${names[b]} are swapped`);
    }
  }
}

let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const run = (title, f) => { const was = bad; f(); console.log(bad === was ? "ok   " : "FAIL ", title); };

run("the 5 example lots", () => { for (const [n, l] of Object.entries(LOTS.examples)) { check(n, camOf(l), true); check(n + " from its boxes alone", camOf(l, l.boxes, null), true); } });
run("the test lot and the window photo lot, 100 scans each with other cars", () => {
  for (const [n, l] of Object.entries(LOTS.real)) {
    check(n, camOf(l), false);
    const first = JSON.stringify(spotNames(camOf(l)));
    for (let k = 0; k < 100; k++) {
      const boxes = l.marks.map(([a, b, c, d]) => { if (rnd() < 0.4) return [a, b, c, d, 1]; const w = (c - a) * 0.8, h = w * (0.75 + 0.35 * rnd()), x = (a + c) / 2; return [x - w / 2, d - h, x + w / 2, d, 0]; });
      const cam = camOf(l, boxes);
      check(n, cam, false);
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
    const l = made(turn, rows, per), steep = Math.abs(Math.sin((turn * Math.PI) / 180));
    check(`${rows} x ${per} at ${turn}`, camOf(l), per > 1 && (steep > 0.8 || steep < 0.6) ? steep > 0.8 : undefined);
    check(`${rows} x ${per} at ${turn} from its boxes alone`, camOf(l, l.boxes, null));
  }
});
run("a spot added or removed", () => {
  const all = made(80, 2, 9), less = made(80, 2, 9, [4]);
  check("before", camOf(all), true); check("one removed", camOf(less), true);
  must(lotDrawing(camOf(all)).spots.length === lotDrawing(camOf(less)).spots.length + 1, "one spot less");
  const drawn = lotDrawing(camOf(less)).spots, gaps = [...new Set(drawn.map((s) => s.name[0]))].map((r) => { const ys = drawn.filter((s) => s.name[0] === r).map((s) => s.y).sort((a, b) => a - b); return ys.filter((y, i) => i && y - ys[i - 1] > 60).length; });
  must(gaps.join("") === "10" || gaps.join("") === "01", "the gap stays where it is in the photo");
  check("no spots at all", camOf({ width: 100, height: 100, boxes: [] }));
});
run("a plan that doesn't fit the boxes is not used", () => { const l = made(0, 2, 8); check("short plan", camOf(l, l.boxes, l.plan.slice(1)), false); });
run("two cameras: each has its own drawing, and the counts add up", () => {
  const a = camOf(LOTS.examples.staff), b = camOf(made(0, 2, 6));
  check("camera 1", a, true); check("camera 2", b, false);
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
  run("a new lot from the AI scan is drawn from the approved spots", () => check("approved", { ...cam, time: new Date() }, true));
}
const other = at(src ? "../SpotAuraApp-blue-boxes/liveLot.js" : "../ParkHourly-blue-boxes/src/liveLot.js");
if (fs.existsSync(other)) run("website and app use the same drawing code", () => { const part = (f) => { const s = fs.readFileSync(f, "utf8"); return s.slice(s.indexOf("// ---------- Diagram")); }; must(part(other) === part(at(src + "liveLot.js")), "the two copies differ"); });
console.log(bad ? `\n${bad} of ${checks} checks failed` : `\nAll ${checks} checks passed`);
process.exit(bad ? 1 : 0);
