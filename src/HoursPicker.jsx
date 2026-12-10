import React, { useEffect } from "react";

// Pick open hours with AM / PM. Saves text like "5 PM – 11 PM" or "Open 24 Hours".
const STEPS = [];
for (let h = 0; h < 12; h++) { STEPS.push([h === 0 ? 12 : h, 0]); STEPS.push([h === 0 ? 12 : h, 30]); }

function parse(value) {
  const v = String(value || "");
  if (/24/.test(v)) return { all: true, from: { i: 16, ap: "AM" }, to: { i: 12, ap: "PM" } };
  const m = v.match(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)\s*[–\-to]+\s*(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/i);
  const idx = (h, mm) => Math.max(0, STEPS.findIndex(([a, b]) => a === Number(h) && b === (Number(mm) >= 30 ? 30 : 0)));
  if (!m) return { all: false, from: { i: idx(8, 0), ap: "AM" }, to: { i: idx(6, 0), ap: "PM" } };
  return { all: false, from: { i: idx(m[1], m[2]), ap: m[3].toUpperCase() }, to: { i: idx(m[4], m[5]), ap: m[6].toUpperCase() } };
}
const label = ({ i, ap }) => { const [h, mm] = STEPS[i]; return `${h}${mm ? ":30" : ""} ${ap}`; };
const toText = (s) => (s.all ? "Open 24 Hours" : `${label(s.from)} – ${label(s.to)}`);

export default function HoursPicker({ value, onChange }) {
  const s = parse(value);
  useEffect(() => { if (!value) onChange(toText(s)); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (next) => onChange(toText(next));
  const btn = { width: 36, height: 36, borderRadius: 8, border: "none", background: "#0D2C64", color: "#FFFFFF", fontSize: 18, fontWeight: 800, cursor: "pointer", padding: 0, flexShrink: 0 };

  const row = (title, key) => {
    const t = s[key];
    const step = (d) => set({ ...s, [key]: { ...t, i: (t.i + d + STEPS.length) % STEPS.length } });
    return (
      <div style={{ marginTop: 8 }}>
        <div style={{ fontSize: 12, fontWeight: 700, color: "#000000", marginBottom: 4 }}>{title}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button type="button" aria-label={`${title} earlier`} style={btn} onClick={() => step(-1)}>−</button>
          <div style={{ flex: 1, minWidth: 0, height: 36, borderRadius: 8, background: "#EEF2F7", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 700, color: "#000000" }}>{STEPS[t.i][0]}:{STEPS[t.i][1] ? "30" : "00"}</div>
          <button type="button" aria-label={`${title} later`} style={btn} onClick={() => step(1)}>+</button>
          <div style={{ display: "flex", background: "#EEF2F7", borderRadius: 8, padding: 2, flexShrink: 0 }}>
            {["AM", "PM"].map((ap) => (
              <button key={ap} type="button" aria-pressed={t.ap === ap} onClick={() => set({ ...s, [key]: { ...t, ap } })} style={{ minWidth: 38, height: 32, borderRadius: 6, border: "none", cursor: "pointer", fontSize: 13, fontWeight: 700, padding: "0 6px", background: t.ap === ap ? "#0D2C64" : "transparent", color: t.ap === ap ? "#FFFFFF" : "#000000" }}>{ap}</button>
            ))}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div style={{ background: "#FFFFFF", borderRadius: 12, border: "1px solid #D5DCE8", padding: 10, margin: "6px 0 12px", boxSizing: "border-box" }}>
      <label style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 36, cursor: "pointer", color: "#000000", fontSize: 14, fontWeight: 700 }}>
        <input type="checkbox" checked={s.all} onChange={() => set({ ...s, all: !s.all })} style={{ width: 20, height: 20, accentColor: "#0D2C64", margin: 0 }} />
        Open 24 Hours
      </label>
      {!s.all && row("Opens At", "from")}
      {!s.all && row("Closes At", "to")}
      <div style={{ marginTop: 8, fontSize: 12, fontWeight: 600, color: "#000000", textAlign: "center" }}>Shows As: {toText(s)}</div>
    </div>
  );
}
