// The drawing from above must always match the photo: same spots, same names, same open and taken,
// and it faces the same way. Run it with:  node tests/drawing.test.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), at = (p) => path.join(here, "..", p);
const load = async (file) => import("data:text/javascript;base64," + Buffer.from(fs.readFileSync(file, "utf8").replace(/^import .*supabaseClient.*$/m, "const supabase = globalThis.fakeDb;").replace(/^import .*lotScenes.*$/m, "const SCENES = globalThis.scenes;")).toString("base64"));
const src = fs.existsSync(at("src/liveLot.js")) ? "src/" : "";
const { SCENES } = await load(at(src + "lotScenes.js")); globalThis.scenes = SCENES;
const { lotDrawing, lotPlan, diagramRows, spotNames, camCounts, photoSpots } = await load(at(src + "liveLot.js"));
const { defaultLayout, fixLayout, allSpots } = await load(at(src + "lotLayout.js"));
const LOTS = JSON.parse(fs.readFileSync(path.join(here, "lots.json"), "utf8"));

let bad = 0, checks = 0;
const must = (ok, what) => { checks++; if (!ok) { bad++; if (bad < 40) console.log("  WRONG:", what); } };
const camOf = (l, boxes = l.boxes, plan = l.plan) => ({ key: "1", offline: false, dark: false, time: new Date(), width: l.width, height: l.height, moving: [], preds: boxes.map(([a, b, c, d, e], i) => ({ x: (a + c) / 2, y: (b + d) / 2, w: c - a, h: d - b, empty: !!e, plan: plan?.length === boxes.length ? plan[i] : null })) });

// Two shapes with 4 corners: do they overlap? (Touching is fine.) "room" makes the first one deeper, like a lane next to it.
const shrink = (s, k = 0.985) => s.q.map(([x, y]) => [s.x + (x - s.x) * k, s.y + (y - s.y) * k]);
function overlap(A, B) {
  for (const s of [A, B]) for (const k of [0, 1]) {
    const n = [s[k][1] - s[k + 1][1], s[k + 1][0] - s[k][0]], on = (l) => l.map((p) => p[0] * n[0] + p[1] * n[1]), P = on(A), Q = on(B);
    if (Math.max(...P) <= Math.min(...Q) || Math.max(...Q) <= Math.min(...P)) return false;
  }
  return true;
}
const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) < 1.2 * (a.long + b.long);
const inside = ([x, y], q) => { let n = 0; for (let k = 0; k < 4; k++) { const a = q[k], b = q[(k + 1) % 4]; n += (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) > 0 ? 1 : -1; } return Math.abs(n) === 4; };
let pairs = 0, turnedAway = 0;
const ROOMS = [[{ width: 527, height: 367, cars: true }, 0], [{ width: 356, height: 220, cars: true }, 0], [{ width: 347, most: 60 }, 30]]; // owner page, owner page on a phone, lot view and app
function check(name, cam, quick) {
  const names = spotNames(cam), n = cam.preds.length;
  ROOMS.forEach(([room, small], at) => {
    const d = lotDrawing(cam, room, small), all = d.spots.flatMap((s) => s.q);
    must(d.spots.length === n && new Set(d.spots.map((s) => s.i)).size === n, `${name}: ${d.spots.length} spots drawn, ${n} in the photo`);
    must(new Set(d.spots.map((s) => s.name)).size === n, `${name}: a name is used twice`);
    for (const s of d.spots) must(s.name === names[s.i] && s.empty === cam.preds[s.i].empty, `${name}: spot ${s.name} differs from the photo`);
    must(d.spots.filter((s) => s.empty).length === camCounts([cam])?.open || !n, `${name}: open count`);
    must(d.spots.every((s) => [s.x, s.y, s.wide, s.long, s.turn, ...s.stop, ...s.q.flat()].every(Number.isFinite)), `${name}: a spot has no place`);
    must(all.every(([x, y]) => x >= 5 && y >= 5 && x <= d.width - 5 && y <= d.height - 5), `${name}: a spot is outside the drawing`);
    const size = (s) => [Math.hypot(s.q[3][0] - s.q[0][0], s.q[3][1] - s.q[0][1]), Math.abs((s.q[3][0] - s.q[0][0]) * (s.q[1][1] - s.q[0][1]) - (s.q[3][1] - s.q[0][1]) * (s.q[1][0] - s.q[0][0]))];
    if (n) { const one = size(d.spots[0]); must(d.spots.every((s) => size(s).every((v, k) => Math.abs(v / one[k] - 1) < 0.02)), `${name}: spots differ in size`); }
    if (n && !d.scene.room) must(d.cars.length > 0 || Math.abs(Math.min(...all.map((c) => c[0])) + Math.max(...all.map((c) => c[0])) - d.width) < 1, `${name}: not centered`);
    if (at) return;
    const q = d.spots.map((s) => shrink(s));
    must(d.spots.every((a, i) => d.spots.every((b, j) => j <= i || !near(a, b) || !overlap(q[i], q[j]))), `${name}: two spots on top of each other`);
    if (n) must(d.scene.dashes.length > 0, `${name}: no lane at all`);
    for (const l of d.scene?.dashes || []) for (const k of [0, 2]) { const p = [l[k] * d.scale + d.left, l[k + 1] * d.scale + d.top]; must(!q.some((s) => inside(p, s)), `${name}: a lane line runs over a spot`); }
    for (const c of d.cars) must(d.spots.every((s, i) => !overlap(q[i], shrink(c))), `${name}: a car in the lane is on a spot`);
    if (quick) return;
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

const nothingOn = (name, cam, least = 6) => {
const poly = (l) => l.reduce((q, v, i) => { if (i % 2) q[q.length - 1].push(v); else q.push([v]); return q; }, []);
const apart = ([x, y], q) => { if (inside([x, y], q)) return 0; let m = Infinity; for (let k = 0; k < 4; k++) { const a = q[k], b = q[(k + 1) % 4], d = [b[0] - a[0], b[1] - a[1]], t = Math.max(0, Math.min(1, ((x - a[0]) * d[0] + (y - a[1]) * d[1]) / (d[0] ** 2 + d[1] ** 2))); m = Math.min(m, Math.hypot(x - a[0] - d[0] * t, y - a[1] - d[1] * t)); } return m; };
  const d = lotDrawing(cam), g = d.scene, q = d.spots.map((s) => s.q.map(([x, y]) => [(x - d.left) / d.scale, (y - d.top) / d.scale]));
  must(g.trees?.length >= least, name + ": its trees are missing");
  for (const [x, y, r] of g.trees) must(q.every((s) => apart([x, y], s) > 0.7 * r), name + ": a tree on a spot");
  for (const [x, y, x2, y2, w] of g.strips) for (let t = 0; t <= 1; t += 0.02) must(q.every((s) => apart([x + (x2 - x) * t, y + (y2 - y) * t], s) > w / 2), name + ": a planted strip on a spot");
  for (const [x, y, x2, y2] of g.walls) for (let t = 0; t <= 1; t += 0.05) must(q.every((s) => apart([x + (x2 - x) * t, y + (y2 - y) * t], s) > 6), name + ": a wall on a spot");
  for (const i of g.islands) { const p = poly(i); p.forEach((a, k) => { const b = p[(k + 1) % p.length]; for (let t = 0; t < 1; t += 0.02) must(q.every((s) => apart([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], s) > 1), name + ": an island on a spot"); }); }
};
run("the 5 example lots", () => { for (const [n, l] of Object.entries(LOTS.examples)) { check(n, camOf(l)); check(n + " from its boxes alone", camOf(l, l.boxes, null)); } });
if (fs.existsSync(at("demo/drawings.js"))) {
  const { DRAWINGS } = await load(at("demo/drawings.js"));
  run("the example lots' own drawings", () => { for (const [n, l] of Object.entries(LOTS.examples)) { const cam = { ...camOf(l), key: n + " own", drawing: DRAWINGS[n].drawing }; check(n + " own drawing", cam); must(Object.values(spotNames(cam)).every((k) => DRAWINGS[n].drawing.spots[k] && DRAWINGS[n].marks[k]), n + ": a spot is missing in its drawing"); must(lotDrawing(cam).scene.strips?.length > 0, n + ": its own drawing is not used"); } });
}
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
run("the real lots with what is around their spots", () => {
  for (const [n, l] of Object.entries(LOTS.real)) for (let k = 0; k < 30; k++) for (const id of ["1", "1:2"]) {
    const boxes = l.boxes.map((b) => [...b.slice(0, 4), rnd() < 0.4 ? 1 : 0]), some = k ? boxes.filter(() => rnd() > 0.1) : boxes, cam = { ...camOf(l, some, null), key: id + n + k, scene: SCENES[id] };
    check(`${n} with scene ${id}`, cam); nothingOn(`${n} with scene ${id}`, cam);
  }
  for (const [rows, per] of [[1, 1], [1, 2], [1, 8], [2, 7], [4, 9]]) for (const turn of [0, 30, 90, 180]) { const l = made(turn, rows, per), cam = { ...camOf(l), key: `s${rows}${per}${turn}`, scene: SCENES["1"] }; check("made up with scene", cam); nothingOn("made up with scene", cam); }
  const own = SCENES["1:3"].drawing, all = Object.values(own.spots);
  must(all.length === 45 && all.every((a, i) => all.every((b, j) => j <= i || !overlap(a.q, b.q))), "street camera: two spots on top of each other");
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
      for (const a of r.spots) for (const b of rows[k + 1].spots) {
        const s = by[a.i], q = by[b.i], [p0, p1, p2, p3] = shrink(s), v = [p1[0] - p0[0], p1[1] - p0[1]], along = [s.q[3][0] - s.q[0][0], s.q[3][1] - s.q[0][1]], pitch = Math.hypot(...along);
        const more = (1.17 * pitch * pitch) / Math.abs(v[0] * along[1] - v[1] * along[0]), deep = [[p0[0] - v[0] * more, p0[1] - v[1] * more], [p1[0] + v[0] * more, p1[1] + v[1] * more], [p2[0] + v[0] * more, p2[1] + v[1] * more], [p3[0] - v[0] * more, p3[1] - v[1] * more]];
        must(!overlap(deep, shrink(q)), `${name}: the lane by ${s.name} and ${q.name} is too narrow`);
      }
    });
  };
  room(camOf(LOTS.real.test), "test lot"); room(camOf(LOTS.real.window || Object.values(LOTS.real)[1]), "window lot");
  for (const turn of [0, 15, 45, 80, 100, 150]) for (const n of [2, 3, 5, 12]) room(camOf(made(turn, n, 8)), `${n} rows at ${turn}`);
});
run("spots with painted corners lean like the paint, at most down to 64 degrees", () => {
  for (const lean of [0, 0.3, -0.3, 2]) {
    const l = made(0, 4, 8), side = (k) => (Math.floor(k) % 2 ? -1 : 1);
    l.plan = l.plan.map((p, i) => { const [a, b, c, d] = l.boxes[i], x = (a + c) / 2, y = (b + d) / 2, s = lean * 24 * side(p[1]); return [...p, x - 28 - s, y - 24, x + 28 - s, y - 24, x + 28 + s, y + 24, x - 28 + s, y + 24]; });
    const cam = { ...camOf(l), key: "lean" + lean }, d = lotDrawing(cam);
    check("leaning " + lean, cam);
    for (const s of d.spots) { const v = [s.q[1][0] - s.q[0][0], s.q[1][1] - s.q[0][1]], got = v[0] / v[1], want = lean * side(l.plan[s.i][1]), most = 1 / Math.tan((64 * Math.PI) / 180); must(Math.abs(got - Math.max(-most, Math.min(most, want))) < 0.03, `lean of ${s.name}: ${got.toFixed(2)} instead of ${want}`); }
  }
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
run("cars that are not in a spot: orange or blue, never on a spot, a tree or each other, and never counted", () => {
  const inside = ([x, y], q) => q.every((a, i) => { const b = q[(i + 1) % 4]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) >= 0; }) || q.every((a, i) => { const b = q[(i + 1) % 4]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]) <= 0; });
  const dots = (q) => { const o = []; for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) { const u = i / 8, v = j / 8, m = (k) => (q[0][k] * (1 - u) + q[1][k] * u) * (1 - v) + (q[3][k] * (1 - u) + q[2][k] * u) * v; o.push([m(0), m(1)]); } return o; };
  let shown = 0, asked = 0;
  for (const [n, l] of [...Object.entries(LOTS.real), ...Object.entries(LOTS.examples)]) for (const scene of [null, SCENES["1"]]) for (let k = 0; k < 8; k++) {
    const w = l.width, h = l.height, some = (m) => Array.from({ length: m }, () => { const x = rnd() * 0.85 * w, y = rnd() * 0.85 * h; return [x, y, x + 0.08 * w, y + 0.08 * h]; });
    const base = { ...camOf(l), key: n + "loose" + !!scene, scene }, cam = { ...base, moving: some(k % 3), offSpot: some(1 + (k % 2)) }, d = lotDrawing(cam, { width: 700, height: 420, cars: true });
    asked += cam.moving.length + cam.offSpot.length; shown += d.cars.length;
    must(camCounts([{ ...cam, time: new Date() }]).open === camCounts([{ ...base, time: new Date() }]).open, n + ": the count changed");
    must(!lotDrawing(cam, { width: 700, height: 420 }).cars.length, n + ": cars where nobody asked for them");
    d.cars.forEach((c, i) => {
      must(c.kind === "off" || c.kind === "moving", n + ": kind");
      must(d.spots.every((s) => !dots(c.q).some((p) => inside(p, s.q))), n + ": a car on a spot");
      must(d.cars.every((o, j) => i === j || !dots(c.q).some((p) => inside(p, o.q))), n + ": two cars on each other");
      must((d.scene.trees || []).every(([x, y]) => !inside([x * d.scale + d.left, y * d.scale + d.top], c.q)), n + ": a car under a tree");
    });
    const p = photoSpots(cam);
    must(p.cars.length === cam.preds.filter((s) => !s.empty).length + cam.moving.length + cam.offSpot.length, n + ": green is not cut out of every car");
  }
  must(shown >= 0.98 * asked, `only ${shown} of ${asked} cars drawn`);
});
run("trees found in the photo: near the right spot, never on a spot or a car, and the spots stay put", () => {
  const inside = ([x, y], q) => { const s = q.map((a, i) => { const b = q[(i + 1) % 4]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); }); return s.every((v) => v >= 0) || s.every((v) => v <= 0); };
  for (const [n, l] of [...Object.entries(LOTS.real), ...Object.entries(LOTS.examples)]) for (const plan of [l.plan, null]) for (let k = 1; k < 10; k++) {
    const plants = Array.from({ length: k * 6 }, () => [rnd(), (rnd() * l.height) / l.width, 0.005 + rnd() * 0.05]), w = l.width, h = l.height;
    const base = { ...camOf(l, l.boxes, plan), key: n + !!plan + k }, cam = { ...base, key: base.key + "p", scene: plants.length ? { plants } : null, offSpot: [[0.4 * w, 0.4 * h, 0.5 * w, 0.5 * h]], moving: [] };
    check(n + " with plants", cam); if (lotDrawing(cam).scene.trees?.length) nothingOn(n + " with plants", cam, 1); // none left when every one was under a spot
    const d = lotDrawing(cam, { width: 700, height: 420, cars: true });
    must(d.spots.length === l.boxes.length, n + ": a spot is gone");
    for (const [x, y] of d.scene.trees || []) for (const c of d.cars) must(!inside([x * d.scale + d.left, y * d.scale + d.top], c.q), n + ": a car under a tree");
  }
});
run("no tree stands in the lane between two rows", () => {
  const l = made(0, 2, 8), far = { ...l }, ys = [...new Set(l.boxes.map((b) => b[1]))].sort((a, b) => a - b), mid = (ys[0] + ys[ys.length - 1] + (l.boxes[0][3] - l.boxes[0][1])) / 2;
  const cam = { ...camOf(l), key: "lane" }, plain = lotDrawing(cam), at = (y) => l.boxes.slice(0, 8).map(([a, , c]) => [(a + c) / 2 / l.width, y / l.width, 0.01]);
  const rows = [...new Set(plain.spots.map((s) => Math.round(s.y)))].sort((a, b) => a - b), gap = rows[rows.length - 1] - rows[0];
  const d = lotDrawing({ ...cam, key: "lane2", scene: { plants: [...at(mid), ...at(ys[0] - 30)] } }), y = (t) => t[1] * d.scale + d.top, top = Math.min(...d.spots.map((s) => s.y)), low = Math.max(...d.spots.map((s) => s.y));
  if (gap > 2.6 * plain.spots[0].wide) must((d.scene.trees || []).every((t) => y(t) < top || y(t) > low), "a tree in the lane");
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
  const { fetchApprovedSpots: get } = await import("data:text/javascript;base64," + Buffer.from(fs.readFileSync(at(src + "liveLot.js"), "utf8").replace(/^import .*supabaseClient.*$/m, "const supabase = globalThis.fakeDb; // 2").replace(/^import .*lotScenes.*$/m, "const SCENES = globalThis.scenes;")).toString("base64"));
  const [cam] = await get(1);
  run("a new lot from the AI scan is drawn from the approved spots", () => check("approved", { ...cam, time: new Date() }));
}
const other = at(src ? "../SpotAuraApp-blue-boxes/liveLot.js" : "../ParkHourly-blue-boxes/src/liveLot.js");
if (fs.existsSync(other)) run("website and app use the same drawing code", () => { const part = (f) => { const s = fs.readFileSync(f, "utf8"); return s.slice(s.indexOf("// ---------- Diagram")); }; must(part(other) === part(at(src + "liveLot.js")), "the two copies differ"); });
console.log(`     ${pairs} steps along rows compared with the photo, ${turnedAway} turned more than 45 degrees`);
console.log(bad ? `\n${bad} of ${checks} checks failed` : `\nAll ${checks} checks passed`);
process.exit(bad ? 1 : 0);
