// Run: node tests/lot-alerts.test.mjs
import { alertsNow, endedText, updateLog } from "../src/lotAlerts.js";
let bad = 0;
const ok = (what, yes) => { if (!yes) bad++; console.log(yes ? "ok  " : "BAD ", what); };
const MIN = 60000, T = 1.8e12, lots = [{ id: 1, name: "North" }];
const see = (s) => alertsNow(lots, { byLot: { 1: s } });
const live = (open, spots = 50, more = {}) => ({ cam: "live", cams: 2, camsOff: 0, open, spots, full: Math.round(((spots - open) / spots) * 100), ...more });
const off = { cam: "offline", cams: 2, camsOff: 2, open: null, spots: null, full: null, updated: new Date(T - 5 * MIN) };
const night = { cam: "on", cams: 2, camsOff: 0, open: null, spots: null, full: null };

ok("room left: nothing", see(live(20)).length === 0);
ok("night: nothing", see(night).length === 0);
let r = updateLog([], see(live(3)), T);
ok("almost full is new", r.fresh.length === 1 && r.log[0].on && !r.log[0].read);
r.log[0].read = true;
r = updateLog(r.log, see(live(2)), T + MIN);
ok("still almost full: not again", r.fresh.length === 0 && r.log[0].read && r.log[0].text === "2 spots left.");
r = updateLog(r.log, see(live(0)), T + 2 * MIN);
ok("full after almost full: new, same line", r.fresh.length === 1 && r.log.length === 1 && !r.log[0].read);
r = updateLog(r.log, see(live(1)), T + 3 * MIN); r = updateLog(r.log, see(live(0)), T + 4 * MIN);
ok("one car leaving and coming back: not again", r.fresh.length === 0 && r.log.length === 1);
r = updateLog(r.log, see(live(20)), T + 5 * MIN);
ok("room again: over", !r.log[0].on && endedText(r.log[0], live(20)) === "Has Room Again");
ok("over at night: does not claim there is room", endedText(r.log[0], night) === "Earlier");
r = updateLog(r.log, see(live(0)), T + 60 * MIN);
ok("full again an hour later: new", r.fresh.length === 1 && r.log.length === 2);

let c = updateLog([], see(off), T);
ok("camera offline: starts at the last scan", c.fresh.length === 1 && c.log[0].at === T - 5 * MIN);
c.log[0].read = true;
c = updateLog(c.log, see(off), T + 3 * 1440 * MIN);
ok("still offline days later: same news", c.fresh.length === 0 && c.log.length === 1 && c.log[0].read);
c = updateLog(c.log, [], T + 3 * 1440 * MIN + MIN);
ok("camera back", endedText(c.log[0], live(20)) === "Back On" && endedText(c.log[0], live(20, 50, { camsOff: 1 })) === "Earlier");
ok("old news goes away after a week", updateLog(c.log, [], T + 11 * 1440 * MIN).log.length === 0);
ok("payment problem", alertsNow([], null, "past_due").length === 1 && alertsNow([], null, "active").length === 0);
console.log(bad ? `${bad} BAD` : "ALL OK"); process.exit(bad ? 1 : 0);
