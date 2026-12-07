import React, { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import MessageThread from "./MessageThread";
import { getSeen, chatKey } from "./unread";

// Messages grouped by listing, then by customer. role = "host" or "driver".
export default function ChatInbox({ role }) {
  const [groups, setGroups] = useState(null);
  const [openKey, setOpenKey] = useState(null);

  async function load() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data: msgs } = await supabase
      .from("messages")
      .select("id, space_id, driver_id, driver_email, sender_id, recipient_id, body, created_at")
      .order("id", { ascending: false })
      .limit(500);
    const mine = (msgs || []).filter((m) => m.space_id != null && (role === "host" ? m.driver_id !== user.id : m.driver_id === user.id));
    const seen = getSeen(user.id);
    const chats = {};
    mine.forEach((m) => {
      const k = chatKey(m.space_id, m.driver_id);
      if (!chats[k]) chats[k] = { key: k, spaceId: m.space_id, driverId: m.driver_id, email: null, last: m, unread: 0, other: m.sender_id === user.id ? m.recipient_id : m.sender_id };
      if (!chats[k].email && m.driver_email) chats[k].email = m.driver_email;
      if (m.recipient_id === user.id && m.id > (seen[k] || 0)) chats[k].unread += 1;
    });
    const spaceIds = [...new Set(Object.values(chats).map((c) => c.spaceId))];
    const names = {};
    if (spaceIds.length) {
      const { data: sp } = await supabase.from("spaces").select("id, name").in("id", spaceIds);
      (sp || []).forEach((x) => { names[x.id] = x.name; });
    }
    const bySpace = {};
    Object.values(chats).forEach((c) => {
      if (!bySpace[c.spaceId]) bySpace[c.spaceId] = { spaceId: c.spaceId, name: names[c.spaceId] || "Listing", chats: [], latest: 0 };
      bySpace[c.spaceId].chats.push(c);
      bySpace[c.spaceId].latest = Math.max(bySpace[c.spaceId].latest, c.last.id);
    });
    const list = Object.values(bySpace).sort((a, b) => b.latest - a.latest);
    list.forEach((g) => g.chats.sort((a, b) => b.last.id - a.last.id));
    setGroups(list);
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div style={{ background: "#FFFFFF", borderRadius: 14, padding: 14, marginBottom: 16 }}>
      <div style={{ textAlign: "center", fontSize: 16, fontWeight: 800, color: "#000000", textDecoration: "underline", marginBottom: 10 }}>💬 Messages</div>
      {groups && groups.length === 0 && (
        <div style={{ textAlign: "center", color: "#000000", fontSize: 13 }}>
          {role === "host" ? "No messages yet. Drivers can message you from your listing." : "No messages yet. Click Message Host on any listing to start a chat."}
        </div>
      )}
      {(groups || []).map((g) => (
        <div key={g.spaceId} style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 15, fontWeight: 800, color: "#000000", textDecoration: "underline", textAlign: "center", marginBottom: 6 }}>{g.name}</div>
          {g.chats.map((c) => (
            <div key={c.key} style={{ marginBottom: 6 }}>
              <button
                onClick={() => { setOpenKey(openKey === c.key ? null : c.key); setTimeout(load, 1500); }}
                style={{ display: "block", width: "100%", textAlign: "left", background: c.unread ? "#FFFFFF" : "#DCE6FF", border: c.unread ? "2px solid #FFD60A" : "none", borderRadius: 10, padding: 10, minHeight: 44, cursor: "pointer", boxSizing: "border-box" }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "#000000", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{role === "host" ? (c.email || "Customer") : "Host"}</span>
                  {c.unread > 0 && <span style={{ color: "#B42318", fontWeight: 800, fontSize: 12 }}>{c.unread} New</span>}
                </div>
                <div style={{ fontSize: 12, color: "#000000", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.last.body}</div>
              </button>
              {openKey === c.key && (
                <MessageThread spaceId={c.spaceId} driverId={c.driverId} driverEmail={c.email} recipientId={c.other} startOpen />
              )}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
