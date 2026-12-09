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
  const [onlyNew, setOnlyNew] = useState(false);
  const [pressedId, setPressedId] = useState(null);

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
      if (!chats[k]) chats[k] = { key: k, spaceId: m.space_id, driverId: m.driver_id, email: null, last: m, lastMine: m.sender_id === user.id, unread: 0, other: m.sender_id === user.id ? m.recipient_id : m.sender_id };
      if (!chats[k].email && m.driver_email) chats[k].email = m.driver_email;
      if (m.recipient_id === user.id && m.id > (seen[k] || 0)) chats[k].unread += 1;
    });
    const spaceIds = [...new Set(Object.values(chats).map((c) => c.spaceId))];
    const names = {};
    const photos = {};
    if (spaceIds.length) {
      const { data: sp } = await supabase.from("spaces").select("id, name, photo_url, photo_urls").in("id", spaceIds);
      (sp || []).forEach((x) => { names[x.id] = x.name; photos[x.id] = (x.photo_urls && x.photo_urls[0]) || x.photo_url || null; });
    }
    const bySpace = {};
    Object.values(chats).forEach((c) => {
      if (!bySpace[c.spaceId]) bySpace[c.spaceId] = { spaceId: c.spaceId, name: names[c.spaceId] || "Listing", photo: photos[c.spaceId] || null, chats: [], latest: 0 };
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

  const chatList = (groups || []).flatMap((g) => g.chats.map((c) => ({ ...c, spaceName: g.name, photo: g.photo }))).sort((a, b) => b.last.id - a.last.id);
  const showNew = onlyNew && chatList.some((x) => x.unread > 0);
  const visibleChats = showNew ? chatList.filter((x) => x.unread > 0 || x.key === openKey) : chatList;
  const totalUnread = (groups || []).reduce((n, g) => n + g.chats.reduce((m, c) => m + c.unread, 0), 0);

  return (
    <div style={{ background: "#FFFFFF", borderRadius: 14, padding: 14, marginBottom: 16 }}>
      <div style={{ textAlign: "center", fontSize: 22, fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", fontWeight: 700, color: "#000000", textDecoration: "underline", marginBottom: 18 }}>Messages</div>
      {groups && groups.length === 0 && (
        <div style={{ textAlign: "center", color: "#000000", fontSize: 13 }}>
          {role === "host" ? "No messages yet. Drivers can message you from your listing." : "No messages yet. Click Message Host on any listing to start a chat."}
        </div>
      )}
      {(totalUnread > 0 || showNew) && (
        <button
          onClick={() => setOnlyNew(!showNew)}
          style={{ display: "block", width: "100%", background: "#FFD60A", border: "none", borderRadius: 19, minHeight: 38, fontSize: 15, fontWeight: 800, color: "#000000", cursor: "pointer", marginBottom: 14 }}
        >
          {showNew ? "Show All Messages" : "New " + (totalUnread === 1 ? "Message" : "Messages")}
          {!showNew && <span style={{ display: "inline-block", marginLeft: 8, background: "#B42318", color: "#FFFFFF", fontWeight: 800, fontSize: 12, borderRadius: 11, minWidth: 22, height: 22, lineHeight: "22px", padding: "0 6px", boxSizing: "border-box", verticalAlign: "middle" }}>{totalUnread}</span>}
        </button>
      )}
      {visibleChats.map((c) => (
        <div key={c.key} style={{ marginBottom: 8 }}>
          <button
            onClick={() => { setOpenKey(c.key); setTimeout(load, 1500); }}
            onMouseDown={() => setPressedId(c.key)} onMouseUp={() => setPressedId(null)} onMouseLeave={() => setPressedId(null)}
            onTouchStart={() => setPressedId(c.key)} onTouchEnd={() => setPressedId(null)}
            style={{ display: "block", width: "100%", textAlign: "left", background: pressedId === c.key ? "#DCE6FF" : "#FFFFFF", border: "2px solid #C9D1DE", borderRadius: 12, padding: "7px 10px", minHeight: 56, cursor: "pointer", boxSizing: "border-box", color: "#333B4D" }}
          >
            <span style={{ display: "flex", alignItems: "center" }}>
              {c.photo ? (
                <img src={c.photo} alt={"Photo of " + c.spaceName} style={{ width: 38, height: 38, borderRadius: 19, objectFit: "cover", background: "#C9D6EE", flexShrink: 0 }} />
              ) : (
                <span style={{ width: 38, height: 38, borderRadius: 19, background: "#0D2C64", color: "#FFFFFF", fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{(c.spaceName || "?").charAt(0).toUpperCase()}</span>
              )}
              <span style={{ flex: 1, minWidth: 0, marginLeft: 10 }}>
                <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 14, fontWeight: c.unread > 0 ? 800 : 700, color: "#0D2C64", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.spaceName}</span>
                  <span style={{ fontSize: 10 }}>{shortAgo(c.last.created_at)}</span>
                </span>
                <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 1 }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: 11, fontWeight: c.unread > 0 ? 700 : 400, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.lastMine ? "You" : role === "host" ? (c.email || "Customer") : "Host"}: {c.last.body}</span>
                  {c.unread > 0 && <span aria-label={c.unread + " new"} style={{ width: 10, height: 10, borderRadius: 5, background: "#2F7BF5", flexShrink: 0 }} />}
                </span>
              </span>
            </span>
          </button>
          {openKey === c.key && (
            <MessageThread spaceId={c.spaceId} driverId={c.driverId} driverEmail={c.email} recipientId={c.other} startOpen onClose={() => setOpenKey(null)} />
          )}
        </div>
      ))}
    </div>
  );
}
