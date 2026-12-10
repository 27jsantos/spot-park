import React, { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import MessageThread from "./MessageThread";
import { useNames } from "./names";
import { getSeen, chatKey, onUnreadChange, readAtCol } from "./unread";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
function bookingDate(r) {
  if (!r) return null;
  if (r.booking_type === "long_term" && r.start_date) {
    const [y, m, d] = String(r.start_date).split("-").map(Number);
    return y && m && d ? new Date(y, m - 1, d) : null;
  }
  if (r.start_time) return new Date(r.start_time);
  return null;
}

function personName(email, fallback) {
  const n = String(email || "").split("@")[0].replace(/[._-]+/g, " ").trim();
  return n ? n.replace(/\b\w/g, (c) => c.toUpperCase()) : fallback;
}

function shortAgo(iso) {
  const m = Math.round((Date.now() - new Date(iso).getTime()) / 60000);
  if (m < 1) return "now";
  if (m < 60) return m + "m";
  const h = Math.round(m / 60);
  if (h < 24) return h + "h";
  return Math.round(h / 24) + "d";
}

// Messages grouped by listing, then by customer. role = "host" or "driver".
export default function ChatInbox({ role, questionsOnly }) {
  const [groups, setGroups] = useState(null);
  const [openKey, setOpenKey] = useState(null);
  const [onlyNew, setOnlyNew] = useState(false);
  const [pressedId, setPressedId] = useState(null);

  async function load() {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    const { data: msgs } = await supabase
      .from("messages")
      .select("id, space_id, driver_id, driver_email, sender_id, recipient_id, body, created_at" + (await readAtCol()))
      .order("id", { ascending: false })
      .limit(500);
    const mine = (msgs || []).filter((m) => m.space_id != null && (role === "host" ? m.driver_id !== user.id : m.driver_id === user.id));
    const seen = getSeen(user.id);
    const chats = {};
    mine.forEach((m) => {
      const k = chatKey(m.space_id, m.driver_id);
      if (!chats[k]) chats[k] = { key: k, spaceId: m.space_id, driverId: m.driver_id, email: null, last: m, lastMine: m.sender_id === user.id, unread: 0, other: m.sender_id === user.id ? m.recipient_id : m.sender_id };
      if (!chats[k].email && m.driver_email) chats[k].email = m.driver_email;
      if (m.recipient_id === user.id && !m.read_at && m.id > (seen[k] || 0)) chats[k].unread += 1;
    });
    const spaceIds = [...new Set(Object.values(chats).map((c) => c.spaceId))];
    const names = {};
    const photos = {};
    if (spaceIds.length) {
      const { data: sp } = await supabase.from("spaces").select("id, name, photo_url, photo_urls").in("id", spaceIds);
      (sp || []).forEach((x) => { names[x.id] = x.name; photos[x.id] = (x.photo_urls && x.photo_urls[0]) || x.photo_url || null; });
      const { data: rs } = await supabase.from("reservations").select("id, space_id, user_id, booking_type, start_date, start_time").in("space_id", spaceIds).order("id", { ascending: false });
      Object.values(chats).forEach((c) => {
        const r = (rs || []).find((x) => x.space_id === c.spaceId && x.user_id === c.driverId);
        c.date = bookingDate(r);
        c.hasBooking = !!r;
      });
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
    const off = onUnreadChange(load);
    return () => { clearInterval(t); off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const chatList = (groups || []).flatMap((g) => g.chats.map((c) => ({ ...c, spaceName: g.name, photo: g.photo }))).sort((a, b) => b.last.id - a.last.id);
  const chatNames = useNames(chatList.map((c) => c.driverId));
  const showNew = onlyNew;
  const visibleChats = showNew ? chatList.filter((x) => x.unread > 0 || x.key === openKey) : chatList;
  const totalUnread = (groups || []).reduce((n, g) => n + g.chats.reduce((m, c) => m + c.unread, 0), 0);
  const redCount = (n) => <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#DC2626", color: "#FFFFFF", fontWeight: 800, fontSize: 12, borderRadius: 11, minWidth: 22, height: 22, padding: "0 6px", boxSizing: "border-box", flexShrink: 0 }}>{n}</span>;
  const tab = (label, active, onClick, count, red) => (
    <button type="button" aria-pressed={active} onClick={onClick} style={{ flex: 1, height: 44, padding: 0, borderRadius: 22, border: "none", background: active ? "#0D2C64" : "#FFFFFF", color: active ? "#FFFFFF" : "#000000", fontSize: 15, lineHeight: "22px", fontWeight: 800, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
      <span>{label}</span>
      {red ? redCount(count) : <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", background: active ? "#FFFFFF" : "#E5E7EB", color: "#000000", fontWeight: 800, fontSize: 12, borderRadius: 11, minWidth: 22, height: 22, padding: "0 6px", boxSizing: "border-box" }}>{count}</span>}
    </button>
  );

  const renderChat = (c) => {
        const name = role === "host" ? (chatNames[c.driverId] || personName(c.email, "Customer")) : c.spaceName;
        return (
          <div key={c.key} style={{ marginBottom: 10 }}>
            <button
              onClick={() => { setOpenKey(c.key); setTimeout(load, 1500); }}
              onMouseDown={() => setPressedId(c.key)} onMouseUp={() => setPressedId(null)} onMouseLeave={() => setPressedId(null)}
              onTouchStart={() => setPressedId(c.key)} onTouchEnd={() => setPressedId(null)}
              aria-label={`${name}, ${c.unread ? c.unread + " new" : "no new"} messages`}
              style={{ display: "block", width: "100%", textAlign: "left", background: pressedId === c.key ? "#DCE6FF" : "#FFFFFF", border: "none", borderRadius: 12, padding: 12, minHeight: 56, cursor: "pointer", boxSizing: "border-box", color: "#000000" }}
            >
              <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {c.date ? (
                  <span aria-label={c.date.toDateString()} style={{ width: 46, height: 52, borderRadius: 10, background: "#0D2C64", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <span style={{ color: "#FFFFFF", fontSize: 11, fontWeight: 800 }}>{MONTHS[c.date.getMonth()]}</span>
                    <span style={{ color: "#FFD60A", fontSize: 20, fontWeight: 900, lineHeight: 1 }}>{c.date.getDate()}</span>
                  </span>
                ) : (
                  <span style={{ width: 46, height: 46, borderRadius: 23, background: "#0D2C64", color: "#FFD60A", fontSize: 16, fontWeight: 800, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>{(name || "?").charAt(0).toUpperCase()}</span>
                )}
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 16, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name}</span>
                    <span style={{ fontSize: 12, fontWeight: 700 }}>{shortAgo(c.last.created_at)}</span>
                  </span>
                  {role === "host" && <span style={{ display: "block", fontSize: 12, fontWeight: 600, textDecoration: "underline", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.spaceName}</span>}
                  <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 4 }}>
                    <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: c.unread > 0 ? 800 : 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.lastMine ? "You: " : ""}{c.last.body}</span>
                    {c.unread > 0 && redCount(c.unread)}
                  </span>
                </span>
              </span>
            </button>
            {openKey === c.key && (
              <MessageThread spaceId={c.spaceId} driverId={c.driverId} driverEmail={c.email} recipientId={c.other} startOpen onClose={() => setOpenKey(null)} />
            )}
          </div>
        );
  };

  if (questionsOnly) {
    const qs = chatList.filter((c) => !c.hasBooking);
    if (qs.length === 0) return null;
    return (
      <div style={{ marginTop: 6, marginBottom: 10 }}>
        <div style={{ color: "#FFD60A", fontWeight: 800, fontSize: 13, letterSpacing: 1, marginBottom: 8 }}>QUESTIONS (NO BOOKING YET)</div>
        {qs.map(renderChat)}
      </div>
    );
  }

  return (
    <div style={{ background: "#0D2C64", borderRadius: 14, padding: "14px 0", marginBottom: 16 }}>
      <div style={{ textAlign: "center", fontSize: 22, fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", fontWeight: 700, color: "#FFFFFF", textDecoration: "underline", marginBottom: 14 }}>Messages</div>
      {groups && groups.length === 0 && (
        <div style={{ textAlign: "center", color: "#FFFFFF", fontSize: 13 }}>
          {role === "host" ? "No messages yet. Drivers can message you from your listing." : "No messages yet. Click Message Host on any listing to start a chat."}
        </div>
      )}
      {totalUnread > 0 && (
        <button
          onClick={() => setOnlyNew(true)}
          style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", background: "#FFD60A", border: "none", borderRadius: 20, minHeight: 44, fontSize: 16, fontWeight: 800, color: "#000000", cursor: "pointer", marginBottom: 12 }}
        >
          {"New " + (totalUnread === 1 ? "Message" : "Messages")}{redCount(totalUnread)}
        </button>
      )}
      {chatList.length > 0 && (
        <div style={{ display: "flex", background: "#FFFFFF", borderRadius: 24, padding: 4, marginBottom: 12 }}>
          {tab("All", !showNew, () => setOnlyNew(false), chatList.length, false)}
          {tab("New", showNew, () => setOnlyNew(true), totalUnread, totalUnread > 0)}
        </div>
      )}
      {showNew && visibleChats.length === 0 && (
        <div style={{ textAlign: "center", color: "#FFFFFF", fontSize: 14, fontWeight: 600, margin: "10px 0" }}>No New Messages</div>
      )}
      {visibleChats.map(renderChat)}
    </div>
  );
}
