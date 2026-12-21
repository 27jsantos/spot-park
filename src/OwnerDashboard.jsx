// Owner Dashboard (website): today's numbers from the Lot Box camera.
// Tabs at the top switch lots. "All Lots" shows a table of every lot.
import React, { useState, useEffect } from "react";
import { loadOwnerStats, hourText, stayText, updatedText, fullColor } from "./ownerStats";

const NAVY = "#0d2c64";
const GREEN = "#16A34A";
const GOLD = "#F5B800";
const BLUE = "#3B6FE0";

const card = { background: "#FFFFFF", borderRadius: 14, padding: 14, color: "#000000", boxSizing: "border-box" };

function Stat({ label, value, color }) {
  return (
    <div style={{ ...card, flex: "1 1 120px", textAlign: "center", padding: "14px 6px" }}>
      <div style={{ fontSize: 26, fontWeight: 900, color: color || NAVY, whiteSpace: "nowrap" }}>{value}</div>
      <div style={{ fontSize: 12, fontWeight: 600, color: "#4B5563", marginTop: 2 }}>{label}</div>
    </div>
  );
}

function HourChart({ hours }) {
  const max = Math.max(1, ...hours);
  const best = hours.some((v) => v > 0) ? hours.indexOf(Math.max(...hours)) : -1;
  return (
    <div style={{ ...card, flex: "3 1 320px" }}>
      <div style={{ color: NAVY, fontSize: 15, fontWeight: 800, marginBottom: 10 }}>Cars In By Hour</div>
      <div style={{ display: "flex", alignItems: "flex-end", height: 220 }}>
        {hours.map((v, i) => (
          <div key={i} title={hourText(i) + ": " + v + " Cars"} style={{ flex: 1, height: "100%", display: "flex", alignItems: "flex-end", padding: "0 1px" }}>
            <div style={{ width: "100%", height: `${Math.max(1, (v / max) * 100)}%`, background: i === best ? GOLD : BLUE, borderRadius: 2 }} />
          </div>
        ))}
      </div>
      <div style={{ display: "flex", marginTop: 4 }}>
        {["12a", "6a", "12p", "6p"].map((l) => <div key={l} style={{ flex: 1, color: "#4B5563", fontSize: 11, fontWeight: 600 }}>{l}</div>)}
      </div>
      <div style={{ color: "#4B5563", fontSize: 12, fontWeight: 600, textAlign: "center", marginTop: 8 }}>
        {best >= 0 ? "Gold Bar = Busiest Hour" : "No Cars Counted Yet Today"}
      </div>
    </div>
  );
}

function LotsTable({ lots, data, sel, onPick, compact }) {
  const th = { textAlign: "left", color: "#4B5563", fontSize: 12, fontWeight: 700, padding: "6px 6px" };
  const td = { padding: "12px 6px", fontSize: 14, fontWeight: 800, color: NAVY, borderTop: "1px solid #E5E7EB" };
  return (
    <div style={{ ...card, flex: "2 1 260px" }}>
      <div style={{ color: NAVY, fontSize: 15, fontWeight: 800, marginBottom: 6 }}>All My Lots</div>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead><tr><th style={th}>Lot</th>{!compact && <th style={th}>Open</th>}<th style={th}>Full</th><th style={th}>Cars In</th>{!compact && <th style={th}>Stay</th>}</tr></thead>
        <tbody>
          {lots.map((l) => {
            const r = data.byLot[String(l.id)];
            const on = sel === String(l.id);
            return (
              <tr key={l.id} onClick={() => onPick(String(l.id))} style={{ cursor: "pointer", background: on ? "#FFF7D6" : "transparent" }}>
                <td style={{ ...td, color: "#000000" }}>{l.name}</td>
                {!compact && <td style={{ ...td, color: GREEN }}>{r.open == null ? "—" : r.open}</td>}
                <td style={{ ...td, color: fullColor(r.full) }}>{r.full == null ? "—" : r.full + "%"}</td>
                <td style={td}>{r.carsIn.toLocaleString()}</td>
                {!compact && <td style={{ ...td, fontWeight: 600, fontSize: 13 }}>{stayText(r.stay)}</td>}
              </tr>
            );
          })}
        </tbody>
      </table>
      <div style={{ color: BLUE, fontSize: 12, fontWeight: 700, textAlign: "center", marginTop: 10 }}>Click A Lot To Open It</div>
    </div>
  );
}

export default function OwnerDashboard({ lots, onBack }) {
  const many = lots.length > 1;
  const [sel, setSel] = useState(many ? "all" : String(lots[0].id));
  const [data, setData] = useState(null);
  const [, tick] = useState(0);

  useEffect(() => {
    let alive = true;
    const load = async () => { try { const d = await loadOwnerStats(lots); if (alive) setData(d); } catch (e) {} };
    load();
    const a = setInterval(load, 30000);
    const b = setInterval(() => tick((n) => n + 1), 5000);
    return () => { alive = false; clearInterval(a); clearInterval(b); };
  }, [lots]);

  const cur = !data ? null : sel === "all" ? data.all : data.byLot[sel];
  const pill = (on) => ({ minHeight: 44, padding: "0 18px", borderRadius: 22, border: "none", background: on ? GOLD : "#33528C", color: on ? NAVY : "#FFFFFF", fontSize: 14, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap" });

  return (
    <div style={{ minHeight: "100vh", background: NAVY, fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif", color: "#FFFFFF", boxSizing: "border-box", padding: "16px 20px 40px" }}>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>
        <button type="button" onClick={onBack} style={{ background: "#3B4F73", border: "none", borderRadius: 6, padding: "5px 14px", minHeight: 44, color: "#FFFFFF", cursor: "pointer", fontSize: 13 }}>← Back</button>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 14, margin: "14px 0 14px" }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 30, fontWeight: 700, fontStyle: "italic", fontFamily: "'Playfair Display', serif", textDecoration: "underline" }}>Owner Dashboard</h1>
            <div style={{ color: GOLD, fontSize: 15, fontWeight: 700, marginTop: 6 }}>
              {sel === "all" ? "All My Lots • Today" : "Today • " + (cur ? updatedText(cur.updated) : "Loading...")}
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

        {!cur ? (
          <div style={{ fontSize: 16, fontWeight: 800, textAlign: "center", marginTop: 30 }}>Loading...</div>
        ) : (
          <>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 14, marginBottom: 14 }}>
              <Stat label={sel === "all" ? "Total Cars In" : "Cars In Today"} value={cur.carsIn.toLocaleString()} color={GREEN} />
              <Stat label="Busiest Time" value={hourText(cur.busiest)} />
              <Stat label="Avg Stay" value={stayText(cur.stay)} />
              <Stat label="Open Spots Now" value={cur.open == null ? "—" : String(cur.open)} color={GREEN} />
              <Stat label="Full Right Now" value={cur.full == null ? "—" : cur.full + "%"} color={GOLD} />
              <Stat label="Passing Cars" value={(cur.passing || 0).toLocaleString()} color={BLUE} />
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 14 }}>
              <HourChart hours={cur.hours} />
              {many && <LotsTable lots={lots} data={data} sel={sel} onPick={setSel} compact={sel !== "all"} />}
            </div>
            {sel !== "all" && !cur.live && (
              <div style={{ color: "#C7D2FE", fontSize: 13, fontWeight: 700, textAlign: "center", marginTop: 12 }}>Camera Not Connected • Counts Show When The Lot Box Is Running</div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
