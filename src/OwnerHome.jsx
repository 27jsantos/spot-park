// First page a lot owner or team member sees after logging in on the website.
import React, { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";
import MyLiveLots from "./MyLiveLots";

const wide = { width: "100%", minHeight: 50, borderRadius: 12, border: "none", fontSize: 16, fontWeight: 800, cursor: "pointer" };

export default function OwnerHome({ user, name, onAddLot, onDriverSide, onLogOut }) {
  const [empty, setEmpty] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      const mine = await supabase.from("parking_lots").select("id").eq("owner_id", user.id).limit(1);
      const team = await supabase.from("lot_team").select("owner_id").ilike("email", user.email || "-").limit(1);
      if (alive) setEmpty(!mine.error && !team.error && !mine.data.length && !team.data.length);
    })();
    return () => { alive = false; };
  }, [user.id, user.email]);

  return (
    <div style={{ minHeight: "100vh", background: "#0d2c64", color: "#FFFFFF", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif", padding: "28px 20px 40px", boxSizing: "border-box" }}>
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        <div style={{ textAlign: "center", marginBottom: 24 }}>
          <div style={{ font: "italic 700 22px Georgia, serif" }}>Park Aura</div>
          <h1 style={{ margin: "12px 0 4px", fontSize: 32, lineHeight: 1.15, fontWeight: 800, letterSpacing: 0, color: "#FFFFFF" }}>My Lots</h1>
          <div style={{ color: "#E6ECF8", fontSize: 16 }}>{name ? `Hi, ${name}` : user.email}</div>
        </div>
        {empty && (
          <div style={{ background: "#1A4286", border: "1.5px solid #5577B5", borderRadius: 14, padding: 24, textAlign: "center", marginBottom: 16 }}>
            <div style={{ fontWeight: 800, fontSize: 18 }}>No Lots Yet</div>
            <div style={{ color: "#E6ECF8", fontSize: 15, lineHeight: 1.45, marginTop: 6 }}>Add your first lot to start counting open spots. On a team? Ask the lot owner to invite {user.email}.</div>
          </div>
        )}
        {!empty && <MyLiveLots />}
        <button type="button" onClick={onAddLot} style={{ ...wide, background: "#22C55E", color: "#06213F" }}>+ Add A New Lot</button>
        <div style={{ display: "flex", gap: 12, marginTop: 24 }}>
          <button type="button" onClick={onDriverSide} style={{ ...wide, flex: 1, background: "#3B4F73", color: "#FFFFFF" }}>Go To Driver Side</button>
          <button type="button" onClick={onLogOut} style={{ ...wide, flex: 1, background: "#FFFFFF", color: "#000000" }}>Log Out</button>
        </div>
      </div>
    </div>
  );
}
