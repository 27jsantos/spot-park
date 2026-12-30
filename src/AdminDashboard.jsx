import React, { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import { markNotifsSeen } from "./unread";

const priceLine = (s) => { const h = s.allow_hourly !== false; const l = s.allow_long_term !== false && !!s.daily_price; return h && l ? `$${s.price}/hr · $${s.daily_price}/day` : l ? `$${s.daily_price}/day` : `$${s.price}/hr`; };
const typeLabel = (s) => { const h = s.allow_hourly !== false; const l = s.allow_long_term !== false && !!s.daily_price; return h && l ? "Both" : l ? "Long-Term" : "Hourly"; };
const addedOn = (s) => (s.created_at ? new Date(s.created_at).toLocaleDateString([], { month: "short", day: "numeric" }) : "");

export default function AdminDashboard({ onBack, onOpenSpace }) {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      const { data: spaces } = await supabase.from("spaces").select("*");
      const { data: reservations } = await supabase.from("reservations").select("*");
      const { data: reports } = await supabase.from("reports").select("*").order("created_at", { ascending: false }).limit(20);

      const demos = await supabase.from("demo_requests").select("*").order("created_at", { ascending: false }).limit(50);

      if (!demos.error) { const { data: { user } } = await supabase.auth.getUser(); if (user) markNotifsSeen(user.id, (demos.data || []).map((d) => "demo" + d.id)); } // on this page = seen

      const grossBookings = (reservations || [])
        .filter((r) => r.status === "paid" || !r.status)
        .reduce((sum, r) => sum + (r.price || 0), 0);

      setStats({
        totalSpaces: (spaces || []).length,
        totalReservations: (reservations || []).length,
        pendingRequests: (reservations || []).filter((r) => r.status === "pending").length,
        grossBookings,
        demos: demos.error ? null : demos.data || [], // null = the list could not be loaded
        recentSpaces: [...(spaces || [])].sort((a, b) => (new Date(b.created_at || 0) - new Date(a.created_at || 0)) || (Number(b.id) - Number(a.id))).slice(0, 5),
        reports: (reports || []).map((r) => ({ ...r, spaceName: r.space_id ? ((spaces || []).find((sp) => String(sp.id) === String(r.space_id)) || {}).name : null })),
      });
      setLoading(false);
    }
    load();
  }, []);

  return (
    <div style={{ minHeight: "100vh", background: "#0d2c64", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif", display: "flex", justifyContent: "center", padding: 0 }}>
      <div style={{ width: "100%", maxWidth: 380, boxSizing: "border-box", background: "#0d2c64", borderRadius: 24, padding: 20, color: "#FFFFFF" }}>
        <button onClick={onBack} style={{ marginBottom: 16, background: "#3B4F73", border: "none", borderRadius: 6, padding: "5px 10px", minHeight: 44, color: "#FFFFFF", cursor: "pointer" }}>
          ← Back
        </button>
        <h1 style={{ margin: "14px 0 24px", textAlign: "center", fontSize: 28, color: "#FFFFFF", fontWeight: 800, fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", textDecoration: "underline" }}>Admin Dashboard</h1>

        {loading && <div style={{ color: "#FFFFFF" }}>Loading...</div>}

        {!loading && stats && (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 20 }}>
              <div style={{ background: "#FFFFFF", borderRadius: 12, padding: 14, textAlign: "center" }}>
                <div style={{ fontSize: 12, fontWeight: 800, textDecoration: "underline", color: "#000000" }}>Gross Bookings</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: "#1E2233" }}>${stats.grossBookings.toFixed(2)}</div>
              </div>
              <div style={{ background: "#FFFFFF", borderRadius: 12, padding: 14, textAlign: "center" }}>
                <div style={{ fontSize: 12, fontWeight: 800, textDecoration: "underline", color: "#000000" }}>Reservations</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: "#1E2233" }}>{stats.totalReservations}</div>
              </div>
              <div style={{ background: "#FFFFFF", borderRadius: 12, padding: 14, textAlign: "center" }}>
                <div style={{ fontSize: 12, fontWeight: 800, textDecoration: "underline", color: "#000000" }}>Active Spaces</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: "#1E2233" }}>{stats.totalSpaces}</div>
              </div>
              <div style={{ background: "#FFFFFF", borderRadius: 12, padding: 14, textAlign: "center" }}>
                <div style={{ fontSize: 12, fontWeight: 800, textDecoration: "underline", color: "#000000" }}>Pending Requests</div>
                <div style={{ fontSize: 20, fontWeight: 700, color: "#1E2233" }}>{stats.pendingRequests}</div>
              </div>
            </div>

            <h2 style={{ fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", fontWeight: 700, fontSize: 22, textAlign: "center", textDecoration: "underline", color: "#FFFFFF", margin: "0 0 12px" }}>Demo Requests</h2>
            {!stats.demos && <div role="alert" style={{ color: "#FFFFFF", fontSize: 13, textAlign: "center", marginBottom: 12 }}>Demo Requests Could Not Be Loaded</div>}
            {stats.demos && stats.demos.length === 0 && <div style={{ color: "#FFFFFF", fontSize: 13, textAlign: "center", marginBottom: 12 }}>No Demo Requests Yet</div>}
            {(stats.demos || []).map((d) => (
              <div key={d.id} style={{ background: "#FFFFFF", borderRadius: 12, padding: 14, marginBottom: 8, color: "#000000", textAlign: "center", overflowWrap: "anywhere" }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#1E2233" }}>{d.name}{d.company ? ` — ${d.company}` : ""}</div>
                <a href={"mailto:" + encodeURIComponent(d.email).replace("%40", "@")} style={{ display: "inline-flex", alignItems: "center", minHeight: 44, fontSize: 14, fontWeight: 700, color: "#1D4ED8" }}>{d.email}</a>
                {d.lots && <div style={{ fontSize: 14 }}>Lots Or Spaces: {d.lots}</div>}
                <div style={{ fontSize: 12, marginTop: 4 }}>{new Date(d.created_at).toLocaleString()}</div>
              </div>
            ))}
            <div style={{ height: 12 }} />

            <h2 style={{ fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", fontWeight: 700, fontSize: 22, textAlign: "center", textDecoration: "underline", color: "#FFFFFF", margin: "0 0 12px" }}>{`Reports (${stats.reports.length})`}</h2>
            {stats.reports.length === 0 && <div style={{ color: "#FFFFFF", fontSize: 13, textAlign: "center", marginBottom: 12 }}>No Reports Yet</div>}
            {stats.reports.map((r) => (
              <div key={r.id} style={{ background: "#FFFFFF", borderRadius: 12, padding: 14, marginBottom: 8, color: "#000000", textAlign: "center" }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#1E2233" }}>{r.message_id ? "Reported Message" : "Reported Listing"}{r.spaceName ? ` — ${r.spaceName}` : ""}</div>
                <div style={{ fontSize: 14, marginTop: 4 }}>{r.reason}</div>
                <div style={{ fontSize: 12, marginTop: 4 }}>{new Date(r.created_at).toLocaleString()}{r.reported_user_id ? `  ·  User ${String(r.reported_user_id).slice(0, 8)}` : ""}</div>
              </div>
            ))}

            <h2 style={{ fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", fontWeight: 700, fontSize: 22, textAlign: "center", textDecoration: "underline", color: "#FFFFFF", margin: "0 0 12px" }}>Recent Spaces</h2>
            {stats.recentSpaces.map((s) => (
              <div key={s.id} role="button" tabIndex={0} onClick={() => onOpenSpace && onOpenSpace(s)} onKeyDown={(e) => { if (e.key === "Enter") onOpenSpace && onOpenSpace(s); }} style={{ background: "#FFFFFF", borderRadius: 12, padding: 14, marginBottom: 8, color: "#1E2233", textAlign: "center", cursor: "pointer" }}>
                <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 8 }}>
                  <strong style={{ fontSize: 15, textDecoration: "underline" }}>{s.name}</strong>
                  <span style={{ background: s.paused ? "#5B6475" : "#EAF3DE", color: s.paused ? "#FFFFFF" : "#27500A", fontSize: 12, fontWeight: 800, padding: "2px 8px", borderRadius: 10 }}>{s.paused ? "Paused" : "Live"}</span>
                </div>
                <div style={{ fontSize: 14, color: "#000000", marginTop: 4 }}>{priceLine(s)}</div>
                <div style={{ fontSize: 12, color: "#000000", marginTop: 2 }}>{addedOn(s) ? `Added ${addedOn(s)} · ` : ""}{typeLabel(s)}</div>
                <div style={{ fontSize: 12, color: "#000000", marginTop: 4, fontWeight: 700 }}>Tap To Open →</div>
              </div>
            ))}
          </>
        )}
      </div>
    </div>
  );
}