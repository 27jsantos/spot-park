// The Rescan button: the camera's new count replaces whatever was typed in, and nothing changes when the camera can't count.
// Run it with:  node tests/rescan.test.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const at = (p) => path.join(path.dirname(fileURLToPath(import.meta.url)), "..", p), src = fs.existsSync(at("src/lotRescan.js")) ? "src/" : "";
const load = (code) => import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
const read = (f) => fs.readFileSync(at(src + f), "utf8").replace(/^import .*supabaseClient.*$/m, "const supabase = globalThis.fakeDb;");
let live, row, spots, turn = 0;
const db = {
  from: (t) => ({
    select: () => ({
      or: async () => { turn++; return { data: live(turn), error: null }; },
      eq: async () => ({ data: [{ ...row }], error: null }),
    }),
    update: (v) => ({ eq: async () => { Object.assign(row, v); return { error: null }; } }),
    upsert: async (v) => { assert.equal(t, "lot_spots"); spots = v; return { error: null }; },
  }),
};
globalThis.fakeDb = db;
globalThis.lotScan = await load(read("lotScan.js"));
const { rescanLot, saveRescan, rescanText } = await load(read("lotRescan.js").replace(/^import .*lotScan.*$/m, "const { kept, saveLotSpots } = globalThis.lotScan;"));
const ago = (s) => new Date(Date.now() - s * 1000).toISOString(), quick = { waitMs: 60, everyMs: 5 }, when = () => "9:57 PM";
const set = (l) => { live = l; turn = 0; row = { id: 7, open_spots: 1, total_spots: 99 }; };
const lot = { id: 7, open_spots: 1, total_spots: 99 }, cam = (id, o, k, t) => ({ lot_id: id, open_spots: o, taken_spots: k, updated_at: t });
const old = ago(20), fresh = ago(1), gone = ago(9000);

set((n) => [cam("7", 9, 17, n > 2 ? fresh : old)]);
let r = await rescanLot(lot, quick);
assert.deepEqual([r.kind, r.open, r.total, r.saved, row.open_spots, row.total_spots], ["done", 9, 26, true, 9, 26]);
assert.match(rescanText(r, when).text, /9 of 26 spots open\. Fixed the total, it said 99\./);

set((n) => [cam("7", 3, 7, n > 1 ? fresh : old), cam("7:2", 4, 6, n > 3 ? fresh : old)]); // waits for both cameras
r = await rescanLot(lot, quick); assert.deepEqual([r.open, r.total, row.total_spots], [7, 20, 20]);

const same = (why) => assert.deepEqual([row.open_spots, row.total_spots], [1, 99], why);
set((n) => [cam("7", 3, 7, n > 1 ? fresh : old), cam("7:2", 4, 6, gone)]); // one camera is off: its spots must not disappear
r = await rescanLot(lot, quick); assert.deepEqual([r.kind, r.off, r.saved], ["done", 1, false]); same("camera missing");
set((n) => [cam("7", 7, 21, n > 1 ? fresh : old), cam("7:2", 4, 7, ago(13 * 86400)), cam("7:3", 2, 43, ago(17 * 86400))]); // old cameras nobody uses any more don't block the count
r = await rescanLot(lot, quick); assert.deepEqual([r.off, r.saved, row.open_spots, row.total_spots], [0, true, 7, 28]);
set((n) => [cam("7", 9, 17, n > 1 ? fresh : old)]);
r = await rescanLot({ ...lot, team: true }, quick); assert.deepEqual([r.kind, r.saved], ["done", false]); same("team");
set(() => [cam("7", 9, 17, gone)]); assert.equal((await rescanLot(lot, quick)).kind, "offline"); same("offline");
set(() => [cam("7", 9, 17, old)]); assert.equal((await rescanLot(lot, quick)).kind, "offline"); same("no new scan");
set((n) => [cam("7", -1, 0, n > 1 ? fresh : old)]); assert.equal((await rescanLot(lot, quick)).kind, "dark"); same("dark");
set(() => []); assert.equal((await rescanLot(lot, quick)).kind, "photo"); same("no camera");

const box = [0, 0, 0.1, 0.1], s = (taken, keep = true) => ({ box, taken, keep, checked: true });
set(() => []); r = await saveRescan(lot, { total: 4, typed: null, spots: [s(false), s(false), s(true), s(false, false), s(undefined)], photo: { ratio: 2 }, plants: [] });
assert.deepEqual([row.open_spots, row.total_spots, spots.spots.length, spots.cam_order], [2, 4, 4, 1]);
set(() => []); spots = null; r = await saveRescan({ ...lot, open_spots: 50 }, { total: 30, typed: 30, spots: null }); assert.deepEqual([row.open_spots, row.total_spots, spots], [30, 30, null]);
console.log("Rescan: all good.");
