// The bell on the owner pages, and the list that opens under it.
import React, { createContext, useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import { alertsNow, endedText, updateLog } from "./lotAlerts";
import { popUp, usePopups } from "./popups";

export const BellSpot = createContext(null); // the bell, shown at the top of every owner page (see Head in OwnerPages.jsx)

const nameOf = (userId) => `park_aura_lot_alerts_${userId}`;
function read(userId) { try { return JSON.parse(localStorage.getItem(nameOf(userId)) || "[]"); } catch { return []; } }
function write(userId, log) { try { localStorage.setItem(nameOf(userId), JSON.stringify(log)); } catch { /* private window */ } }

// The list of lot news. Example lots start fresh every time and never make a pop-up.
export function useLotAlerts(user, lots, stats, inExample) {
  const [log, setLog] = useState(() => (inExample ? [] : read(user.id)));
  const held = useRef(log), started = useRef(false);
  const [bill, setBill] = useState(null);
  const save = (next) => { held.current = next; if (!inExample) write(user.id, next); setLog(next); };
  useEffect(() => {
    if (inExample) return;
    let alive = true;
    const ask = () => supabase.from("lot_billing").select("status").eq("owner_id", user.id).maybeSingle().then(({ data, error }) => { if (alive) setBill((old) => (error ? old || "none" : data?.status || "none")); });
    ask();
    const t = setInterval(ask, 10 * 60000);
    return () => { alive = false; clearInterval(t); };
  }, [user.id, inExample]);
  useEffect(() => {
    if (!lots || !stats || (!inExample && bill === null)) return;
    const mine = new Set(lots.map((l) => String(l.id)));
    const before = (inExample ? held.current : read(user.id)).filter((e) => !e.lotId || mine.has(e.lotId)); // lots that are gone take their news along
    const { log: next, fresh } = updateLog(before, alertsNow(lots, stats, bill), Date.now());
    save(next);
    if (started.current && !inExample) fresh.forEach((e) => popUp(e.title, e.text, e.id));
    started.current = true;
  }, [lots, stats, bill]); // eslint-disable-line react-hooks/exhaustive-deps
  return [log, () => { if (held.current.some((e) => !e.read)) save((inExample ? held.current : read(user.id)).map((e) => ({ ...e, read: true }))); }];
}

export function when(ms) {
  const d = new Date(ms), m = Math.floor((Date.now() - ms) / 60000);
  if (m < 1) return "Just Now";
  if (m < 60) return `${m} Min Ago`;
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}, ${time}`;
}

const SHAPE = {
  cam: <path d="M3 7h11v10H3zM14 11l7-4v10l-7-4M3 3l18 18" />,
  full: <path d="M12 4L2.5 20h19zM12 10v4M12 17v.01" />,
  bill: <path d="M3 6h18v12H3zM3 10h18M7 15h4" />,
  mail: <path d="M3 5h18v14H3zM3 6l9 7 9-7" />,
};
const Line = ({ children, className }) => <svg className={className} width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;

// extras = news that is not about a lot (messages, bookings, demo requests): [{ key, count, title, text, open }]
export default function OwnerBell({ log, onSeen, stats, extras, onPick, inExample }) {
  const [open, setOpen] = useState(false);
  const [fresh, setFresh] = useState(() => new Set()); // the ones that were new when the list was opened
  const box = useRef(null), bell = useRef(null);
  const [pop, flip] = usePopups();
  const unread = log.filter((e) => !e.read);
  const count = unread.length + extras.reduce((n, x) => n + x.count, 0);
  useEffect(() => {
    if (!open) return;
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const esc = (e) => { if (e.key === "Escape") { setOpen(false); bell.current?.focus(); } };
    document.addEventListener("pointerdown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);
  // News that comes in while the list is open counts as seen too.
  useEffect(() => {
    if (!open || !unread.length) return;
    setFresh((old) => new Set([...old, ...unread.map((e) => e.id)]));
    onSeen();
  }, [open, unread.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = log.filter((e) => e.on), past = log.filter((e) => !e.on);
  const row = (e) => (
    <li key={e.id} className={fresh.has(e.id) ? "new" : undefined}><button type="button" onClick={() => { setOpen(false); onPick(e); }}>
      <Line className={!e.on ? "over" : e.rank === 0 ? "bad" : undefined}>{SHAPE[e.kind]}</Line>
      <span><b>{e.title}</b>{e.on ? e.text : endedText(e, stats?.byLot[e.lotId])}</span><time>{when(e.at)}</time>
    </button></li>
  );
  return (
    <div className="ow-bell" ref={box}>
      <button ref={bell} type="button" className="ow-btn" aria-expanded={open} aria-label={count ? `Notifications, ${count} new` : "Notifications"} onClick={() => { if (!open) setFresh(new Set()); setOpen(!open); }}>
        <Line><path d="M6 9a6 6 0 0112 0c0 6 2.5 7 2.5 8h-17C3.5 16 6 15 6 9zM10 20.5h4" /></Line>
        {count > 0 && <i>{count > 99 ? "99+" : count}</i>}
      </button>
      {open && (
        <section className="ow-panel ow-news" aria-label="Notifications">
          <div className="ow-bar"><h2>Notifications</h2></div>
          <div className="ow-newslist">
            {!log.length && !extras.length && <div className="ow-empty"><b>All Caught Up</b>Camera problems, full lots, messages and bookings will show here.</div>}
            {(extras.length > 0 || now.length > 0) && <ul className="ow-alerts">
              {extras.map((x) => <li key={x.key} className="new"><button type="button" onClick={() => { setOpen(false); x.open(); }}><Line className="mail">{SHAPE.mail}</Line><span><b>{x.title}</b>{x.text}</span></button></li>)}
              {now.map(row)}
            </ul>}
            {past.length > 0 && <><h3>Earlier</h3><ul className="ow-alerts">{past.map(row)}</ul></>}
          </div>
          {!inExample && pop !== "none" && <div className="ow-pops">{pop === "blocked" ? "Pop-ups are blocked. Allow notifications for this site in your browser settings." : <><span>{pop === "on" ? "Pop-ups are on while Park Aura is open in a tab." : "Get a pop-up on this computer, even behind other windows."}</span><button type="button" className="ow-btn" onClick={flip}>{pop === "on" ? "Turn Off" : "Turn On"}</button></>}</div>}
        </section>
      )}
    </div>
  );
}
