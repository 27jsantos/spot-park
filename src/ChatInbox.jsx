import React, { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import MessageThread from "./MessageThread";
import { getSeen, chatKey } from "./unread";

function shortAgo(iso) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "now";
  if (m < 60) return m + "m";
  const h = Math.round(m / 60);
  if (h < 24) return h + "h";
  return Math.round(h / 24) + "d";
}

// Messages grouped by listing, then by customer. role = "host" or "driver".
export default function ChatInbox({ role }) {
  const [groups, setGroups] = useState(null);
  const [openKey, setOpenKey] = useState(null);
  const [openGroups, setOpenGroups] = useState({});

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

  const totalUnread = (groups || []).reduce((n, g) => n + g.chats.reduce((m, c) => m + c.unread, 0), 0);

  return (
    <div style={{ background: "#FFFFFF", borderRadius: 14, padding: 14, marginBottom: 16 }}>
      <div style={{ textAlign: "center", fontSize: 16, fontWeight: 800, color: "#000000", textDecoration: "underline", marginBottom: 10 }}>💬 Messages</div>
      {groups && groups.length === 0 && (
        <div style={{ textAlign: "center", color: "#000000", fontSize: 13 }}>
          {role === "host" ? "No messages yet. Drivers can message you from your listing." : "No messages yet. Click Message Host on any listing to start a chat."}
        </div>
      )}
      {totalUnread > 0 && (
        <button
          onClick={() => {
            const o = {};
            (groups || []).forEach((g) => { if (g.chats.some((c) => c.unread > 0)) o[g.spaceId] = true; });
            setOpenGroups(o);
          }}
          style={{ display: "block", width: "100%", background: "#FFD60A", border: "none", borderRadius: 19, minHeight: 38, fontSize: 15, fontWeight: 800, color: "#000000", cursor: "pointer", marginBottom: 10 }}
        >
          {totalUnread} Unread {totalUnread === 1 ? "Message" : "Messages"}
        </button>
      )}
      {(groups || []).map((g) => {
        const isOpen = !!openGroups[g.spaceId];
        const gUnread = g.chats.reduce((n, c) => n + c.unread, 0);
        return (
          <div key={g.spaceId} style={{ marginBottom: 8 }}>
            <button
              onClick={() => setOpenGroups({ ...openGroups, [g.spaceId]: !isOpen })}
              style={{ display: "flex", alignItems: "center", width: "100%", textAlign: "left", background: "#DCE6FF", border: "none", borderRadius: 9, minHeight: 40, padding: "0 12px", cursor: "pointer", boxSizing: "border-box", gap: 8 }}
            >
              <span style={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 800, color: "#000000", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{isOpen ? "▾ " : "▸ "}{g.name} ({g.chats.length})</span>
              {gUnread > 0 && <span style={{ background: "#B42318", color: "#FFFFFF", fontWeight: 800, fontSize: 11, borderRadius: 12, padding: "2px 8px" }}>{gUnread} New</span>}
            </button>
            {isOpen && g.chats.map((c) => (
              <div key={c.key} style={{ marginTop: 5, marginLeft: 16 }}>
                <button
                  onClick={() => { setOpenKey(openKey === c.key ? null : c.key); setTimeout(load, 1500); }}
                  style={{ display: "flex", width: "100%", textAlign: "left", background: "#EEF3FF", border: "none", borderRadius: 8, padding: "6px 10px", minHeight: 44, cursor: "pointer", boxSizing: "border-box", alignItems: "center", gap: 8 }}
                >
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: 13, fontWeight: 700, color: "#000000", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{role === "host" ? (c.email || "Customer") : "Host"} · {shortAgo(c.last.created_at)}</span>
                    <span style={{ display: "block", fontSize: 11, color: "#000000", marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.last.body}</span>
                  </span>
                  {c.unread > 0 && <span style={{ background: "#B42318", color: "#FFFFFF", fontWeight: 800, fontSize: 11, borderRadius: 10, padding: "2px 8px" }}>{c.unread} New</span>}
                </button>
                {openKey === c.key && (
                  <MessageThread spaceId={c.spaceId} driverId={c.driverId} driverEmail={c.email} recipientId={c.other} startOpen />
                )}
              </div>
            ))}
          </div>
        );
      })}
    </div>
  );
}
