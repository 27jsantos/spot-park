import React, { useState, useEffect } from "react";
import { defaultLayout, fixLayout, blocks, spotId, rowName, allSpots, cameraForRow, demoTaken, tickTaken, closestOpen } from "./lotLayout";

// Live Lot View (option 7): the lot drawn from above. Cars show where spots are taken,
// green "P" boxes show open spots. Until pole cameras are connected this runs on demo data.

export const NAVY = "#0d2c64";
const GREEN = "#16A34A";
const GOLD = "#F5B800";

export function loadLayout(lot) {
  try {
    const raw = window.localStorage.getItem("lotLayout:" + lot.id);
    if (raw) return fixLayout(JSON.parse(raw));
  } catch (e) {}
  return defaultLayout(lot);
}
export function saveLayout(lot, layout) {
  try { window.localStorage.setItem("lotLayout:" + lot.id, JSON.stringify(layout)); } catch (e) {}
}

export const page = { minHeight: "100vh", background: NAVY, fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif", display: "flex", justifyContent: "center", boxSizing: "border-box" };
export const col = { width: "100%", maxWidth: 380, boxSizing: "border-box", padding: 14, color: "#FFFFFF" };
export const backBtn = { background: "#3B4F73", border: "none", borderRadius: 6, padding: "5px 14px", minHeight: 44, color: "#FFFFFF", cursor: "pointer", fontSize: 13 };
export const titleSt = { margin: "4px 0 2px", color: "#FFFFFF", fontSize: 28, fontWeight: 700, fontStyle: "italic", fontFamily: "'Playfair Display', serif", textDecoration: "underline", textAlign: "center" };
export const subSt = { color: GOLD, fontSize: 15, fontWeight: 700, textAlign: "center", marginBottom: 10 };
export const bigBtn = (bg) => ({ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", minHeight: 50, borderRadius: 12, border: "none", background: bg, color: "#FFFFFF", fontSize: 17, fontWeight: 800, cursor: "pointer", marginBottom: 10, textDecoration: "none" });
export const card = { background: "#FFFFFF", borderRadius: 14, padding: 12, textAlign: "center", marginBottom: 10, color: "#000000" };

// mode: "empty" (setup step 1), "fix" (setup step 2), "cams" (setup step 3), "live"
export function LotGrid({ layout, mode, taken, target, selected, onTapSpot }) {
  const removed = new Set(layout.removed);
  const cellW = Math.max(22, Math.floor(300 / layout.perRow));
  function cell(r, c) {
    const id = spotId(r, c);
    const gone = removed.has(id);
    const isTaken = taken && taken.has(id);
    let inner = null;
    const box = { flex: 1, borderRadius: 5, margin: "3px 0", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 13 };
    if (gone) {
      if (mode === "fix") inner = <div style={{ ...box, border: "2px dashed #FCA5A5", color: "#FCA5A5" }}>✕</div>;
    } else if (mode === "live") {
      if (id === target) inner = <div style={{ ...box, background: GOLD, color: NAVY }}>★</div>;
      else if (isTaken) inner = <div style={{ flex: 1, borderRadius: 6, background: "#CBD5E1", margin: "4px 2px", padding: "6px 3px 0" }}><div style={{ height: 7, borderRadius: 3, background: "#93C5FD" }} /></div>;
      else inner = <div style={{ ...box, background: "#22C55E", color: "#FFFFFF" }}>P</div>;
    } else inner = <div style={{ ...box, background: "#64748B" }} />;
    const sel = mode === "fix" && selected === id;
    const canTap = mode === "fix" || (mode === "live" && !gone && !isTaken);
    const st = { width: cellW, height: 42, boxSizing: "border-box", borderLeft: "2px solid #FFFFFF", padding: "0 3px", display: "flex", flexDirection: "column", outline: sel ? "3px solid #DC2626" : "none", outlineOffset: -3, cursor: canTap ? "pointer" : "default", flexShrink: 0 };
    return canTap
      ? <div key={id} role="button" tabIndex={0} aria-label={"Spot " + id} onClick={() => onTapSpot && onTapSpot(id)} onKeyDown={(e) => { if (e.key === "Enter" && onTapSpot) onTapSpot(id); }} style={st}>{inner}</div>
      : <div key={id} style={st}>{inner}</div>;
  }
  return (
    <div style={{ background: "#4B5563", borderRadius: 16, padding: "8px 8px 12px" }}>
      <div style={{ overflowX: "auto" }}>
        {blocks(layout).map((b, bi) => (
          <div key={bi} style={{ marginBottom: 18 }}>
            {b.map((r) => {
              const cam = mode === "cams" ? cameraForRow(layout, r) : null;
              return (
                <div key={r} style={{ display: "flex", alignItems: "center", marginBottom: 3, borderLeft: cam ? "5px solid " + cam.color : "none", width: "max-content" }}>
                  {Array.from({ length: layout.perRow }, (_, c) => cell(r, c))}
                  <div style={{ width: 2, height: 42, background: "#FFFFFF" }} />
                  <span style={{ color: cam ? "#FFFFFF" : GOLD, background: cam ? cam.color : "transparent", fontWeight: 900, fontSize: 13, marginLeft: 6, minWidth: 18, textAlign: "center", borderRadius: 4 }}>{rowName(r)}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div style={{ display: "table", margin: "2px auto 0", background: GOLD, color: NAVY, fontWeight: 900, fontSize: 13, borderRadius: 8, padding: "5px 18px" }}>Entrance</div>
    </div>
  );
}

export default function LotMap({ lot, onBack, canEdit, onEdit }) {
  const [layout] = useState(() => loadLayout(lot));
  const [taken, setTaken] = useState(() => demoTaken(layout));
  const [target, setTarget] = useState(null);

  useEffect(() => {
    const t = setInterval(() => setTaken((prev) => tickTaken(prev, layout, target)), 4000);
    return () => clearInterval(t);
  }, [layout, target]);
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const spots = allSpots(layout);
  const open = spots.filter((id) => !taken.has(id)).length;
  function takeMe() {
    const id = closestOpen(layout, taken);
    if (!id) { alert("No open spots right now. Try again in a minute."); return; }
    setTarget(id);
  }
  const dirUrl = lot.latitude && lot.longitude ? "https://www.google.com/maps/dir/?api=1&destination=" + lot.latitude + "," + lot.longitude : null;
  const leg = (c, t) => <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13 }}><span style={{ width: 16, height: 16, borderRadius: 4, background: c, display: "block" }} />{t}</span>;

  return (
    <div style={page}>
      <div style={col}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <button type="button" onClick={onBack} style={backBtn}>← Back</button>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, background: "#DDF5E5", color: "#0E6B2E", fontWeight: 800, fontSize: 12, borderRadius: 20, padding: "5px 10px" }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: GREEN, display: "block" }} />Live
          </span>
        </div>
        <h1 style={titleSt}>Live Lot View</h1>
        <div style={subSt}>{lot.name}</div>
        <div style={{ ...card, padding: "10px 0", marginBottom: 8 }}>
          <div style={{ color: GREEN, fontSize: 24, fontWeight: 900 }}>{open} Spots Open</div>
          <div style={{ fontSize: 13, fontWeight: 700 }}>Out Of {spots.length}</div>
        </div>
        <div style={{ color: "#FBBF24", fontSize: 12, fontWeight: 700, textAlign: "center", marginBottom: 10 }}>Demo Mode — Cars Move On Their Own Until Cameras Are Connected. Only You Can See This.</div>
        <LotGrid layout={layout} mode="live" taken={taken} target={target} onTapSpot={setTarget} />
        <div style={{ display: "flex", justifyContent: "center", gap: 18, margin: "12px 0 10px" }}>
          {leg("#22C55E", "Open")}{leg("#CBD5E1", "Taken")}{leg(GOLD, "Your Spot")}
        </div>
        {target && (
          <div style={card}>
            <div style={{ color: NAVY, fontSize: 22, fontWeight: 900 }}>Spot {target}</div>
            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>Row {target.split("-")[0]} • Tap Another Green Spot To Change It</div>
          </div>
        )}
        <button type="button" style={bigBtn(GREEN)} onClick={takeMe}>Take Me To A Spot</button>
        {dirUrl && <a href={dirUrl} target="_blank" rel="noreferrer" style={bigBtn("#3B6FE0")}>Get Directions To Lot</a>}
        {canEdit && <button type="button" style={bigBtn("#3B4F73")} onClick={onEdit}>Edit Lot Setup</button>}
      </div>
    </div>
  );
}
