import React, { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import { LotGrid, loadLayout, saveLayout, page, col, backBtn, titleSt, subSt, bigBtn, card, NAVY } from "./LotMap";
import { fixLayout, allSpots, cameraRows, rowName } from "./lotLayout";

// Lot Setup (done once per lot): 1) type in rows and spots, 2) fix mistakes, 3) link the pole cameras.

function Stepper({ label, value, onChange, min, max }) {
  const b = { width: 46, height: 46, borderRadius: 10, border: "none", background: NAVY, color: "#FFFFFF", fontSize: 24, fontWeight: 800, cursor: "pointer", flexShrink: 0 };
  return (
    <div style={{ display: "flex", alignItems: "center", background: "#FFFFFF", borderRadius: 14, padding: "0 14px", minHeight: 62, marginBottom: 8 }}>
      <span style={{ flex: 1, color: NAVY, fontSize: 17, fontWeight: 800 }}>{label}</span>
      <button type="button" aria-label={"Less " + label} style={b} onClick={() => onChange(Math.max(min, value - 1))}>−</button>
      <span style={{ width: 52, textAlign: "center", color: NAVY, fontSize: 22, fontWeight: 900 }}>{value}</span>
      <button type="button" aria-label={"More " + label} style={b} onClick={() => onChange(Math.min(max, value + 1))}>+</button>
    </div>
  );
}

export default function LotSetup({ lot, onClose }) {
  const [layout, setLayout] = useState(() => loadLayout(lot));
  const [step, setStep] = useState(1);
  const [selected, setSelected] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); }, [step]);

  const set = (patch) => setLayout((l) => fixLayout({ ...l, ...patch }));
  const count = allSpots(layout).length;
  const isRemoved = selected && layout.removed.includes(selected);
  const subs = { 1: "Step 1 Of 3  •  Type In Your Lot", 2: "Step 2 Of 3  •  Tap A Spot To Change It", 3: "Step 3 Of 3  •  Which Rows Each Camera Sees" };
  const note = { color: "#FBBF24", fontSize: 15, fontWeight: 700, textAlign: "center", margin: "10px 0" };

  async function finish() {
    setSaving(true);
    saveLayout(lot, layout);
    if (lot.id && !String(lot.id).startsWith("sample")) {
      try { await supabase.from("parking_lots").update({ total_spots: count, open_spots: Math.min(lot.open_spots || 0, count) }).eq("id", lot.id); } catch (e) {}
    }
    setSaving(false);
    onClose(layout);
  }

  return (
    <div style={page}>
      <div style={col}>
        <div style={{ marginBottom: 14 }}>
          <button type="button" style={backBtn} onClick={() => (step === 1 ? onClose(null) : setStep(step - 1))}>← Back</button>
        </div>
        <h1 style={titleSt}>Lot Setup</h1>
        <div style={subSt}>{subs[step]}</div>
        {step === 1 && (
          <>
            <Stepper label="Rows" value={layout.rows} min={1} max={24} onChange={(v) => set({ rows: v, lanes: Math.min(layout.lanes, v) })} />
            <Stepper label="Spots Per Row" value={layout.perRow} min={2} max={30} onChange={(v) => set({ perRow: v })} />
            <Stepper label="Driving Lanes" value={layout.lanes} min={1} max={layout.rows} onChange={(v) => set({ lanes: v })} />
            <button type="button" onClick={() => alert("Coming Soon: once a pole camera is connected, it will take one photo and draw the lot for you.")}
              style={{ width: "100%", minHeight: 48, borderRadius: 12, border: "2px solid #F5B800", background: "transparent", color: "#F5B800", fontSize: 15, fontWeight: 800, cursor: "pointer", marginBottom: 10 }}>
              Or Draw It From A Camera Photo
            </button>
            <LotGrid layout={layout} mode="empty" />
            <div style={note}>{count} Spots  •  Draws As You Type</div>
          </>
        )}
        {step === 2 && (
          <>
            <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
              <button type="button" style={{ ...bigBtn(selected && !isRemoved ? "#DC2626" : "#3B4F73"), marginBottom: 0 }}
                onClick={() => { if (!selected || isRemoved) { alert("Tap the spot you want to remove first."); return; } set({ removed: [...layout.removed, selected] }); }}>Remove</button>
              <button type="button" style={{ ...bigBtn(isRemoved ? "#16A34A" : "#3B4F73"), marginBottom: 0 }}
                onClick={() => { if (!isRemoved) { alert("Tap a spot with an ✕ to add it back."); return; } set({ removed: layout.removed.filter((x) => x !== selected) }); }}>+ Add Back</button>
            </div>
            <LotGrid layout={layout} mode="fix" selected={selected} onTapSpot={setSelected} />
            <div style={{ ...card, marginTop: 10 }}>
              <div style={{ color: NAVY, fontSize: 22, fontWeight: 900 }}>{selected ? "Spot " + selected + " Selected" : "No Spot Selected"}</div>
              <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>{selected ? (isRemoved ? "Removed — Not A Parking Spot" : "Parking Spot") : "Remove Fire Lanes, Poles Or Anything That Isn't A Spot"}</div>
            </div>
            <div style={note}>{count} Spots  •  {layout.removed.length} Removed</div>
          </>
        )}
        {step === 3 && (
          <>
            <Stepper label="Pole Cameras" value={layout.cameras} min={1} max={Math.min(8, layout.rows)} onChange={(v) => set({ cameras: v })} />
            {cameraRows(layout).map((c) => (
              <div key={c.name} style={{ display: "flex", alignItems: "center", background: "#FFFFFF", borderRadius: 12, minHeight: 48, padding: "0 14px", marginBottom: 6 }}>
                <span style={{ width: 18, height: 18, borderRadius: 9, background: c.color, marginRight: 10, display: "block" }} />
                <span style={{ flex: 1, color: NAVY, fontSize: 16, fontWeight: 800 }}>{c.name}</span>
                <span style={{ color: "#0E7A35", fontSize: 15, fontWeight: 800 }}>Rows {rowName(c.from)}{c.to > c.from ? "–" + rowName(c.to) : ""} ✓</span>
              </div>
            ))}
            <div style={{ height: 6 }} />
            <LotGrid layout={layout} mode="cams" />
          </>
        )}
        <div style={{ height: 12 }} />
        {step < 3
          ? <button type="button" style={bigBtn("#16A34A")} onClick={() => { setSelected(null); setStep(step + 1); }}>Next</button>
          : <button type="button" disabled={saving} style={bigBtn("#16A34A")} onClick={finish}>{saving ? "Saving..." : "Finish Setup"}</button>}
      </div>
    </div>
  );
}
