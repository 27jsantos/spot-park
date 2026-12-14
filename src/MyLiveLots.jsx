import React, { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import LotMap from "./LotMap";
import LotSetup from "./LotSetup";
import OwnerDashboard from "./OwnerDashboard";

function ago(iso) {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return "Just Now";
  const m = Math.round(s / 60);
  if (m < 60) return m + " Min Ago";
  return Math.round(m / 60) + " Hr Ago";
}

// Host's live lots with a small counter to update open spots.
export default function MyLiveLots() {
  const [lots, setLots] = useState([]);
  const [lotView, setLotView] = useState(null); // { lot, mode: "map" | "setup" }

  async function load() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data, error } = await supabase.from("parking_lots").select("*").eq("owner_id", user.id).order("id", { ascending: true });
    if (!error) setLots(data || []);
  }
  useEffect(() => { load(); }, []);

  async function setOpen(lot, n) {
    const open = Math.max(0, Math.min(lot.total_spots, n));
    setLots((prev) => prev.map((l) => (l.id === lot.id ? { ...l, open_spots: open, updated_at: new Date().toISOString() } : l)));
    const { error } = await supabase.from("parking_lots").update({ open_spots: open, updated_at: new Date().toISOString() }).eq("id", lot.id);
    if (error) { alert("Could not update the lot."); load(); }
  }

  async function remove(lot) {
    if (!window.confirm(`Remove ${lot.name}? It will no longer show on the Live Parking map.`)) return;
    await supabase.from("parking_lots").delete().eq("id", lot.id);
    load();
  }

  if (lots.length === 0) return null;
  if (lotView) {
    const box = { position: "fixed", inset: 0, zIndex: 3000, overflowY: "auto", background: "#0d2c64" };
    return (
      <div style={box}>
        {lotView.mode === "dash" ? <OwnerDashboard lots={lots} onBack={() => setLotView(null)} /> : lotView.mode === "setup"
          ? <LotSetup lot={lotView.lot} onClose={(saved) => { const l = lotView.lot; setLotView(saved ? { lot: l, mode: "map" } : null); if (saved) load(); }} />
          : <LotMap lot={lotView.lot} canEdit onBack={() => setLotView(null)} onEdit={() => setLotView({ lot: lotView.lot, mode: "setup" })} />}
      </div>
    );
  }
  const step = { width: 40, height: 40, borderRadius: 10, border: "none", background: "#0D2C64", color: "#FFFFFF", fontSize: 20, fontWeight: 800, cursor: "pointer", padding: 0, flexShrink: 0 };
  const small = { flex: 1, minHeight: 36, borderRadius: 8, border: "none", fontSize: 13, fontWeight: 800, cursor: "pointer" };
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ color: "#FFD60A", fontWeight: 800, fontSize: 13, letterSpacing: 1, marginBottom: 8 }}>MY LIVE SPOTS & LOTS</div>
      <button type="button" onClick={() => setLotView({ mode: "dash" })} style={{ width: "100%", minHeight: 50, borderRadius: 12, border: "none", background: "#F5B800", color: "#0d2c64", fontSize: 16, fontWeight: 900, cursor: "pointer", marginBottom: 10 }}>Owner Dashboard</button>
      {lots.map((lot) => {
        const color = lot.open_spots === 0 ? "#DC2626" : lot.open_spots / lot.total_spots < 0.15 ? "#B45309" : "#16A34A";
        return (
          <div key={lot.id} style={{ background: "#FFFFFF", borderRadius: 12, padding: 10, marginBottom: 8, color: "#000000" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{lot.name}</span>
              <span style={{ fontSize: 11, fontWeight: 700 }}>Updated {ago(lot.updated_at)}</span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
              <button type="button" aria-label="One less open spot" style={step} onClick={() => setOpen(lot, lot.open_spots - 1)}>−</button>
              <div style={{ flex: 1, height: 40, borderRadius: 10, background: "#EEF2F7", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 800 }}>
                <span style={{ color }}>{lot.open_spots}</span>&nbsp;<span style={{ fontWeight: 600 }}>Of {lot.total_spots} Open</span>
              </div>
              <button type="button" aria-label="One more open spot" style={step} onClick={() => setOpen(lot, lot.open_spots + 1)}>+</button>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button type="button" style={{ ...small, minHeight: 44, background: "#0D2C64", color: "#FFFFFF" }} onClick={() => setLotView({ lot, mode: "setup" })}>Set Up Lot Map</button>
              <button type="button" style={{ ...small, minHeight: 44, background: "#16A34A", color: "#FFFFFF" }} onClick={() => setLotView({ lot, mode: "map" })}>View Lot Map</button>
            </div>
            <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
              <button type="button" style={{ ...small, background: "#DC2626", color: "#FFFFFF" }} onClick={() => setOpen(lot, 0)}>Mark Full</button>
              <button type="button" style={{ ...small, background: "#EEF2F7", color: "#000000" }} onClick={() => setOpen(lot, lot.total_spots)}>All Open</button>
              <button type="button" style={{ minHeight: 36, padding: "0 10px", border: "none", background: "transparent", color: "#B91C1C", fontSize: 13, fontWeight: 800, textDecoration: "underline", cursor: "pointer" }} onClick={() => remove(lot)}>Remove</button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
