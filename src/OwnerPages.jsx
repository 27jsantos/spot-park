// The pages inside the owner website (see OwnerDesk.jsx).
import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import { hourText, stayText, updatedText, fullColor } from "./ownerStats";
import { loadReport, loadDailyRows, rowsToCsv, stayWords } from "./reports";

const dash = "—";
const num = (v) => (v == null ? dash : v.toLocaleString());

function Head({ title, error, children }) {
  return <><header className="ow-head"><h1>{title}</h1>{children}</header>{error && <div className="ow-err" role="alert">{error}</div>}</>;
}
function Stats({ items }) {
  return <div className="ow-stats" style={{ "--n": items.length }}>{items.map(([label, value]) => <div key={label}><span>{label}</span><b>{value}</b></div>)}</div>;
}
function Full({ pct }) {
  if (pct == null) return dash;
  return <span className="ow-fill"><i><i style={{ width: pct + "%", background: fullColor(pct) }} /></i><span>{pct}%</span></span>;
}
// A camera sent a scan lately, a camera went quiet, or the owner types the count in.
function Status({ s }) {
  const [color, text] = !s ? ["#94A3B8", dash] : s.live ? ["#16A34A", "Camera Live"] : s.open == null ? ["#DC2626", "Camera Offline"] : ["#94A3B8", "Updated By Hand"];
  return <span><i className="ow-dot" style={{ background: color }} />{text}</span>;
}
function LotPicker({ lots, value, onChange }) {
  return (
    <select className="ow-in" aria-label="Which lot" value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="all">All Lots</option>
      {lots.map((l) => <option key={l.id} value={String(l.id)}>{l.name}</option>)}
    </select>
  );
}
function NoLots({ user, onAddLot }) {
  return <div className="ow-panel ow-empty"><b>No Lots Yet</b>Add your first lot to start counting open spots. On a team? Ask the lot owner to invite {user.email}.<br /><button type="button" className="ow-btn main" onClick={onAddLot}>Add A New Lot</button></div>;
}
const Loading = () => <div className="ow-panel ow-empty">Loading…</div>;

// Every lot in one table. Click a column name to sort.
function LotTable({ lots, stats, picked, onPick, brief }) {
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
  ].filter(([k]) => !brief || !["cars", "stay", "updated"].includes(k)); // brief = the lot panel is open beside it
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

// One lot: how full each hour. All lots: cars in each hour.
function HourChart({ data, one }) {
  const values = one ? data.fullHours : data.hours;
  const has = values.some((v) => (one ? v != null : v > 0));
  const top = one ? 100 : Math.max(2, Math.ceil(Math.max(...values) / 2) * 2);
  return (
    <section className="ow-panel">
      <div className="ow-bar">
        <span>{one ? "How Full By Hour, Today" : "Cars In By Hour, Today"}</span>
        {one && has && <span className="ow-key"><span><i style={{ background: "#16A34A" }} />Has Room</span><span><i style={{ background: "#D97706" }} />Over 70%</span><span><i style={{ background: "#DC2626" }} />Over 90%</span></span>}
      </div>
      {!has ? <div className="ow-empty">No camera data yet today.</div> : (
        <div className="ow-chart">
          <div className="ow-y">{[top, top / 2, 0].map((v) => <span key={v}>{one ? v + "%" : v}</span>)}</div>
          <div className="ow-plot" role="img" aria-label={values.map((v, i) => (v ? `${hourText(i)}: ${v}${one ? "% full" : " cars"}` : "")).filter(Boolean).join(", ")}>
            {values.map((v, i) => <div key={i} title={`${hourText(i)}: ${v == null ? "No Data" : one ? v + "% Full" : v + " Cars"}`} style={{ height: ((v || 0) / top) * 100 + "%", background: one ? fullColor(v) : "#3B6FE0" }} />)}
          </div>
          <div className="ow-x">{["12 AM", "6 AM", "12 PM", "6 PM"].map((t) => <span key={t}>{t}</span>)}</div>
        </div>
      )}
    </section>
  );
}

export function Overview({ user, lots, stats, onAddLot, error }) {
  const [sel, setSel] = useState("all");
  if (!lots) return <><Head title="Overview" error={error} />{!error && <Loading />}</>;
  if (!lots.length) return <><Head title="Overview" error={error} /><NoLots user={user} onAddLot={onAddLot} /></>;
  // One lot needs no "All Lots" view: open straight on it.
  const id = lots.length === 1 ? String(lots[0].id) : stats.byLot[sel] ? sel : "all";
  const one = id !== "all";
  const cur = one ? stats.byLot[id] : stats.all;
  return (
    <>
      <Head title="Overview" error={error}>
        {lots.length > 1 && <LotPicker lots={lots} value={id} onChange={setSel} />}
        <button type="button" className="ow-btn main" onClick={onAddLot}>Add A New Lot</button>
      </Head>
      <Stats items={[
        ["Open Now", cur.open == null ? dash : `${num(cur.open)} of ${num(cur.spots)}`],
        ["How Full", cur.full == null ? dash : cur.full + "%"],
        ["Cars In Today", num(cur.carsIn)],
        ["Average Stay", stayText(cur.stay)],
        one ? ["Fullest Today", cur.fullest ? `${cur.fullest.pct}% at ${hourText(cur.fullest.hour)}` : dash] : ["Busiest Hour", hourText(cur.busiest)],
      ]} />
      <HourChart data={cur} one={one} />
      <section className="ow-panel">
        <h2>{lots.length === 1 ? "Your Lot" : "All Lots"}</h2>
        <LotTable lots={lots} stats={stats} picked={one && lots.length > 1 ? Number(id) : null} onPick={(l) => setSel(String(l.id))} />
      </section>
    </>
  );
}

function LotDetail({ lot, stat, setOpen, removeLot, openFull, onClose }) {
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
          <button type="button" className="ow-btn" onClick={() => openFull(lot, "map")}>View Lot Map</button>
          {!lot.team && <button type="button" className="ow-btn" onClick={() => openFull(lot, "setup")}>Set Up Lot Map</button>}
          {!lot.team && <button type="button" className="ow-btn bad" onClick={async () => { if (await removeLot(lot)) onClose(); }}>Remove Lot</button>}
        </div>
      </div>
    </aside>
  );
}

export function Lots({ user, lots, stats, onAddLot, error, setOpen, removeLot, openFull }) {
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
      {shown.length ? <LotTable lots={shown} stats={stats} picked={picked} brief={!!lot} onPick={(l) => setPicked(l.id)} /> : <div className="ow-empty">No lots match "{find}".</div>}
    </section>
  );
  return (
    <>
      <Head title="Lots" error={error}><button type="button" className="ow-btn main" onClick={onAddLot}>Add A New Lot</button></Head>
      {lot ? <div className="ow-split">{table}<LotDetail lot={lot} stat={stats.byLot[String(lot.id)]} setOpen={setOpen} removeLot={removeLot} openFull={openFull} onClose={() => setPicked(null)} /></div> : table}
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
