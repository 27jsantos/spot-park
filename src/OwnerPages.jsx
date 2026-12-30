// The pages inside the owner website (see OwnerDesk.jsx).
import React, { useContext, useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import { hourText, stayText, updatedText } from "./ownerStats";
import { fetchLiveCams, camStatus, agoText, lastSeenText } from "./liveLot";
import { useDemoAccount } from "./demoAccount";
import { CameraPicture, LotDiagram, MOVING, OFF_SPOT } from "./LiveViews";
import { loadReport, hoursOf, lotDays, rowsToCsv, stayWords } from "./reports";
import { loadLastDay, needsAttention, usualCarsByNow, versusUsual } from "./insights";
import { CountBars, DayChart, DayBars, BusyTimes, busiestTime } from "./OwnerCharts";
import OwnerMap from "./OwnerMap";
import Rescan from "./Rescan";
import { BellSpot } from "./OwnerBell";

const dash = "—";
// Green = has room, yellow = over 70% full, red = over 90%.
const tone = (p) => (p > 90 ? "#FF4D5E" : p > 70 ? "#FFB020" : "#2BF08A");
const num = (v) => (v == null ? dash : v.toLocaleString());

export function Head({ title, error, children }) {
  const bell = useContext(BellSpot);
  return <><header className="ow-head"><h1>{title}</h1>{children}{bell}</header>{error && <div className="ow-err" role="alert">{error}</div>}</>;
}
// Numbers roll up to their new value. Anything that isn't a plain number (like "1h 25m") just shows.
function Rolling({ value }) {
  const box = useRef(null), last = useRef(0);
  const m = /^([\d,]+)(%?)$/.exec(value);
  const to = m ? Number(m[1].replace(/,/g, "")) : null;
  useEffect(() => {
    const el = box.current;
    if (to == null || window.matchMedia("(prefers-reduced-motion: reduce)").matches) { el.textContent = value; return; }
    const from = last.current, start = performance.now();
    let frame;
    const step = (t) => {
      const k = Math.max(0, Math.min(1, (t - start) / 700));
      const now = Math.round(from + (to - from) * (1 - (1 - k) ** 3));
      last.current = now;
      el.textContent = k < 1 ? now.toLocaleString() + m[2] : value;
      if (k < 1) frame = requestAnimationFrame(step);
    };
    step(start);
    // Browsers pause animations in hidden tabs, so make sure the real number always ends up showing.
    const end = setTimeout(() => { el.textContent = value; last.current = to; }, 900);
    return () => { cancelAnimationFrame(frame); clearTimeout(end); };
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  return <b ref={box} aria-label={value} />;
}
export function Stats({ items }) {
  return <div className="ow-stats" style={{ "--n": items.length }}>{items.map(([label, value, note]) => <div key={label}><span>{label}</span><Rolling value={String(value)} />{note && <small>{note}</small>}</div>)}</div>;
}
function Full({ pct }) {
  if (pct == null) return dash;
  return <span className="ow-fill"><i><i style={{ width: pct + "%", background: tone(pct) }} /></i><span>{pct}%</span></span>;
}
// A camera sent a scan lately, a camera went quiet, or the owner types the count in.
function Status({ s }) {
  const [color, text] = !s ? ["#94A3B8", dash] : s.live ? ["#2BF08A", "Camera Live"] : s.cam === "on" ? ["#A9BCDD", "Camera On, Not Counting"] : s.open == null ? ["#FF4D5E", "Camera Offline"] : ["#94A3B8", "Updated By Hand"];
  return <span><i className="ow-dot" style={{ background: color }} />{text}</span>;
}
export function LotPicker({ lots, value, onChange, all = true }) {
  return (
    <select className="ow-in" aria-label="Which lot" value={value} onChange={(e) => onChange(e.target.value)}>
      {all && <option value="all">All Lots</option>}
      {lots.map((l) => <option key={l.id} value={String(l.id)}>{l.name}</option>)}
    </select>
  );
}
export function NoLots({ user, onAddLot }) {
  return <div className="ow-panel ow-empty"><b>No Lots Yet</b>Add your first lot to start counting open spots. On a team? Ask the lot owner to invite {user.email}.<br /><button type="button" className="ow-btn main" onClick={onAddLot}>Add A New Lot</button></div>;
}
const shortDay = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const countedAt = (d) => (d.toDateString() === new Date().toDateString() ? lastSeenText(d) : shortDay(d)); // the time today, or the date
// A number from the camera's last count, with its date, shown while the camera is off.
const Old = ({ s, children }) => <span className="ow-old">{children}<small>{countedAt(s.last.at)}</small></span>;
export const Loading = () => <div className="ow-panel ow-empty">Loading…</div>;

// Every lot in one table. Click a column name to sort.
function LotTable({ lots, stats, picked, onPick, hide = [] }) {
  const [sort, setSort] = useState({ key: "name", up: true });
  const of = (l) => stats.byLot[String(l.id)] || {};
  const cols = [
    ["name", "Lot", (l) => l.name.toLowerCase(), (l) => <><button type="button" className="ow-link" onClick={(e) => { e.stopPropagation(); onPick(l); }}>{l.name}</button>{l.team && <span className="ow-note"> (Team)</span>}</>],
    ["open", "Open", (l) => of(l).open, (l) => (of(l).last ? <Old s={of(l)}>{num(of(l).last.open)}</Old> : num(of(l).open))],
    ["spots", "Spots", (l) => of(l).spots, (l) => num(of(l).spots ?? of(l).last?.spots)],
    ["full", "How Full", (l) => of(l).full, (l) => (of(l).last ? <Old s={of(l)}><Full pct={of(l).last.full} /></Old> : <Full pct={of(l).full} />)],
    ["cars", "Cars In Today", (l) => of(l).carsIn, (l) => num(of(l).carsIn)],
    ["stay", "Average Stay", (l) => of(l).stay, (l) => stayText(of(l).stay)],
    ["status", "Status", (l) => (of(l).live ? 0 : of(l).open == null ? 1 : 2), (l) => <Status s={of(l)} />],
    ["updated", "Last Update", (l) => of(l).updated?.getTime(), (l) => (Date.now() - of(l).updated?.getTime() > 86400000 ? lastSeenText(of(l).updated) : updatedText(of(l).updated).replace("Updated ", ""))],
  ].filter(([k]) => !hide.includes(k)); // hide columns where there is less room
  const value = (cols.find(([k]) => k === sort.key) || cols[0])[2];
  const rows = [...lots].sort((a, b) => {
    const x = value(a), y = value(b);
    if (x == null || y == null) return x == null ? (y == null ? 0 : 1) : -1; // empty values stay at the bottom
    return (x < y ? -1 : x > y ? 1 : 0) * (sort.up ? 1 : -1);
  });
  return (
    <div className="ow-scroll">
      <table>
        <thead><tr>{cols.map(([k, label]) => (
          <th key={k} aria-sort={sort.key === k ? (sort.up ? "ascending" : "descending") : undefined}>
            <button type="button" onClick={() => setSort({ key: k, up: sort.key === k ? !sort.up : true })}>{label}{sort.key === k ? (sort.up ? " ↑" : " ↓") : ""}</button>
          </th>
        ))}</tr></thead>
        <tbody>{rows.map((l) => (
          <tr key={l.id} className="pick" aria-selected={picked === l.id} onClick={() => onPick(l)}>{cols.map(([k, , , show]) => <td key={k}>{show(l)}</td>)}</tr>
        ))}</tbody>
      </table>
    </div>
  );
}

const plusMinus = (n) => (n > 0 ? "+" : "") + n + "%";
// "+12% vs usual" under a number, or nothing when there isn't enough history yet.
const againstUsual = (n) => (n == null ? null : n === 0 ? "Same As Usual" : `${plusMinus(n)} vs Usual`);

// The five numbers for the whole company.
export function companyStats(lots, stats, usual) {
  const all = lots.map((l) => ({ s: stats.byLot[String(l.id)] || {}, u: usual?.[String(l.id)] }));
  const cams = all.reduce((n, x) => n + (x.s.cams || 0), 0), off = all.reduce((n, x) => n + (x.s.camsOff || 0), 0);
  // Compare only the lots that have a usual day and a camera that is on.
  const known = all.filter((x) => x.u && x.s.cam !== "offline");
  const change = versusUsual(known.reduce((n, x) => n + (x.s.carsIn || 0), 0), known.length ? known.reduce((n, x) => n + usualCarsByNow(x.u), 0) : null);
  return [
    ["Open Now", stats.all.open == null ? dash : num(stats.all.open), stats.all.open == null ? null : `Of ${num(stats.all.spots)} Spots`],
    ["How Full", stats.all.full == null ? dash : stats.all.full + "%", `${lots.length} ${lots.length === 1 ? "Lot" : "Lots"}`],
    ["Cars In Today", num(stats.all.carsIn), againstUsual(change)],
    ["Average Stay", stayText(stats.all.stay)],
    ["Cameras On", cams ? num(cams - off) : dash, cams ? `Of ${num(cams)}` : "No Cameras Yet"],
  ];
}

// Lots that need a look. Click one to see it.
export function Attention({ items, onPick }) {
  return (
    <section className="ow-panel">
      <div className="ow-bar"><h2>Needs Attention</h2>{items.length > 0 && <span>{items.length}</span>}</div>
      {!items.length ? <div className="ow-empty"><b>All Good</b>Nothing needs your attention right now.</div> : (
        <ul className="ow-alerts">{items.map((a) => (
          <li key={a.lot.id + a.title}><button type="button" onClick={() => onPick(a.lot)}>
            <svg className={a.level} width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={a.level === "bad" ? "M12 3a9 9 0 100 18 9 9 0 000-18zM12 8v5M12 16.5v.01" : "M12 4L2.5 20h19zM12 10v4M12 17v.01"} /></svg>
            <span><b>{a.lot.name}: {a.title}</b>{a.text}</span>
          </button></li>
        ))}</ul>
      )}
    </section>
  );
}

// One ring per lot: the ring is how full, the number is open spots. Click one to put it on the screens above.
// With many lots, only the fullest are shown.
export function Gauges({ lots: every, stats, picked, onPick, most = 8 }) {
  const full = (l) => stats.byLot[String(l.id)]?.full ?? -1;
  const lots = every.length <= most ? every : [...every].sort((a, b) => full(b) - full(a)).slice(0, most);
  return (
    <section className="ow-panel ow-gauges" aria-label={lots.length < every.length ? "Open spots in the fullest lots" : "Open spots in every lot"}>
      {lots.map((l) => {
        const s = stats.byLot[String(l.id)] || {};
        const old = s.open == null ? s.last : null, n = old || s; // camera off: its last count, dimmer and with its date
        const text = n.open == null ? dash : num(n.open);
        return (
          <button key={l.id} type="button" aria-pressed={picked === l.id} onClick={() => onPick(l)} aria-label={`${l.name}: ${old ? `${text} open at the last count, ${countedAt(old.at)}, camera offline` : s.open == null ? "camera offline" : text + " open"}`}>
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="56" fill="none" stroke="#2C4A86" strokeWidth="3" pathLength="120" strokeDasharray=".5 2.5" />
              <circle cx="60" cy="60" r="47" fill="none" stroke="#2A437D" strokeWidth="8" />
              {n.full > 0 && <circle className="ow-ring" cx="60" cy="60" r="47" fill="none" stroke={old ? "#8FA3C8" : tone(n.full)} strokeWidth="8" pathLength="100" strokeDasharray={`${n.full} 100`} transform="rotate(-90 60 60)" style={{ "--glow": old ? "transparent" : tone(n.full) }} />}
              <text x="60" y="69" textAnchor="middle" fill="currentColor" fontSize={text.length > 4 ? 22 : 28} fontWeight="700">{text}</text>
            </svg>
            <span>{l.name}</span>
            {old && <small className="ow-note">Last Count, {countedAt(old.at)}</small>}
          </button>
        );
      })}
    </section>
  );
}

// The live camera and the lot from above, for the lot that is picked.
const seenCams = new Map(); // the last cameras loaded for each lot, so switching back is instant

// turn: a new number loads the newest scan right away.
export function LiveScreens({ lot, turn }) {
  const [cams, setCams] = useState(null);
  const [key, setKey] = useState("");
  const demo = useDemoAccount();
  useEffect(() => {
    let alive = true;
    setCams(seenCams.get(lot.id) || null);
    const pull = () => fetchLiveCams(lot.id).then((c) => { seenCams.set(lot.id, c); if (alive) setCams(c); });
    pull();
    const t = setInterval(pull, 15000);
    return () => { alive = false; clearInterval(t); };
  }, [lot.id, turn]);
  if (!cams) return <div className="ow-duo"><div className="ow-panel wide"><div className="ow-view ow-empty">Loading the camera…</div></div></div>;
  if (!cams.length) return <div className="ow-duo"><div className="ow-panel wide"><h2>Live Camera</h2><div className="ow-empty"><b>No Camera On {lot.name} Yet</b>The open spots here are the number you type in on the Lots page.</div></div></div>;
  const cam = cams.find((c) => c.key === key) || cams[0];
  const status = camStatus([cam]);
  const when = status === "offline" ? `Offline Since ${lastSeenText(cam.time)}` : status === "dark" ? `Last Scan ${agoText(cam.time)}` : `Live, ${agoText(cam.time)}`;
  const open = cam.preds.filter((p) => p.empty).length;
  return (
    <div className="ow-duo">
      <section className="ow-panel">
        <div className="ow-bar" style={{ color: "var(--accent)" }}>
          <span>{status === "live" ? "Live Camera" : "Last Photo"}</span>
          {cams.length > 1 && <div className="ow-seg" role="group" aria-label="Which camera">{cams.map((c) => <button key={c.key} type="button" aria-pressed={c.key === cam.key} onClick={() => setKey(c.key)}>{c.name}</button>)}</div>}
        </div>
        <div className="ow-view">
          <CameraPicture cam={cam} />
          {(status === "live" || (demo && cam.uri)) && <i key={cam.key} className="ow-scan" />}
          <span className="ow-tag"><i className="ow-dot" style={{ background: status === "live" ? "#2BF08A" : "#FF4D5E" }} />{when}</span>
          <span className="ow-keys"><span><i style={{ background: "#2BF08A" }} />Open</span><span><i style={{ background: "#FF4D5E" }} />Taken</span>{cam.moving?.length > 0 && <span><i style={{ background: MOVING }} />Moving</span>}{cam.offSpot?.length > 0 && <span><i style={{ background: OFF_SPOT }} />{cam.offSpot.length} Not In A Spot</span>}</span>
        </div>
      </section>
      <section className="ow-panel">
        <div className="ow-bar" style={{ color: "var(--accent)" }}><span>Lot From Above</span>{status === "live" ? <span className="ow-count">{open} of {cam.preds.length} Open</span> : <span className="ow-note">From The Last Photo</span>}</div>
        {cam.preds.length ? <div className="ow-view"><LotDiagram cam={cam} /></div> : <div className="ow-empty">No spots found yet.</div>}
      </section>
    </div>
  );
}

export function Overview({ user, lots, stats, usual, onAddLot, onWall, onExample, error, focus, setFocus, reload, onScreens }) {
  const [turn, setTurn] = useState(0); // goes up after a rescan
  // Start on the lot you picked, or else the first one with a working camera.
  const lot = lots && (lots.find((l) => l.id === focus) || lots.find((l) => stats.byLot[String(l.id)]?.live) || lots[0]);
  const cur = lot && stats.byLot[String(lot.id)];
  // Camera off and nothing from today: show the last day it counted, always with that day's date.
  const quiet = !!cur && cur.cam === "offline" && !cur.fullest;
  const [past, setPast] = useState(null); // { id, day, ... }
  useEffect(() => {
    if (!quiet) return;
    let alive = true;
    loadLastDay(lot.id).then((d) => { if (alive) setPast(d && { ...d, id: lot.id }); }).catch(() => {});
    return () => { alive = false; };
  }, [quiet, lot?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!lots) return <><Head title="Overview" error={error} />{!error && <Loading />}</>;
  if (!lots.length) return <><Head title="Overview" error={error} /><NoLots user={user} onAddLot={onAddLot} /></>;
  const old = quiet && past?.id === lot.id ? past : null, oldDay = old && shortDay(old.day);
  const normal = usual?.[String(lot.id)];
  const many = lots.length > 1;
  const attention = needsAttention(lots, stats, usual);
  const pick = (l) => setFocus(l.id);
  // From the lists lower down, also go back up to the camera.
  const show = (l) => { pick(l); document.getElementById("ow-live")?.scrollIntoView({ block: "start", behavior: "smooth" }); };
  const mapped = lots.some((l) => l.latitude != null && l.longitude != null);
  return (
    <>
      <Head title="Overview" error={error}>
        {!lots.some((l) => stats.byLot[String(l.id)]?.live) && <button type="button" className="ow-btn" onClick={onExample}>See Example Lots</button>}
        <button type="button" className="ow-btn" onClick={onScreens}>See All Screens</button>
        <button type="button" className="ow-btn" onClick={onWall}>Wall Screen</button>
        <button type="button" className="ow-btn main" onClick={onAddLot}>Add A New Lot</button>
      </Head>
      <Stats items={companyStats(lots, stats, usual).map((x) => (x[0] === "Average Stay" ? ["Needs Attention", num(attention.length), attention.length ? attention[0].lot.name + (attention.length > 1 ? " And More" : "") : "All Good"] : x))} />
      <div className="ow-sub" id="ow-live">
        <h2>{lot.name}</h2>
        {many && <LotPicker all={false} lots={lots} value={String(lot.id)} onChange={(id) => pick(lots.find((l) => String(l.id) === id))} />}
        <Rescan lot={lot} className="ow-btn" onDone={() => { setTurn((n) => n + 1); return reload(); }} />
      </div>
      <LiveScreens lot={lot} turn={turn} />
      <Stats items={[
        cur.last ? ["Open, Last Count", num(cur.last.open), `Of ${num(cur.last.spots)}, ${countedAt(cur.last.at)}`] : ["Open Now", cur.open == null ? dash : num(cur.open), cur.open == null ? null : `Of ${num(cur.spots)} Spots`],
        cur.last ? ["How Full, Last Count", cur.last.full + "%", countedAt(cur.last.at)] : ["How Full", cur.full == null ? dash : cur.full + "%"],
        ...(old ? [["Cars In, Last Day", num(old.cars), oldDay], ["Drove Past, Last Day", num(old.passing), oldDay], ["Average Stay, Last Day", stayText(old.stay), oldDay], ["Fullest, Last Day", old.fullest.pct + "%", `${oldDay} At ${hourText(old.fullest.hour)}`]] : [["Cars In Today", num(cur.carsIn), againstUsual(versusUsual(cur.carsIn, usualCarsByNow(normal)))],
        ["Drove Past Today", cur.cam ? num(cur.passing) : dash],
        ["Average Stay", stayText(cur.stay)],
        ["Fullest Today", cur.fullest ? cur.fullest.pct + "%" : dash, cur.fullest ? `At ${hourText(cur.fullest.hour)}` : null]]),
      ]} />
      <Gauges lots={lots} stats={stats} picked={lot.id} onPick={pick} />
      <div className="ow-duo">
        <section className="ow-panel">
          <div className="ow-bar"><h2>{old ? "How Full, Last Day With A Camera" : `How Full Today, ${lot.name}`}</h2><span className="ow-legend"><span><i />{oldDay || "Today"}</span>{normal && <span><i className="dash" />Usual Day</span>}</span></div>
          <DayChart today={old ? old.full : cur.fullHours} usual={normal?.full} name={oldDay || "Today"} />
        </section>
        <Attention items={attention} onPick={show} />
      </div>
      <div className="ow-duo">
        <section className={"ow-panel ow-lotbox" + (mapped ? "" : " wide")}>
          <div className="ow-bar"><h2>All Lots</h2>{stats.all.open != null && <span className="ow-count">{num(stats.all.open)} of {num(stats.all.spots)} Open</span>}</div>
          <LotTable hide={["cars", "stay", "status", "updated"]} lots={lots} stats={stats} picked={lot.id} onPick={show} />
        </section>
        {mapped && <OwnerMap lots={lots} stats={stats} tone={tone} picked={lot.id} onPick={show} />}
      </div>
    </>
  );
}

function LotDetail({ lot, stat, setOpen, removeLot, watch, setUp, onClose, reload }) {
  const [draft, setDraft] = useState(String(lot.open_spots ?? 0));
  const [busy, setBusy] = useState(false);
  useEffect(() => { setDraft(String(lot.open_spots ?? 0)); }, [lot.id, lot.open_spots]);
  const save = async (n) => { setBusy(true); try { await setOpen(lot, n); } finally { setBusy(false); } };
  return (
    <aside className="ow-panel ow-detail" aria-label={lot.name}>
      <div className="ow-bar"><h3>{lot.name}</h3><button type="button" className="ow-btn" style={{ width: "auto" }} onClick={onClose}>Close</button></div>
      <div className="ow-pad ow-stack">
        <div>
          <Status s={stat} />
          <p className="ow-note">{lot.address || "No address saved"}</p>
          {lot.price != null && <p className="ow-note">${lot.price} an hour{lot.hours ? `, ${lot.hours}` : ""}</p>}
        </div>
        {!lot.team && (
          <form className="ow-stack" style={{ gap: 8 }} onSubmit={(e) => { e.preventDefault(); save(Number(draft)); }}>
            <label className="ow-field">Open Spots (Of {lot.total_spots})
              <div><input className="ow-in" type="number" required min="0" max={lot.total_spots} value={draft} onChange={(e) => setDraft(e.target.value)} /><button type="submit" className="ow-btn" disabled={busy}>Save</button></div>
            </label>
            <div className="ow-two">
              <button type="button" className="ow-btn" disabled={busy} onClick={() => save(0)}>Mark Full</button>
              <button type="button" className="ow-btn" disabled={busy} onClick={() => save(lot.total_spots)}>All Open</button>
            </div>
          </form>
        )}
        <div className="ow-stack" style={{ gap: 8 }}>
          <button type="button" className="ow-btn" onClick={() => watch(lot)}>Watch Live</button>
          <Rescan lot={lot} className="ow-btn" onDone={reload} />
          {!lot.team && <button type="button" className="ow-btn" onClick={() => setUp(lot, "camera")}>Camera Counts For Me</button>}
          {!lot.team && <button type="button" className="ow-btn" onClick={() => setUp(lot)}>Set Up Lot Map</button>}
          {!lot.team && <button type="button" className="ow-btn bad" onClick={async () => { if (await removeLot(lot)) onClose(); }}>Remove Lot</button>}
        </div>
      </div>
    </aside>
  );
}

// A small camera picture for each lot with a camera, fullest first. Click one to open it on the Overview.
function CameraWall({ lots, stats, watch, most = 6 }) {
  const of = (l) => stats.byLot[String(l.id)] || {};
  const full = (l) => of(l).full ?? -1;
  const withCam = lots.filter((l) => of(l).cam).sort((a, b) => full(b) - full(a));
  const shown = withCam.slice(0, most), ids = shown.map((l) => l.id).sort().join();
  const [cams, setCams] = useState({}); // lot id -> its first camera
  useEffect(() => {
    if (!ids) return;
    let alive = true;
    const pull = () => ids.split(",").forEach((id) => fetchLiveCams(id).then((c) => { if (alive && c[0]) setCams((old) => ({ ...old, [id]: c[0] })); }));
    pull();
    const t = setInterval(pull, 30000);
    return () => { alive = false; clearInterval(t); };
  }, [ids]);
  if (!shown.length) return null;
  return (
    <section className="ow-panel">
      <div className="ow-bar"><h2>Cameras</h2><span className="ow-note">{withCam.length > most ? `The ${most} Fullest Lots` : "Click One To Open It"}</span></div>
      <div className="ow-cards">{shown.map((l) => {
        const s = of(l), cam = cams[String(l.id)], n = s.live ? s : s.last;
        return (
          <button key={l.id} type="button" onClick={() => watch(l)} aria-label={`Open ${l.name}`}>
            <div className="ow-view">{cam ? <CameraPicture cam={cam} plain /> : <span className="ow-empty">Loading…</span>}<span className="ow-tag"><i className="ow-dot" style={{ background: s.live ? "#2BF08A" : s.cam === "on" ? "#A9BCDD" : "#FF4D5E" }} />{s.live ? "Live" : s.cam === "on" ? "Not Counting" : "Offline"}</span></div>
            <div className="ow-cardtext"><b>{l.name}</b>{n && <span style={{ color: s.live ? tone(s.full) : undefined }}>{num(n.open)} of {num(n.spots)} Open{s.live ? "" : `, ${countedAt(s.last.at)}`}</span>}</div>
          </button>
        );
      })}</div>
    </section>
  );
}

export function Lots({ user, lots, stats, usual, onAddLot, error, setOpen, removeLot, watch, setUp, reload }) {
  const [find, setFind] = useState("");
  const [picked, setPicked] = useState(null);
  if (!lots) return <><Head title="Lots" error={error} />{!error && <Loading />}</>;
  if (!lots.length) return <><Head title="Lots" error={error} /><NoLots user={user} onAddLot={onAddLot} /></>;
  const q = find.trim().toLowerCase();
  const shown = lots.filter((l) => !q || `${l.name} ${l.address || ""}`.toLowerCase().includes(q));
  const lot = lots.find((l) => l.id === picked);
  const table = (
    <section className="ow-panel">
      <div className="ow-bar">
        <span>{shown.length} {shown.length === 1 ? "Lot" : "Lots"}</span>
        <input className="ow-in" type="search" placeholder="Search lots" aria-label="Search lots" value={find} onChange={(e) => setFind(e.target.value)} />
      </div>
      {shown.length ? <LotTable lots={shown} stats={stats} picked={picked} hide={lot ? ["cars", "stay", "updated"] : []} onPick={(l) => setPicked(l.id)} /> : <div className="ow-empty">No lots match "{find}".</div>}
    </section>
  );
  return (
    <>
      <Head title="Lots" error={error}><button type="button" className="ow-btn main" onClick={onAddLot}>Add A New Lot</button></Head>
      <Stats items={companyStats(lots, stats, usual)} />
      {lot ? <div className="ow-split">{table}<LotDetail lot={lot} stat={stats.byLot[String(lot.id)]} setOpen={setOpen} removeLot={removeLot} watch={watch} setUp={setUp} reload={reload} onClose={() => setPicked(null)} /></div> : table}
      <CameraWall lots={shown} stats={stats} watch={watch} />
    </>
  );
}

const CountKeys = () => <span className="ow-legend ow-countkeys"><span><i />Parked</span><span><i className="past" />Drove Past</span></span>;

// How many cars the cameras counted, by hour and by day. The two counts are never added together, because a car that drives in and parks can be in both.
export function Count({ user, lots, stats, onAddLot, error }) {
  const [sel, setSel] = useState("all");
  const [rep, setRep] = useState(null); // the last 7 days, or { failed: true }
  const which = !lots ? [] : sel === "all" ? lots : lots.filter((l) => String(l.id) === sel);
  const ids = which.map((l) => l.id).join(",");
  useEffect(() => {
    if (!ids) return;
    let alive = true;
    setRep(null);
    const pull = () => loadReport(which, "week", { orLast: true }).then((r) => { if (alive) setRep(r); }).catch(() => { if (alive) setRep((old) => old || { failed: true }); });
    pull();
    const t = setInterval(pull, 5 * 60000);
    return () => { alive = false; clearInterval(t); };
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!lots) return <><Head title="Car Count" error={error} />{!error && <Loading />}</>;
  if (!lots.length) return <><Head title="Car Count" error={error} /><NoLots user={user} onAddLot={onAddLot} /></>;

  const now = which.map((l) => stats.byLot[String(l.id)]).filter(Boolean);
  const sum = (k) => now.reduce((s, x) => s + x[k], 0), byHour = (k) => Array.from({ length: 24 }, (_, h) => now.reduce((s, x) => s + x[k][h], 0));
  // Cameras off and nothing counted today: use the last day they counted, with its date.
  const lastDay = rep?.past ? rep.days[rep.days.length - 1] : null;
  const hours = lastDay ? hoursOf(rep, lastDay.day) : { parked: byHour("hours"), passed: byHour("passHours") };
  const parked = lastDay ? lastDay.cars : sum("carsIn"), passed = lastDay ? lastDay.passing : sum("passing");
  const when = lastDay ? shortDay(lastDay.day) : "Today";
  const most = Math.max(...hours.parked);
  const name = which.length === 1 ? which[0].name : "All Lots";
  const ready = rep && !rep.failed && !rep.empty;
  return (
    <>
      <Head title="Car Count" error={error}>{lots.length > 1 && <LotPicker lots={lots} value={sel} onChange={setSel} />}</Head>
      {!rep ? <Loading /> : rep.failed ? <div className="ow-err" role="alert">Couldn't load the car count. Check your internet, then refresh the page.</div> : rep.empty ? <div className="ow-panel ow-empty"><b>No Cars Counted Yet</b>Cars are counted while a camera is running.</div> : (
        <>
          <div className="ow-sub"><h2>{name}, {when}</h2></div>
          {lastDay && <p className="ow-past">The camera is off, so this is the last day it counted cars.</p>}
          <Stats items={[
            ["Parked", num(parked), lastDay ? when : "So Far Today"],
            ["Drove Past", num(passed), lastDay ? when : "So Far Today"],
            ["Most Cars Parked", most > 0 ? hourText(hours.parked.indexOf(most)) : dash, most > 0 ? `${num(most)} That Hour` : null],
            ["Parked, 7 Days", num(rep.cars), rep.change == null ? null : `${plusMinus(rep.change)} vs 7 Days Before`],
            ["Drove Past, 7 Days", num(rep.passing), rep.range],
          ]} />
          <section className="ow-panel">
            <div className="ow-bar"><h2>Cars Each Hour, {when}</h2><CountKeys /></div>
            <CountBars label={`Cars each hour, ${when}`} items={hours.parked.map((p, h) => ({ key: h, name: hourText(h), tick: h % 6 === 0 ? hourText(h) : "", parked: p, passed: hours.passed[h] }))} />
          </section>
          <div className="ow-duo">
            <section className="ow-panel">
              <div className="ow-bar"><h2>Cars Each Day, {rep.range}</h2><CountKeys /></div>
              <CountBars label="Cars each day" items={rep.days.map((d) => ({ key: d.date, name: d.date, tick: d.day.toLocaleDateString("en-US", { weekday: "short" }), parked: d.cars, passed: d.passing }))} />
            </section>
            <section className="ow-panel">
              <div className="ow-bar"><h2>Each Lot, 7 Days</h2></div>
              <div className="ow-scroll ow-tall"><table>
                <thead><tr>{["Lot", "Parked", "Drove Past"].map((h) => <th key={h}><span>{h}</span></th>)}</tr></thead>
                <tbody>{[...rep.lots].sort((a, b) => (b.cur?.cars ?? -1) - (a.cur?.cars ?? -1)).map((x) => <tr key={x.lot.id}><td>{x.lot.name}</td><td>{num(x.cur?.cars)}</td><td>{num(x.cur?.passing)}</td></tr>)}</tbody>
              </table></div>
            </section>
          </div>
        </>
      )}
      {ready && <p className="ow-note">Parked is a car that stopped in a spot. Drove past is a car the camera saw moving, so a car that drives in and parks can be in both. Lots without a camera don't count cars.</p>}
    </>
  );
}

export function Reports({ user, lots, onAddLot, error }) {
  const [sel, setSel] = useState("all");
  const [period, setPeriod] = useState("week");
  const [rep, setRep] = useState(null); // the report, or { failed: true }
  const [loading, setLoading] = useState(true);
  const which = !lots ? [] : sel === "all" ? lots : lots.filter((l) => String(l.id) === sel);
  const ids = which.map((l) => l.id).join(",");
  useEffect(() => {
    if (!ids) return;
    let alive = true;
    setLoading(true);
    loadReport(which, period, { orLast: true }).catch(() => ({ failed: true })).then((r) => { if (alive) { setRep(r); setLoading(false); } });
    return () => { alive = false; };
  }, [ids, period]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!lots) return <><Head title="Reports" error={error} />{!error && <Loading />}</>;
  if (!lots.length) return <><Head title="Reports" error={error} /><NoLots user={user} onAddLot={onAddLot} /></>;

  const ready = rep && !rep.failed && !rep.empty && !loading;
  const name = which.length === 1 ? which[0].name : "All Lots";
  const fileName = `Park Aura ${name} ${period === "month" ? "Month" : "Week"} Report`;
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + rowsToCsv(rep.lots.map((x) => ({ name: x.lot.name, days: lotDays(rep, x) })))], { type: "text/csv;charset=utf-8" }));
    a.download = fileName + ".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  // The browser's print window can save a PDF. The page title becomes the file name.
  function savePdf() {
    const title = document.title;
    window.addEventListener("afterprint", () => { document.title = title; }, { once: true });
    document.title = fileName;
    window.print();
  }
  return (
    <>
      <Head title="Reports" error={error}>
        {lots.length > 1 && <LotPicker lots={lots} value={sel} onChange={setSel} />}
        <div className="ow-seg" role="group" aria-label="Report period">
          {[["week", "Last 7 Days"], ["month", "Last 30 Days"]].map(([k, t]) => <button key={k} type="button" aria-pressed={period === k} onClick={() => setPeriod(k)}>{t}</button>)}
        </div>
        <button type="button" className="ow-btn" disabled={!ready} onClick={savePdf}>Save As PDF</button>
        <button type="button" className="ow-btn" disabled={!ready} onClick={download}>Download For Excel</button>
      </Head>
      {!rep ? <Loading /> : rep.failed ? <div className="ow-err" role="alert">Couldn't load the report. Check your internet, then refresh the page.</div> : rep.empty ? <div className="ow-panel ow-empty"><b>{rep.range}</b>No camera data in these days yet. Reports fill in while the camera is running.</div> : (
        <div style={{ opacity: loading ? 0.5 : 1 }} aria-busy={loading}>
          <div className="ow-sub"><h2>{name}, {rep.range}</h2></div>
          {rep.past && <p className="ow-past">No camera data in the last {period === "month" ? "30" : "7"} days, so these are the last days it was running.</p>}
          <Stats items={[
            ["Cars Parked", num(rep.cars), rep.change == null ? null : `${plusMinus(rep.change)} vs ${rep.days.length} Days Before`],
            ["Fullest", rep.fullest ? rep.fullest.pct + "%" : dash, rep.fullest?.when],
            ["Average Stay", stayWords(rep.stay)],
            ["Cars Drove Past", num(rep.passing)],
            ["Camera Online", rep.online + "%", "Of The Time"],
          ]} />
          <section className="ow-panel">
            <h2>Cars Parked Each Day</h2>
            <DayBars days={rep.days} />
          </section>
          <section className="ow-panel">
            <div className="ow-bar"><h2>Busiest Times, Average Percent Full</h2>{busiestTime(rep.week) && <span className="ow-note">Fullest: {busiestTime(rep.week)}</span>}</div>
            <BusyTimes week={rep.week} />
          </section>
          {rep.lots.length > 1 && <section className="ow-panel">
            <h2>Lots Compared</h2>
            <div className="ow-scroll"><table>
              <thead><tr>{["Lot", "Cars Parked", "Vs Days Before", "Average Full", "Fullest", "Average Stay", "Camera Online"].map((h) => <th key={h}><span>{h}</span></th>)}</tr></thead>
              <tbody>{[...rep.lots].sort((a, b) => (b.cur?.cars ?? -1) - (a.cur?.cars ?? -1)).map((x) => (
                <tr key={x.lot.id}><td><button type="button" className="ow-link" onClick={() => setSel(String(x.lot.id))}>{x.lot.name}</button></td>
                  {x.cur ? <><td>{num(x.cur.cars)}</td><td>{x.change == null ? dash : plusMinus(x.change)}</td><td>{x.usualFull == null ? dash : <Full pct={Math.round(x.usualFull)} />}</td><td>{x.cur.fullest ? x.cur.fullest.pct + "%" : dash}</td><td>{stayWords(x.cur.stay)}</td><td>{x.cur.online}%</td></> : <td colSpan="6" className="ow-note">No Camera Data</td>}
                </tr>
              ))}</tbody>
            </table></div>
          </section>}
          <section className="ow-panel">
            <h2>Day By Day</h2>
            <div className="ow-scroll"><table>
              <thead><tr>{["Date", "Cars Parked", "Fullest", "Fullest Time", "Average Stay", "Cars Drove Past"].map((h) => <th key={h}><span>{h}</span></th>)}</tr></thead>
              <tbody>{[...rep.days].reverse().map((d) => <tr key={d.date}><td>{d.date}</td><td>{num(d.cars)}</td><td><Full pct={d.fullest} /></td><td>{d.fullestAt || dash}</td><td>{stayWords(d.stay)}</td><td>{num(d.passing)}</td></tr>)}</tbody>
            </table></div>
          </section>
        </div>
      )}
    </>
  );
}

const CAN = [ // what, owner, team
  ["Watch the live cameras and open spots", true, true],
  ["See reports, save PDFs and download for Excel", true, true],
  ["Put the Wall Screen on a TV", true, true],
  ["Change open spots by hand", true, false],
  ["Set up or remove a lot", true, false],
  ["Add or remove people", true, false],
  ["Billing", true, false],
];
const Yes = ({ on }) => <span className={on ? "ow-yes" : "ow-no"}>{on ? "Yes" : "No"}</span>;

export function Team({ user, lots, stats }) {
  const [team, setTeam] = useState(null);
  const mine = (lots || []).filter((l) => !l.team);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Viewer");
  const [msg, setMsg] = useState("");
  async function load() {
    const { data, error } = await supabase.from("lot_team").select("*").eq("owner_id", user.id).order("created_at", { ascending: true });
    if (error) setMsg("Couldn't load your team. Check your internet, then refresh the page.");
    setTeam(data || []);
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [user.id]);
  async function invite(e) {
    e.preventDefault();
    setMsg("");
    const mail = email.trim().toLowerCase();
    if (mail === (user.email || "").toLowerCase()) { setMsg("That's your own email."); return; }
    const { error } = await supabase.from("lot_team").insert({ owner_id: user.id, email: mail, role });
    if (error) { setMsg(error.code === "23505" ? "That person is already on your team." : "Couldn't add them. Try again."); return; }
    setEmail("");
    load();
  }
  async function remove(m) {
    if (!window.confirm(`Remove ${m.email} from your team? They won't see your lots anymore.`)) return;
    const { error } = await supabase.from("lot_team").delete().eq("id", m.id);
    if (error) setMsg("Couldn't remove them. Try again.");
    load();
  }
  return (
    <>
      <Head title="Team" error={msg} />
      {team && lots && <Stats items={[["People", num(team.length + 1), "With You"], ["Managers", num(team.filter((m) => m.role === "Manager").length)], ["Viewers", num(team.filter((m) => m.role !== "Manager").length)], ["Lots They Can See", num(mine.length)]]} />}
      <section className="ow-panel">
        <form className="ow-bar" onSubmit={invite}>
          <span>People Who Can See Your Lots</span>
          <input className="ow-in" type="email" required placeholder="Coworker's email" aria-label="Coworker's email" value={email} onChange={(e) => setEmail(e.target.value)} />
          <select className="ow-in" aria-label="Role" value={role} onChange={(e) => setRole(e.target.value)}><option>Viewer</option><option>Manager</option></select>
          <button type="submit" className="ow-btn main">Add Person</button>
        </form>
        <div className="ow-scroll"><table>
          <thead><tr>{["Email", "Role", "Added", ""].map((h) => <th key={h}><span>{h}</span></th>)}</tr></thead>
          <tbody>
            <tr><td>{user.email} (You)</td><td>Owner</td><td>{dash}</td><td /></tr>
            {(team || []).map((m) => <tr key={m.id}><td>{m.email}</td><td>{m.role}</td><td>{new Date(m.created_at).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}</td><td><button type="button" className="ow-btn bad" aria-label={"Remove " + m.email} onClick={() => remove(m)}>Remove</button></td></tr>)}
          </tbody>
        </table></div>
      </section>
      <p className="ow-note" style={{ marginBottom: 16 }}>We don't send an email yet, so tell them yourself. They create an account with this same email to see your lots and reports.</p>
      <div className="ow-duo">
        <section className="ow-panel">
          <div className="ow-bar"><h2>What Each Person Can Do</h2><span className="ow-note">Managers And Viewers Are The Same For Now</span></div>
          <div className="ow-scroll"><table>
            <thead><tr>{["", "You", "Your Team"].map((h) => <th key={h}><span>{h}</span></th>)}</tr></thead>
            <tbody>{CAN.map(([what, owner, others]) => <tr key={what}><td className="ow-wrap">{what}</td><td><Yes on={owner} /></td><td><Yes on={others} /></td></tr>)}</tbody>
          </table></div>
        </section>
        <section className="ow-panel">
          <div className="ow-bar"><h2>Lots They Can See</h2><span>{mine.length}</span></div>
          {mine.length ? <div className="ow-scroll ow-tall"><table>
            <thead><tr><th><span>Lot</span></th><th><span>Status</span></th></tr></thead>
            <tbody>{mine.map((l) => <tr key={l.id}><td>{l.name}</td><td><Status s={stats.byLot[String(l.id)]} /></td></tr>)}</tbody>
          </table></div> : <div className="ow-empty">You don't have your own lots yet.</div>}
        </section>
      </div>
    </>
  );
}

export function Billing({ user, lots, stats }) {
  const [info, setInfo] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    supabase.functions.invoke("lot-billing", { body: { action: "status" } })
      .then(({ data, error }) => { if (error || data?.error) setMsg("Couldn't load billing. Check your internet, then refresh the page."); else setInfo(data); })
      .catch(() => setMsg("Couldn't load billing. Check your internet, then refresh the page."));
  }, [user.id]);
  async function open(action) {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("lot-billing", { body: { action } });
    setBusy(false);
    if (error || data?.error || !data?.url) { setMsg(data?.error || "Couldn't open billing. Try again."); return; }
    window.location.href = data.url;
  }
  const mine = (lots || []).filter((l) => !l.team);
  const mineIds = mine.map((l) => l.id).join();
  const [cars, setCars] = useState(null); // lot id -> cars parked in the last 30 days
  useEffect(() => {
    if (!mineIds) return;
    let alive = true;
    loadReport(mine, "month").then((r) => { if (alive) setCars(r.empty ? {} : Object.fromEntries(r.lots.map((x) => [x.lot.id, x.cur?.cars]))); }).catch(() => {}); // without it, those columns show a dash
    return () => { alive = false; };
  }, [mineIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const allCars = cars ? Object.values(cars).reduce((s, c) => s + (c || 0), 0) : 0;
  const counted = mine.filter((l) => cars?.[l.id] > 0).length;
  const spotsOf = (l) => stats?.byLot[String(l.id)]?.spots ?? stats?.byLot[String(l.id)]?.last?.spots ?? l.total_spots;
  const spots = mine.reduce((s, l) => s + (spotsOf(l) || 0), 0);
  const each = (money, n) => (n > 0 ? "$" + (money / n).toFixed(2) : dash);
  const price = info?.price || 149;
  const plan = info?.plan;
  const late = plan?.status === "past_due";
  const active = plan?.status === "active" || late;
  const date = (d) => new Date(d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  return (
    <>
      <Head title="Billing" error={msg || (late ? "Your last payment failed. Please update your card." : "")}>
        {info && mine.length > 0 && (active
          ? <button type="button" className="ow-btn" disabled={busy} onClick={() => open("card")}>{busy ? "Opening…" : "Manage Card And Invoices"}</button>
          : <button type="button" className="ow-btn main" disabled={busy} onClick={() => open("checkout")}>{busy ? "Opening…" : "Start Plan"}</button>)}
      </Head>
      {!info && !msg && <Loading />}
      {info && (
        <>
          <Stats items={[
            ["Monthly Total", "$" + (price * mine.length).toLocaleString()],
            ["Plan", late ? "Payment Failed" : active ? "Active" : "Not Started"],
            ["Next Bill", active && plan.next_bill ? date(plan.next_bill) : dash],
            ["Card", plan?.card_last4 ? "Ends In " + plan.card_last4 : dash],
          ]} />
          <section className="ow-panel">
            <h2>Lots On Your Plan</h2>
            {mine.length ? <div className="ow-scroll"><table>
              <thead><tr>{["Lot", "Spots", "Cars, Last 30 Days", "Price A Month", "Cost Per Car"].map((h) => <th key={h}><span>{h}</span></th>)}</tr></thead>
              <tbody>
                {mine.map((l) => <tr key={l.id}><td>{l.name}</td><td>{num(spotsOf(l))}</td><td>{num(cars?.[l.id])}</td><td>${price}</td><td>{each(price, cars?.[l.id])}</td></tr>)}
                <tr className="ow-total"><td>Total</td><td>{num(spots)}</td><td>{allCars ? num(allCars) : dash}</td><td>${(price * mine.length).toLocaleString()}</td><td>{each(price * counted, allCars)}</td></tr>
              </tbody>
            </table></div> : <div className="ow-empty">You don't have any lots yet.</div>}
          </section>
          <div className="ow-duo">
            <section className="ow-panel">
              <h2>Included For Every Lot</h2>
              <ul className="ow-list">{["Live count of open spots from the camera", "The lot drawn from above, spot by spot", "Reports with PDF and Excel downloads", "Wall Screen for a TV in your office", "Your whole team, at no extra cost", "Your open spots on the Park Aura map for drivers"].map((t) => <li key={t}>{t}</li>)}</ul>
            </section>
            <section className="ow-panel">
              <h2>What It Works Out To</h2>
              <Stats items={[["A Day For Each Lot", each(price * 12, 365)], ["A Month For Each Spot", each(price * mine.length, spots)], ["For Each Car Parked", each(price * counted, allCars), counted && allCars ? "Last 30 Days" : null]]} />
            </section>
          </div>
          <p className="ow-note">Add or remove a lot and your price updates on the next bill.{info.testMode ? " Test mode: no real charges." : ""}</p>
        </>
      )}
    </>
  );
}
