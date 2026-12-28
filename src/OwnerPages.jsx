// The pages inside the owner website (see OwnerDesk.jsx).
import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { hourText, stayText, updatedText } from "./ownerStats";
import { fetchLiveCams, camStatus, agoText, lastSeenText } from "./liveLot";
import { CameraPicture, LotDiagram } from "./LiveViews";
import { loadReport, loadDailyRows, rowsToCsv, stayWords } from "./reports";

const dash = "—";
// Green = has room, yellow = over 70% full, red = over 90%.
const tone = (p) => (p > 90 ? "#FF4D5E" : p > 70 ? "#FFB020" : "#2BF08A");
const num = (v) => (v == null ? dash : v.toLocaleString());

function Head({ title, error, children }) {
  return <><header className="ow-head"><h1>{title}</h1>{children}</header>{error && <div className="ow-err" role="alert">{error}</div>}</>;
}
function Stats({ items }) {
  return <div className="ow-stats" style={{ "--n": items.length }}>{items.map(([label, value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}</div>;
}
function Full({ pct }) {
  if (pct == null) return dash;
  return <span className="ow-fill"><i><i style={{ width: pct + "%", background: tone(pct) }} /></i><span>{pct}%</span></span>;
}
// A camera sent a scan lately, a camera went quiet, or the owner types the count in.
function Status({ s }) {
  const [color, text] = !s ? ["#94A3B8", dash] : s.live ? ["#2BF08A", "Camera Live"] : s.open == null ? ["#FF4D5E", "Camera Offline"] : ["#94A3B8", "Updated By Hand"];
  return <span><i className="ow-dot" style={{ background: color }} />{text}</span>;
}
function LotPicker({ lots, value, onChange, all = true }) {
  return (
    <select className="ow-in" aria-label="Which lot" value={value} onChange={(e) => onChange(e.target.value)}>
      {all && <option value="all">All Lots</option>}
      {lots.map((l) => <option key={l.id} value={String(l.id)}>{l.name}</option>)}
    </select>
  );
}
function NoLots({ user, onAddLot }) {
  return <div className="ow-panel ow-empty"><b>No Lots Yet</b>Add your first lot to start counting open spots. On a team? Ask the lot owner to invite {user.email}.<br /><button type="button" className="ow-btn main" onClick={onAddLot}>Add A New Lot</button></div>;
}
const Loading = () => <div className="ow-panel ow-empty">Loading…</div>;

// Every lot in one table. Click a column name to sort.
function LotTable({ lots, stats, picked, onPick, hide = [] }) {
  const [sort, setSort] = useState({ key: "name", up: true });
  const of = (l) => stats.byLot[String(l.id)] || {};
  const cols = [
    ["name", "Lot", (l) => l.name.toLowerCase(), (l) => <><button type="button" className="ow-link" onClick={(e) => { e.stopPropagation(); onPick(l); }}>{l.name}</button>{l.team && <span className="ow-note"> (Team)</span>}</>],
    ["open", "Open", (l) => of(l).open, (l) => num(of(l).open)],
    ["spots", "Spots", (l) => of(l).spots, (l) => num(of(l).spots)],
    ["full", "How Full", (l) => of(l).full, (l) => <Full pct={of(l).full} />],
    ["cars", "Cars In Today", (l) => of(l).carsIn, (l) => num(of(l).carsIn)],
    ["stay", "Average Stay", (l) => of(l).stay, (l) => stayText(of(l).stay)],
    ["status", "Status", (l) => (of(l).live ? 0 : of(l).open == null ? 1 : 2), (l) => <Status s={of(l)} />],
    ["updated", "Last Update", (l) => of(l).updated?.getTime(), (l) => updatedText(of(l).updated).replace("Updated ", "")],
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

// How full one lot got each hour today. Hours with no camera data leave a gap.
function FullToday({ stat }) {
  const v = stat.fullHours || [];
  const at = (i) => `${((i + 0.5) / 24) * 960} ${170 - v[i] * 1.7}`;
  const runs = [];
  v.forEach((p, i) => { if (p == null) return; if (i > 0 && v[i - 1] != null) runs[runs.length - 1].push(i); else runs.push([i]); });
  return (
    <section className="ow-panel">
      <h2>How Full Today</h2>
      {!runs.length ? <div className="ow-empty">No camera data yet today.</div> : (
        <div className="ow-chart">
          <div className="ow-y"><span>100%</span><span>50%</span><span>0%</span></div>
          <svg viewBox="0 0 960 170" preserveAspectRatio="none" role="img" aria-label={v.map((p, i) => (p == null ? "" : `${hourText(i)}: ${p}% full`)).filter(Boolean).join(", ")}>
            <defs><linearGradient id="ow-fade" x2="0" y2="1"><stop stopColor="#5CE1FF" stopOpacity=".45" /><stop offset="1" stopColor="#5CE1FF" stopOpacity="0" /></linearGradient></defs>
            {[0, 42.5, 85, 127.5, 170].map((y) => <path key={y} d={`M0 ${y}H960`} stroke="#1E3B73" vectorEffect="non-scaling-stroke" />)}
            {runs.map((r) => {
              const line = r.length > 1 ? r.map(at).join("L") : `${(r[0] / 24) * 960} ${170 - v[r[0]] * 1.7}H${((r[0] + 1) / 24) * 960}`;
              const from = r.length > 1 ? r[0] + 0.5 : r[0];
              return <g key={r[0]}><path d={`M${line}V170H${from * 40}Z`} fill="url(#ow-fade)" /><path d={`M${line}`} fill="none" stroke="#5CE1FF" strokeWidth="2.5" vectorEffect="non-scaling-stroke" /></g>;
            })}
            {v.map((p, i) => <rect key={i} x={i * 40} width="40" height="170" fill="transparent"><title>{`${hourText(i)}: ${p == null ? "No Data" : p + "% Full"}`}</title></rect>)}
          </svg>
          <div className="ow-x">{["12 AM", "6 AM", "12 PM", "6 PM"].map((t) => <span key={t}>{t}</span>)}</div>
        </div>
      )}
    </section>
  );
}

// One ring per lot: the ring is how full, the number is open spots. Click one to put it on the screens above.
function Gauges({ lots, stats, picked, onPick }) {
  return (
    <section className="ow-panel ow-gauges" aria-label="Open spots in every lot">
      {lots.map((l) => {
        const s = stats.byLot[String(l.id)] || {};
        const text = s.open == null ? dash : num(s.open);
        return (
          <button key={l.id} type="button" aria-pressed={picked === l.id} onClick={() => onPick(l)} aria-label={`${l.name}: ${s.open == null ? "camera offline" : text + " open"}`}>
            <svg viewBox="0 0 120 120" aria-hidden="true">
              <circle cx="60" cy="60" r="50" fill="none" stroke="#1B2F5C" strokeWidth="9" />
              {s.full > 0 && <circle cx="60" cy="60" r="50" fill="none" stroke={tone(s.full)} strokeWidth="9" pathLength="100" strokeDasharray={`${s.full} 100`} transform="rotate(-90 60 60)" />}
              <text x="60" y="69" textAnchor="middle" fill="currentColor" fontSize={text.length > 4 ? 22 : 28} fontWeight="700">{text}</text>
            </svg>
            <span>{l.name}</span>
          </button>
        );
      })}
    </section>
  );
}

// The live camera and the lot from above, for the lot that is picked.
function LiveScreens({ lot }) {
  const [cams, setCams] = useState(null);
  const [key, setKey] = useState("");
  useEffect(() => {
    let alive = true;
    setCams(null);
    const pull = () => fetchLiveCams(lot.id).then((c) => { if (alive) setCams(c); });
    pull();
    const t = setInterval(pull, 15000);
    return () => { alive = false; clearInterval(t); };
  }, [lot.id]);
  if (!cams) return <div className="ow-duo"><div className="ow-panel wide"><div className="ow-view ow-empty">Loading the camera…</div></div></div>;
  if (!cams.length) return <div className="ow-duo"><div className="ow-panel wide"><h2>Live Camera</h2><div className="ow-empty"><b>No Camera On {lot.name} Yet</b>The open spots here are the number you type in on the Lots page.</div></div></div>;
  const cam = cams.find((c) => c.key === key) || cams[0];
  const status = camStatus([cam]);
  const when = status === "offline" ? `Offline Since ${lastSeenText(cam.time)}` : status === "dark" ? "Too Dark To See" : `Live, ${agoText(cam.time)}`;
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
          <span className="ow-tag"><i className="ow-dot" style={{ background: status === "live" ? "#2BF08A" : "#FF4D5E" }} />{when}</span>
          <span className="ow-keys"><span><i style={{ background: "#2BF08A" }} />Open</span><span><i style={{ background: "#FF4D5E" }} />Taken</span></span>
        </div>
      </section>
      <section className="ow-panel">
        <div className="ow-bar" style={{ color: "var(--accent)" }}><span>Lot From Above</span>{status === "live" ? <span className="ow-count">{open} of {cam.preds.length} Open</span> : <span className="ow-note">From The Last Photo</span>}</div>
        {cam.preds.length ? <div className="ow-view"><LotDiagram cam={cam} /></div> : <div className="ow-empty">No spots found yet.</div>}
      </section>
    </div>
  );
}

export function Overview({ user, lots, stats, onAddLot, error, focus, setFocus }) {
  if (!lots) return <><Head title="Overview" error={error} />{!error && <Loading />}</>;
  if (!lots.length) return <><Head title="Overview" error={error} /><NoLots user={user} onAddLot={onAddLot} /></>;
  // Start on the lot you picked, or else the first one with a working camera.
  const lot = lots.find((l) => l.id === focus) || lots.find((l) => stats.byLot[String(l.id)]?.live) || lots[0];
  const cur = stats.byLot[String(lot.id)];
  const pick = (l) => setFocus(l.id);
  return (
    <>
      <Head title={lot.name} error={error}>
        {lots.length > 1 && <LotPicker all={false} lots={lots} value={String(lot.id)} onChange={(id) => pick(lots.find((l) => String(l.id) === id))} />}
        <button type="button" className="ow-btn main" onClick={onAddLot}>Add A New Lot</button>
      </Head>
      <LiveScreens lot={lot} />
      <Stats items={[
        ["Open Now", cur.open == null ? dash : `${num(cur.open)} of ${num(cur.spots)}`],
        ["How Full", cur.full == null ? dash : cur.full + "%"],
        ["Cars In Today", num(cur.carsIn)],
        ["Average Stay", stayText(cur.stay)],
        ["Fullest Today", cur.fullest ? `${cur.fullest.pct}% at ${hourText(cur.fullest.hour)}` : dash],
      ]} />
      {lots.length > 1 && <Gauges lots={lots} stats={stats} picked={lot.id} onPick={pick} />}
      <div className={lots.length > 1 ? "ow-duo" : ""}>
        <FullToday stat={cur} />
        {lots.length > 1 && <section className="ow-panel">
          <div className="ow-bar" style={{ color: "var(--accent)" }}><span>All Lots</span>{stats.all.open != null && <span className="ow-count">{num(stats.all.open)} of {num(stats.all.spots)} Open</span>}</div>
          <LotTable hide={["cars", "stay", "status", "updated"]} lots={lots} stats={stats} picked={lot.id} onPick={pick} />
        </section>}
      </div>
    </>
  );
}

function LotDetail({ lot, stat, setOpen, removeLot, watch, setUp, onClose }) {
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
          {!lot.team && <button type="button" className="ow-btn" onClick={() => setUp(lot)}>Set Up Lot Map</button>}
          {!lot.team && <button type="button" className="ow-btn bad" onClick={async () => { if (await removeLot(lot)) onClose(); }}>Remove Lot</button>}
        </div>
      </div>
    </aside>
  );
}

export function Lots({ user, lots, stats, onAddLot, error, setOpen, removeLot, watch, setUp }) {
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
      {lot ? <div className="ow-split">{table}<LotDetail lot={lot} stat={stats.byLot[String(lot.id)]} setOpen={setOpen} removeLot={removeLot} watch={watch} setUp={setUp} onClose={() => setPicked(null)} /></div> : table}
    </>
  );
}

export function Reports({ user, lots, onAddLot, error }) {
  const [sel, setSel] = useState("all");
  const [period, setPeriod] = useState("week");
  const [rep, setRep] = useState(null); // { sum, days } or { failed: true }
  const which = !lots ? [] : sel === "all" ? lots : lots.filter((l) => String(l.id) === sel);
  const ids = which.map((l) => l.id).join(",");
  useEffect(() => {
    if (!ids) return;
    let alive = true;
    setRep(null);
    const list = ids.split(",").map((id) => ({ id }));
    Promise.all([loadReport(list, period), loadDailyRows(list, period)])
      .then(([sum, days]) => { if (alive) setRep({ sum, days }); })
      .catch(() => { if (alive) setRep({ failed: true }); });
    return () => { alive = false; };
  }, [ids, period]);
  if (!lots) return <><Head title="Reports" error={error} />{!error && <Loading />}</>;
  if (!lots.length) return <><Head title="Reports" error={error} /><NoLots user={user} onAddLot={onAddLot} /></>;

  const ready = rep?.sum && !rep.sum.empty;
  function download() {
    const name = sel === "all" ? "All Lots" : which[0].name;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + rowsToCsv(name, rep.days)], { type: "text/csv;charset=utf-8" }));
    a.download = `Park Aura ${name} ${period === "month" ? "Month" : "Week"} Report.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  return (
    <>
      <Head title="Reports" error={error}>
        {lots.length > 1 && <LotPicker lots={lots} value={sel} onChange={setSel} />}
        <div className="ow-seg" role="group" aria-label="Report period">
          {[["week", "Last 7 Days"], ["month", "Last 30 Days"]].map(([k, t]) => <button key={k} type="button" aria-pressed={period === k} onClick={() => setPeriod(k)}>{t}</button>)}
        </div>
        <button type="button" className="ow-btn" disabled={!ready} onClick={download}>Download For Excel</button>
      </Head>
      {!rep ? <Loading /> : rep.failed ? <div className="ow-err" role="alert">Couldn't load the report. Check your internet, then refresh the page.</div> : !ready ? <div className="ow-panel ow-empty"><b>{rep.sum.range}</b>No camera data in these days yet. Reports fill in while the camera is running.</div> : (
        <>
          <Stats items={[
            ["Cars Parked", num(rep.sum.cars) + (rep.sum.change == null ? "" : ` (${rep.sum.change >= 0 ? "+" : ""}${rep.sum.change}%)`)],
            ["Fullest", rep.sum.fullest ? rep.sum.fullest.pct + "%" : dash],
            ["Average Stay", stayWords(rep.sum.stay)],
            ["Cars Drove Past", num(rep.sum.passing)],
            ["Camera Online", rep.sum.online + "%"],
          ]} />
          <section className="ow-panel">
            <h2>Day By Day, {rep.sum.range}</h2>
            <div className="ow-scroll"><table>
              <thead><tr>{["Date", "Cars Parked", "Fullest", "Fullest Time", "Average Stay", "Cars Drove Past"].map((h) => <th key={h}><span>{h}</span></th>)}</tr></thead>
              <tbody>{[...rep.days].reverse().map((d) => <tr key={d.date}><td>{d.date}</td><td>{num(d.cars)}</td><td><Full pct={d.fullest} /></td><td>{d.fullestAt || dash}</td><td>{stayWords(d.stay)}</td><td>{num(d.passing)}</td></tr>)}</tbody>
            </table></div>
          </section>
          {rep.sum.change != null && <p className="ow-note">The percent next to Cars Parked compares with the {period === "month" ? "30" : "7"} days before.</p>}
        </>
      )}
    </>
  );
}

export function Team({ user }) {
  const [team, setTeam] = useState(null);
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
      <p className="ow-note">We don't send an email yet, so tell them yourself. They create an account with this same email to see your lots and reports. Managers and Viewers see the same things for now, and nobody on the team can change billing.</p>
    </>
  );
}

export function Billing({ user, lots }) {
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
              <thead><tr><th><span>Lot</span></th><th><span>Price A Month</span></th></tr></thead>
              <tbody>{mine.map((l) => <tr key={l.id}><td>{l.name}</td><td>${price}</td></tr>)}</tbody>
            </table></div> : <div className="ow-empty">You don't have any lots yet.</div>}
          </section>
          <p className="ow-note">Add or remove a lot and your price updates on the next bill.{info.testMode ? " Test mode: no real charges." : ""}</p>
        </>
      )}
    </>
  );
}
