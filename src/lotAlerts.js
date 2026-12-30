// What the owner bell remembers: camera and "lot is full" news, with the time each one started.
// Kept on this computer. It only learns something new while the website is open.
export const GAP = 30 * 60000; // gone for less than this and back again = the same news, not a new one
const KEEP = 7 * 86400000, MOST = 30;

// The news right now, from the live numbers. Lower rank = more serious.
export function alertsNow(lots, stats, billStatus) {
  const out = [];
  (lots || []).forEach((lot) => {
    const s = stats?.byLot[String(lot.id)];
    if (!s) return;
    const add = (kind, rank, title, text, stamp) => out.push({ kind, rank, lotId: String(lot.id), title: `${lot.name}: ${title}`, text, stamp });
    if (s.cam === "offline") add("cam", 0, "Camera Offline", "Check its power and internet.", s.updated ? s.updated.getTime() : null);
    else if (s.camsOff > 0) add("cam", 1, `${s.camsOff} Of ${s.cams} Cameras Offline`, "Those spots are missing from the count.");
    if (s.open === 0 && s.spots > 0) add("full", 0, "Full", "No open spots left.");
    else if (s.full > 90) add("full", 1, "Almost Full", `${s.open} ${s.open === 1 ? "spot" : "spots"} left.`);
  });
  if (billStatus === "past_due") out.push({ kind: "bill", rank: 0, lotId: "", title: "Payment Problem", text: "Your last monthly payment did not go through.", stamp: "past_due" });
  return out;
}

// Adds what is new to the list and marks what is over. Gives { log, fresh }, where fresh = just started or got worse.
export function updateLog(log, current, now) {
  const fresh = [], used = new Set();
  const next = log.filter((e) => e.on || now - e.last < KEEP).map((e) => ({ ...e, on: false }));
  current.forEach((c) => {
    let e = next.find((x) => !used.has(x.id) && x.kind === c.kind && x.lotId === c.lotId && (now - x.last <= GAP || (c.stamp != null && x.stamp === c.stamp)));
    if (!e) {
      e = { id: `${c.kind}:${c.lotId}:${now}`, kind: c.kind, lotId: c.lotId, at: c.kind === "cam" && c.stamp ? c.stamp : now, worst: c.rank, read: false };
      next.push(e);
      fresh.push(e);
    } else if (c.rank < e.worst) {
      Object.assign(e, { worst: c.rank, read: false, at: now });
      fresh.push(e);
    }
    used.add(e.id);
    Object.assign(e, { on: true, last: now, rank: c.rank, title: c.title, text: c.text, stamp: c.stamp ?? null });
  });
  next.sort((a, b) => b.on - a.on || b.at - a.at);
  return { log: next.slice(0, MOST), fresh };
}

// How a finished one ended, only when the live numbers really say so.
export function endedText(e, s) {
  if (e.kind === "cam" && s && s.cam && s.cam !== "offline" && !s.camsOff) return "Back On";
  if (e.kind === "full" && s && s.open != null && s.full <= 90) return "Has Room Again";
  return "Earlier";
}
