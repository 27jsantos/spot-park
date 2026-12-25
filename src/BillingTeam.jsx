// Billing And Team (website): what a lot owner pays each month (per live lot) and who on their team can see their lots.
// Look 2: big monthly total, lots on the plan, then the team.
import React, { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";

const CARD = "#1A4286";
const LINE = "#5577B5";
const MUTED = "#E6ECF8";
const GOLD = "#F5B800";
const GOOD = "#6EE7A0";
const card = { background: CARD, border: "1.5px solid " + LINE, borderRadius: 16, padding: 14, color: "#FFFFFF", boxSizing: "border-box", marginBottom: 14 };
const label = { color: MUTED, fontWeight: 800, fontSize: 13, textDecoration: "underline", marginBottom: 6 };
const btn = { width: "100%", minHeight: 48, borderRadius: 12, border: "none", fontSize: 15, fontWeight: 800, cursor: "pointer", marginTop: 10 };
const row = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "9px 0", borderTop: "1px solid rgba(255,255,255,0.12)" };
const dateText = (iso) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

export default function BillingTeam({ lots, onBack }) {
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [me, setMe] = useState("");
  const [team, setTeam] = useState([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("Viewer");

  async function loadPlan() {
    const { data, error } = await supabase.functions.invoke("lot-billing", { body: { action: "status" } });
    if (error || data?.error) { setErr("Couldn't load billing. Check your internet and try again."); setInfo({ price: 149, lots: lots.length, plan: null }); return; }
    setErr(""); setInfo(data);
  }
  async function loadTeam() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    setMe(user.email || "");
    const { data } = await supabase.from("lot_team").select("*").eq("owner_id", user.id).order("created_at", { ascending: true });
    setTeam(data || []);
  }
  useEffect(() => { loadPlan(); loadTeam(); }, []);

  async function go(action) {
    setBusy(true);
    const { data, error } = await supabase.functions.invoke("lot-billing", { body: { action } });
    setBusy(false);
    if (error || data?.error || !data?.url) { alert(data?.error || "Couldn't open billing. Try again."); return; }
    window.location.href = data.url;
  }

  async function invite() {
    const e = email.trim().toLowerCase();
    if (!/^\S+@\S+\.\S+$/.test(e)) { alert("Type a real email, like name@company.com"); return; }
    if (e === me.toLowerCase()) { alert("That's your own email."); return; }
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("lot_team").insert({ owner_id: user.id, email: e, role });
    if (error) { alert(error.code === "23505" ? "That person is already on your team." : "Couldn't add them. Try again."); return; }
    setEmail(""); loadTeam();
  }
  async function removeMember(m) {
    if (!window.confirm(`Remove ${m.email} from your team? They won't see your lots anymore.`)) return;
    await supabase.from("lot_team").delete().eq("id", m.id);
    loadTeam();
  }

  const price = info?.price || 149;
  const count = info?.lots ?? lots.length;
  const plan = info?.plan;
  const active = plan && (plan.status === "active" || plan.status === "past_due");
  const sub = !info ? "Loading…"
    : active ? `Next Bill ${plan.next_bill ? dateText(plan.next_bill) : "—"}${plan.card_last4 ? " • " + cap(plan.card_brand) + " " + plan.card_last4 : ""}`
    : "Plan Not Started";

  return (
    <div style={{ maxWidth: 560, margin: "0 auto", padding: 20, color: "#FFFFFF", fontFamily: "inherit" }}>
      <button type="button" onClick={onBack} style={{ background: "#3B4F73", border: "none", borderRadius: 6, padding: "5px 14px", minHeight: 44, color: "#FFFFFF", cursor: "pointer", fontSize: 13 }}>← Back</button>
      <h1 style={{ margin: "14px 0 24px", fontSize: 30, fontWeight: 800, textAlign: "center", fontStyle: "italic", textDecoration: "underline", fontFamily: "Georgia, serif" }}>Billing And Team</h1>

      <div style={{ textAlign: "center", marginBottom: 16 }}>
        <div style={{ color: MUTED, fontSize: 14 }}>{active ? "This Month" : "Your Monthly Price"}</div>
        <div style={{ color: GOLD, fontSize: 52, fontWeight: 900, lineHeight: 1.1 }}>${(price * count).toLocaleString()}</div>
        <div style={{ color: plan?.status === "past_due" ? "#FCA5A5" : MUTED, fontSize: 14 }}>{plan?.status === "past_due" ? "Payment Failed — Update Your Card" : sub}</div>
        {info?.testMode && <div style={{ display: "inline-block", marginTop: 8, padding: "3px 10px", borderRadius: 10, background: "rgba(255,255,255,0.14)", fontSize: 12, fontWeight: 800 }}>Test Mode — No Real Charges</div>}
        {err && <div style={{ color: "#FCA5A5", fontSize: 13, marginTop: 6 }}>{err}</div>}
      </div>

      <div style={card}>
        <div style={label}>Lots On Your Plan</div>
        {lots.map((l) => (
          <div key={l.id} style={row}>
            <div><div style={{ fontWeight: 800, fontSize: 16 }}>{l.name}</div><div style={{ color: MUTED, fontSize: 12 }}>Live Lot</div></div>
            <b>${price}</b>
          </div>
        ))}
        <div style={{ ...row, color: MUTED, fontSize: 13 }}><span>{count} {count === 1 ? "Lot" : "Lots"} × ${price} A Month</span><b style={{ color: "#FFFFFF" }}>${(price * count).toLocaleString()}</b></div>
        {active
          ? <button type="button" disabled={busy} onClick={() => go("card")} style={{ ...btn, background: GOLD, color: "#0A2150" }}>{busy ? "Opening…" : "Manage Card And Invoices"}</button>
          : <button type="button" disabled={busy || !info} onClick={() => go("checkout")} style={{ ...btn, background: GOLD, color: "#0A2150" }}>{busy ? "Opening…" : "Start Plan"}</button>}
        <div style={{ color: MUTED, fontSize: 12, marginTop: 8, textAlign: "center" }}>Add or remove a live lot and your price updates on the next bill.</div>
      </div>

      <div style={card}>
        <div style={label}>Team</div>
        <div style={row}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
            <div style={{ width: 34, height: 34, borderRadius: 17, background: "#3B6FE0", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, flexShrink: 0 }}>{(me[0] || "?").toUpperCase()}</div>
            <div style={{ fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis" }}>{me} (You)</div>
          </div>
          <span style={{ fontSize: 12, fontWeight: 800, padding: "4px 10px", borderRadius: 10, background: "rgba(255,255,255,0.14)" }}>Owner</span>
        </div>
        {team.map((m) => (
          <div key={m.id} style={row}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
              <div style={{ width: 34, height: 34, borderRadius: 17, background: "#3B6FE0", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, flexShrink: 0 }}>{m.email[0].toUpperCase()}</div>
              <div style={{ fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis" }}>{m.email}</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              <span style={{ fontSize: 12, fontWeight: 800, padding: "4px 10px", borderRadius: 10, background: "rgba(255,255,255,0.14)" }}>{m.role}</span>
              <button type="button" aria-label={"Remove " + m.email} onClick={() => removeMember(m)} style={{ minWidth: 44, minHeight: 44, border: "none", background: "transparent", color: "#FCA5A5", fontSize: 13, fontWeight: 800, cursor: "pointer", textDecoration: "underline" }}>Remove</button>
            </div>
          </div>
        ))}
        <div style={{ borderTop: "1px solid rgba(255,255,255,0.12)", paddingTop: 10, marginTop: 2 }}>
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Coworker's Email" aria-label="Coworker's email"
            style={{ width: "100%", minHeight: 46, borderRadius: 10, border: "none", padding: "0 12px", fontSize: 15, boxSizing: "border-box", color: "#0A2150" }} />
          <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
            {["Manager", "Viewer"].map((r) => (
              <button key={r} type="button" onClick={() => setRole(r)} aria-pressed={role === r}
                style={{ flex: 1, minHeight: 44, borderRadius: 10, border: "1.5px solid " + (role === r ? GOLD : LINE), background: role === r ? GOLD : "transparent", color: role === r ? "#0A2150" : "#FFFFFF", fontWeight: 800, fontSize: 14, cursor: "pointer" }}>{r}</button>
            ))}
          </div>
          <button type="button" onClick={invite} style={{ ...btn, background: "#3B6FE0", color: "#FFFFFF" }}>+ Invite Someone</button>
          <div style={{ color: MUTED, fontSize: 12, marginTop: 8, textAlign: "center" }}>They see your lots and reports when they sign in to Park Aura with this email. They can't change billing.</div>
        </div>
      </div>
    </div>
  );
}
