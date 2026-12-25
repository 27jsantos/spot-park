// Owner Dashboard (website), "Navy Pro" look for lot owners and companies.
// Today = live numbers + Occupancy By Hour. This Week / This Month = report from the Lot Box snapshots.
// Tabs at the top switch lots. "All Lots" shows a table of every lot.
import React, { useState, useEffect } from "react";
import { loadOwnerStats, hourText, stayText, updatedText, fullColor } from "./ownerStats";
import { loadReport, stayWords, loadDailyRows, rowsToCsv } from "./reports";

const NAVY = "#0d2c64";
const CARD = "#1A4286";
const LINE = "#5577B5";
const MUTED = "#E6ECF8";
const GOLD = "#F5B800";
const GOOD = "#6EE7A0";
// Text colors for "how full" on the navy cards (the bright chart colors are too dark to read as text here).
const fullText = (p) => (p > 90 ? "#FCA5A5" : p > 70 ? "#FCD34D" : GOOD);
const card = { background: CARD, border: "1.5px solid " + LINE, borderRadius: 12, padding: 14, color: "#FFFFFF", boxSizing: "border-box" };

const ICONS = {
  car: <path d="M5 16v-4l2-5h10l2 5v4M5 16h14M5 16v2M19 16v2" />,
  peak: <path d="M3 18l6-7 4 4 8-9" />,
  room: <><rect x="4" y="5" width="16" height="14" rx="2" /><path d="M9 15V9h3.5a2 2 0 010 4H9" /></>,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></>,
  pass: <path d="M4 12h14M14 8l4 4-4 4" />,
  cam: <><rect x="3" y="7" width="13" height="10" rx="2" /><path d="M16 11l5-3v8l-5-3" /></>,
};
const Ico = ({ k }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={GOLD} strokeWidth="2" strokeLinecap="round" aria-hidden="true">{ICONS[k]}</svg>;

function Kpi({ label, value, note, noteColor, valueColor }) {
  return (
    <div style={{ ...card, padding: 14, textAlign: "center" }}>
      <div style={{ color: MUTED, fontSize: 12, fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 26, fontWeight: 800, marginTop: 4, whiteSpace: "nowrap", color: valueColor || "#FFFFFF" }}>{value}</div>
      {note ? <div style={{ color: noteColor || GOOD, fontSize: 12, fontWeight: 600, marginTop: 2 }}>{note}</div> : null}
    </div>
  );
}

// How full the lot got each hour: green = room, orange = over 70%, red = over 90%.
function FullChart({ fullHours }) {
  const has = fullHours.some((v) => v != null);
  return (
    <div style={{ ...card, flex: "3 1 340px" }}>
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 10 }}>Occupancy By Hour</div>
      <div style={{ display: "flex" }}>
        <div style={{ width: 38, height: 220, display: "flex", flexDirection: "column", justifyContent: "space-between", color: MUTED, fontSize: 11, fontWeight: 600 }}><span>100%</span><span>50%</span><span>0%</span></div>
        <div style={{ flex: 1 }}>
          <div style={{ position: "relative", height: 220 }}>
            {[0, 50, 100].map((p) => <div key={p} style={{ position: "absolute", left: 0, right: 0, bottom: p + "%", height: 1, background: LINE }} />)}
            <div style={{ position: "relative", display: "flex", alignItems: "flex-end", height: "100%" }}>
              {fullHours.map((v, i) => (
                <div key={i} title={hourText(i) + (v == null ? ": No Data" : ": " + v + "% Full")} style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end", padding: "0 1px" }}>
                  <div style={{ width: "100%", height: `${v == null ? 1 : Math.max(2, v)}%`, background: v == null ? "#3A5C9E" : fullColor(v), borderRadius: 2 }} />
                </div>
              ))}
            </div>
          </div>
          <div style={{ display: "flex", marginTop: 4 }}>
            {["12a", "6a", "12p", "6p"].map((l) => <div key={l} style={{ flex: 1, color: MUTED, fontSize: 11, fontWeight: 600 }}>{l}</div>)}
          </div>
        </div>
      </div>
      {!has && <div style={{ color: MUTED, fontSize: 12, fontWeight: 600, textAlign: "center", marginTop: 8 }}>No Camera Data Yet Today</div>}
    </div>
  );
}

function Insight({ k, title, sub, first }) {
  return (
    <div style={{ display: "flex", gap: 12, alignItems: "center", padding: "10px 0", borderTop: first ? "none" : "1px solid " + LINE }}>
      <Ico k={k} />
      <div><div style={{ fontSize: 15, fontWeight: 800 }}>{title}</div>{sub ? <div style={{ color: MUTED, fontSize: 13 }}>{sub}</div> : null}</div>
    </div>
  );
}

// This Week / This Month report.
function Report({ rep }) {
  if (!rep) return <div style={{ fontSize: 16, fontWeight: 800, textAlign: "center", marginTop: 30 }}>Loading...</div>;
  if (rep.error) return <div style={{ color: MUTED, fontSize: 14, fontWeight: 700, textAlign: "center", marginTop: 20 }}>Couldn't Load The Report. Check Your Internet And Try Again.</div>;
  if (rep.empty) return <div style={{ ...card, maxWidth: 560 }}><div style={{ fontSize: 14, fontWeight: 800, marginBottom: 8 }}>{rep.range}</div><div style={{ color: MUTED }}>No camera data in this period yet. The report fills in while the Lot Box is running.</div></div>;
  const change = rep.change == null ? "first period with data" : (rep.change >= 0 ? "up " : "down ") + Math.abs(rep.change) + "% vs the period before";
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginBottom: 12 }}>
        <Kpi label="Cars Parked" value={rep.cars.toLocaleString()} note={rep.change == null ? "" : (rep.change >= 0 ? "▲ " : "▼ ") + Math.abs(rep.change) + "%"} noteColor={rep.change != null && rep.change < 0 ? "#FCA5A5" : GOOD} />
        <Kpi label="Fullest" value={rep.fullest ? rep.fullest.pct + "%" : "—"} valueColor={rep.fullest ? fullText(rep.fullest.pct) : undefined} note={rep.fullest ? rep.fullest.when : ""} noteColor={MUTED} />
        <Kpi label="Average Stay" value={stayWords(rep.stay)} note="per car" noteColor={MUTED} />
        <Kpi label="Camera Online" value={rep.online + "%"} note="of the time" noteColor={MUTED} />
      </div>
      <div style={{ ...card, maxWidth: 620 }}>
        <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>{rep.range}</div>
        <Insight first k="car" title={rep.cars.toLocaleString() + " cars parked"} sub={change} />
        {rep.fullest && <Insight k="peak" title={"Fullest: " + rep.fullest.when} sub={rep.fullest.pct + "% full"} />}
        {rep.room && <Insight k="room" title={"Most room: " + rep.room} sub="quietest part of the day" />}
        <Insight k="clock" title="Average stay" sub={stayWords(rep.stay)} />
        <Insight k="pass" title="Cars drove past" sub={rep.passing.toLocaleString()} />
        <Insight k="cam" title="Camera online" sub={rep.online + "% of the time"} />
      </div>
    </>
  );
}

function LotsTable({ lots, data, onPick }) {
  const th = { textAlign: "left", color: MUTED, fontSize: 12, fontWeight: 700, padding: "8px 6px" };
  const td = { padding: "12px 6px", fontSize: 14, fontWeight: 800, borderTop: "1px solid " + LINE };
  return (
    <div style={{ ...card, flex: "2 1 300px" }}>
      <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>All My Lots</div>
      <table style={{ width: "100%", borderCollapse: "collapse", color: "#FFFFFF" }}>
        <thead><tr><th style={th}>Lot</th><th style={th}>Open</th><th style={th}>Full</th><th style={th}>Cars In</th><th style={th}>Stay</th></tr></thead>
        <tbody>
          {lots.map((l) => {
            const r = data.byLot[String(l.id)];
            return (
              <tr key={l.id} onClick={() => onPick(String(l.id))} style={{ cursor: "pointer" }}>
                <td style={td}>{l.name}</td>
                <td style={td}>{r.open == null ? "—" : r.open}</td>
                <td style={{ ...td, color: r.full == null ? "#FFFFFF" : fullText(r.full) }}>{r.full == null ? "—" : r.full + "%"}</td>
                <td style={td}>{r.carsIn.toLocaleString()}</td>
                <td style={{ ...td, fontWeight: 600, fontSize: 13 }}>{stayText(r.stay)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ color: MUTED, fontSize: 12, fontWeight: 700, textAlign: "center", marginTop: 10 }}>Click A Lot To Open It</div>
    </div>
  );
}

export default function OwnerDashboard({ lots, onBack }) {
  const many = lots.length > 1;
  const [sel, setSel] = useState(many ? "all" : String(lots[0].id));
  const [data, setData] = useState(null);
  const [period, setPeriod] = useState("today"); // "today" | "week" | "month"
  const [rep, setRep] = useState(null);
  const [, tick] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async () => { try { const d = await loadOwnerStats(lots); if (alive) setData(d); } catch (e) {} };
    load();
    const a = setInterval(load, 30000);
    const b = setInterval(() => tick((n) => n + 1), 5000);
    return () => { alive = false; clearInterval(a); clearInterval(b); };
  }, [lots]);

  useEffect(() => {
    if (period === "today") return;
    let alive = true;
    setRep(null);
    const which = sel === "all" ? lots : lots.filter((l) => String(l.id) === sel);
    loadReport(which, period).then((r) => { if (alive) setRep(r); }).catch(() => { if (alive) setRep({ error: true }); });
    return () => { alive = false; };
  }, [period, sel, lots]);

  async function downloadCsv() {
    try {
      const which = sel === "all" ? lots : lots.filter((l) => String(l.id) === sel);
      const rows = await loadDailyRows(which, period);
      const name = sel === "all" ? "All Lots" : (lots.find((l) => String(l.id) === sel) || {}).name || "Lot";
      const blob = new Blob(["\ufeff" + rowsToCsv(name, rows)], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `Park Aura ${name} ${period === "month" ? "Month" : "Week"} Report.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    } catch (e) {
      alert("Couldn't make the report. Check your internet and try again.");
    }
  }

  const cur = !data ? null : sel === "all" ? data.all : data.byLot[sel];
  const lotName = sel === "all" ? "All My Lots" : (lots.find((l) => String(l.id) === sel) || {}).name;
  const live = sel === "all" ? lots.some((l) => data && data.byLot[String(l.id)] && data.byLot[String(l.id)].live) : cur && cur.live;
  const pill = (on) => ({ minHeight: 44, padding: "0 18px", borderRadius: 22, border: "1.5px solid " + (on ? GOLD : LINE), boxShadow: "none", background: on ? GOLD : CARD, color: on ? NAVY : "#FFFFFF", fontSize: 14, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" });

  return (
    <div style={{ minHeight: "100vh", background: NAVY, fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,sans-serif", color: "#FFFFFF", boxSizing: "border-box", padding: "16px 20px 40px" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <button type="button" onClick={onBack} style={{ background: "#3B4F73", border: "none", borderRadius: 6, padding: "5px 14px", minHeight: 44, color: "#FFFFFF", cursor: "pointer", fontSize: 13 }}>← Back</button>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 14, margin: "16px 0 16px" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 30, fontWeight: 800 }}>Owner Dashboard</h1>
            <div style={{ color: MUTED, fontSize: 14, fontWeight: 600, marginTop: 4, display: "flex", alignItems: "center", gap: 6 }}>
              {lotName}
              {cur && <><span style={{ width: 8, height: 8, borderRadius: 4, background: live ? "#22C55E" : "#94A3B8", display: "inline-block", marginLeft: 4 }} />{live ? "Live" : "Camera Offline"}</>}
            </div>
          </div>
          {many && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {[{ id: "all", name: "All Lots" }, ...lots].map((l) => (
                <button key={l.id} type="button" aria-pressed={sel === String(l.id)} onClick={() => setSel(String(l.id))} style={pill(sel === String(l.id))}>{l.name}</button>
              ))}
            </div>
          )}
        </div>

        <div style={{ display: "flex", background: "#0A1F4A", borderRadius: 12, padding: 4, marginBottom: 16, maxWidth: 420 }}>
          {[["today", "Today"], ["week", "This Week"], ["month", "This Month"]].map(([k, t]) => (
            <button key={k} type="button" aria-pressed={period === k} onClick={() => setPeriod(k)}
              style={{ flex: 1, minHeight: 44, borderRadius: 9, border: "none", boxShadow: "none", cursor: "pointer", fontSize: 14, fontWeight: 800, background: period === k ? GOLD : "transparent", color: period === k ? NAVY : MUTED }}>{t}</button>
          ))}
        </div>

        {period !== "today" ? (
          <>
            <Report rep={rep} />
            {rep && !rep.error && !rep.empty && (
              <button type="button" onClick={downloadCsv} style={{ marginTop: 14, minHeight: 44, padding: "0 18px", borderRadius: 10, border: "1.5px solid " + GOLD, background: "transparent", boxShadow: "none", color: GOLD, fontSize: 14, fontWeight: 800, cursor: "pointer" }}>
                Download Report (Excel)
              </button>
            )}
          </>
        ) : !cur ? (
          <div style={{ fontSize: 16, fontWeight: 800, textAlign: "center", marginTop: 30 }}>Loading...</div>
        ) : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12, marginBottom: 14 }}>
              <Kpi label={sel === "all" ? "Total Cars In" : "Cars In Today"} value={cur.carsIn.toLocaleString()} note="today" noteColor={MUTED} />
              {sel === "all"
                ? <Kpi label="Busiest Time" value={hourText(cur.busiest)} note="most cars in" noteColor={MUTED} />
                : <Kpi label="Fullest" value={cur.fullest ? cur.fullest.pct + "%" : "—"} valueColor={cur.fullest ? fullText(cur.fullest.pct) : undefined} note={cur.fullest ? "at " + hourText(cur.fullest.hour) : "no data yet"} noteColor={MUTED} />}
              <Kpi label="Avg Stay" value={stayText(cur.stay)} note="per car" noteColor={MUTED} />
              <Kpi label="Open Now" value={cur.open == null ? "—" : cur.spots ? cur.open + " of " + cur.spots : String(cur.open)} note={cur.full == null ? "camera offline" : cur.full + "% full"} noteColor={cur.full == null ? MUTED : GOOD} />
              <Kpi label="Passing Cars" value={(cur.passing || 0).toLocaleString()} note="today" noteColor={MUTED} />
              <Kpi label="Camera" value={live ? "Online" : "Offline"} valueColor={live ? GOOD : "#FCA5A5"} note={cur.updated ? updatedText(cur.updated) : ""} noteColor={MUTED} />
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
              {sel !== "all" && <FullChart fullHours={cur.fullHours || Array(24).fill(null)} />}
              {many && <LotsTable lots={lots} data={data} onPick={setSel} />}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
