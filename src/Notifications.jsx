import React, { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import MessageThread from "./MessageThread";
import { getSeen, chatKey, onUnreadChange, markChatRead, readAtCol, getSeenNotifs, markNotifSeen, markNotifsSeen, newDemoRequests } from "./unread";
import { usePopups } from "./popups";

const TABS = [["all", "All"], ["messages", "Messages"], ["payments", "Payments"]];

function timeAgo(iso) {
  const ms = Date.now() - new Date(iso).getTime();
  const m = Math.round(ms / 60000);
  if (m < 1) return "Just Now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hr ago`;
  const d = Math.round(h / 24);
  return d === 1 ? "Yesterday" : `${d} days ago`;
}

const GROUPS = [["messages", "💬 Messages"], ["payments", "💳 Payments"], ["other", "📩 Requests"]];

function rowColors(n) {
  if (!n.isNew) return { bg: "#D9DCE3", fg: "#000000" };
  if (n.type === "messages") return { bg: "#D9DCE3", fg: "#000000" };
  if (n.title === "Payment Needed") return { bg: "#1E8E3E", fg: "#FFFFFF" };
  return { bg: "#FFFFFF", fg: "#000000" };
}

export default function Notifications({ onBack, onOpenReservations, onOpenHost, onOpenSpace, onOpenAdmin }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("all");
  const [chat, setChat] = useState(null);
  const [pop, flipPop] = usePopups();

  useEffect(() => {
    let alive = true;
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const me = user.id;
      const skey = `park_aura_notif_seen_${me}`;
      let lastSeen = 0;
      try { lastSeen = Number(localStorage.getItem(skey)) || 0; } catch (e) {}

      const { data: res } = await supabase
        .from("reservations")
        .select("*")
        .or(`user_id.eq.${me},owner_id.eq.${me}`)
        .order("created_at", { ascending: false })
        .limit(40);
      const reservations = res || [];
      const byId = {};
      reservations.forEach((r) => { byId[r.id] = r; });

      const seen = getSeen(me);
      const { data: msgs } = await supabase
        .from("messages")
        .select("id, space_id, driver_id, sender_id, created_at" + (await readAtCol()))
        .eq("recipient_id", me)
        .order("id", { ascending: false })
        .limit(30);

      const spaceIds = [...new Set((msgs || []).map((m) => m.space_id).filter((x) => x != null))];
      const nameBySpace = {};
      if (spaceIds.length) {
        const { data: sp } = await supabase.from("spaces").select("id, name").in("id", spaceIds);
        (sp || []).forEach((x) => { nameBySpace[x.id] = x.name; });
      }
      const list = [];
      // One item per chat, only while it has messages you have not opened. Once opened it goes away.
      const opened = await getSeenNotifs(me);
      const chats = {};
      (msgs || []).forEach((m) => {
        if (m.read_at || opened.has("msg" + m.id) || m.id <= (seen[chatKey(m.space_id, m.driver_id)] || 0)) return;
        const k = chatKey(m.space_id, m.driver_id);
        if (!chats[k]) chats[k] = { m, count: 0, ids: [] };
        chats[k].count += 1;
        chats[k].ids.push(m.id);
      });
      Object.values(chats).forEach(({ m, count, ids }) => {
        list.push({ key: "m" + m.id, type: "messages", icon: "💬", title: count === 1 ? "New Message" : `${count} New Messages`, sub: nameBySpace[m.space_id] || ((reservations.find((x) => x.space_id === m.space_id) || {}).space_name) || "Your Listing", time: m.created_at, isNew: true, host: m.driver_id !== me, spaceId: m.space_id, driverId: m.driver_id, senderId: m.sender_id, ids });
      });
      reservations.forEach((r) => {
        const mine = r.user_id === me;
        const hosting = r.owner_id === me && !mine;
        const isNew = new Date(r.created_at).getTime() > lastSeen;
        const price = Number(r.price || 0).toFixed(2);
        if (mine && r.status === "confirmed" && r.booking_type === "long_term" && !r.payment_intent_id) {
          list.push({ key: "p" + r.id, type: "payments", icon: "💳", title: "Payment Needed", sub: `${r.space_name} · $${price}`, time: r.created_at, isNew: true, host: false });
        } else if (mine && r.status === "paid") {
          list.push({ key: "b" + r.id, type: "payments", icon: "✅", title: "Booking Confirmed", sub: `${r.space_name} · $${price}`, time: r.created_at, isNew, host: false });
        } else if (mine && r.status === "declined") {
          list.push({ key: "d" + r.id, type: "other", icon: "🚫", title: "Request Declined", sub: r.space_name, time: r.created_at, isNew: true, host: false });
        } else if (hosting && r.status === "pending") {
          list.push({ key: "q" + r.id, type: "other", icon: "📩", title: "New Long-Term Request", sub: r.space_name, time: r.created_at, isNew: true, host: true });
        } else if (hosting && r.status === "paid") {
          list.push({ key: "r" + r.id, type: "payments", icon: "💰", title: `Payment Received · $${price}`, sub: r.space_name, time: r.created_at, isNew: true, host: true });
        }
      });
      if (onOpenAdmin) (await newDemoRequests(me)).forEach((d) => list.push({ key: "demo" + d.id, type: "other", icon: "📩", title: "New Demo Request", sub: d.company || d.name, time: d.created_at, isNew: true, admin: true }));
      const seenN = await getSeenNotifs(me);
      list.forEach((n) => { if (n.type !== "messages" && seenN.has(n.key)) n.isNew = false; });
      list.sort((a, b) => (b.isNew ? 1 : 0) - (a.isNew ? 1 : 0) || new Date(b.time) - new Date(a.time));
      if (alive) { setItems(list); setLoading(false); }
      try { localStorage.setItem(skey, String(Date.now())); } catch (e) {}
    }
    load();
    const off = onUnreadChange(load);
    return () => { alive = false; off(); };
  }, []);

  async function openItem(n) {
    // Clear the "new" look right away, then remember it.
    setItems((prev) => prev.filter((x) => !(n.type === "messages" && x.type === "messages" && x.spaceId === n.spaceId && x.driverId === n.driverId)).map((x) => (x.key === n.key ? { ...x, isNew: false } : x)));
    // Open the chat right away (no waiting on the network).
    if (n.type === "messages" && n.spaceId != null) setChat(n);
    const { data: { user } } = await supabase.auth.getUser();
    if (user) {
      if (n.type === "messages") {
        // Remember these messages as opened on this device first, so the notification always goes away.
        await markNotifsSeen(user.id, (n.ids || []).map((id) => "msg" + id));
        if (n.spaceId != null) await markChatRead(user.id, n.spaceId, n.driverId);
      } else await markNotifSeen(user.id, n.key);
    }
    if (n.admin) { onOpenAdmin(); return; }
    // Messages open the chat itself, right here.
    if (n.type === "messages") { if (n.spaceId != null) setChat(n); return; }
    if (n.type === "messages" && !n.host && n.spaceId && onOpenSpace) {
      const { data: sp } = await supabase.from("spaces").select("*").eq("id", n.spaceId).maybeSingle();
      if (sp) { onOpenSpace(sp); return; }
    }
    if (n.host) onOpenHost(); else onOpenReservations();
  }

  const shown = items.filter((n) => tab === "all" || n.type === tab);
  const hasNew = (t) => items.some((n) => n.isNew && (t === "all" || n.type === t));

  return (
    <div style={{ minHeight: "100vh", background: "#0d2c64", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif", display: "flex", justifyContent: "center", padding: 0 }}>
      <div style={{ width: "100%", maxWidth: 380, boxSizing: "border-box", background: "#0d2c64", borderRadius: 24, padding: 20, color: "#FFFFFF" }}>
        <button onClick={onBack} style={{ marginBottom: 16, background: "#3B4F73", border: "none", borderRadius: 6, padding: "5px 10px", minHeight: 44, color: "#FFFFFF", cursor: "pointer" }}>
          ← Back
        </button>
        <h1 style={{ margin: "14px 0 24px", textAlign: "center", fontSize: 28, color: "#FFFFFF", fontWeight: 800, fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", textDecoration: "underline" }}>Notifications</h1>

        <div style={{ display: "flex", background: "#FFFFFF", borderRadius: 24, padding: 4, gap: 2, marginBottom: 12 }}>
          {TABS.map(([key, label]) => {
            const selected = tab === key;
            const newCount = items.filter((n) => n.isNew && (key === "all" || n.type === key)).length;
            const total = items.filter((n) => key === "all" || n.type === key).length;
            return (
              <button
                key={key}
                aria-label={`${label}${newCount > 0 ? ", " + newCount + " new" : ""}`}
                onClick={() => setTab(key)}
                aria-pressed={selected}
                style={{ flex: 1, height: 44, padding: 0, borderRadius: 22, cursor: "pointer", fontSize: 13, lineHeight: "22px", fontWeight: 800, border: "none", background: selected ? "#0D2C64" : "#FFFFFF", color: selected ? "#FFFFFF" : "#000000", display: "flex", alignItems: "center", justifyContent: "center", gap: 5 }}
              >
                <span>{label}</span>
                <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", background: newCount > 0 ? "#DC2626" : selected ? "#FFFFFF" : "#E5E7EB", color: newCount > 0 ? "#FFFFFF" : "#000000", fontSize: 12, fontWeight: 800, borderRadius: 11, minWidth: 22, height: 22, padding: "0 5px", boxSizing: "border-box" }}>{newCount > 0 ? newCount : total}</span>
              </button>
            );
          })}
        </div>

        {(pop === "on" || pop === "off") && (
          <button onClick={flipPop} aria-pressed={pop === "on"} style={{ display: "block", width: "100%", minHeight: 44, background: "#3B4F73", border: "none", borderRadius: 12, color: "#FFFFFF", fontSize: 13, fontWeight: 700, cursor: "pointer", marginBottom: 12 }}>
            {pop === "on" ? "Computer Pop-Ups Are On. Turn Off" : "Turn On Computer Pop-Ups"}
          </button>
        )}
        {loading && <div style={{ fontSize: 13, color: "#FFFFFF", textAlign: "center" }}>Loading...</div>}
        {!loading && shown.length === 0 && <div style={{ fontSize: 13, color: "#FFFFFF", textAlign: "center", marginTop: 8 }}>You're all caught up.</div>}

        {GROUPS.map(([gtype, gtitle]) => {
          const list = shown.filter((n) => n.type === gtype);
          if (list.length === 0) return null;
          return (
            <div key={gtype}>
              <div style={{ fontSize: 22, fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", fontWeight: 700, color: "#FFD60A", textAlign: "center", margin: "8px 0" }}>{gtitle}</div>
              {list.map((n) => (
                <button
                  key={n.key}
                  onClick={() => openItem(n)}
                  style={{ display: "block", width: "100%", border: "none", cursor: "pointer", borderRadius: 12, padding: 12, marginBottom: 8, textAlign: "center", background: rowColors(n).bg, color: rowColors(n).fg, borderLeft: n.type === "messages" && n.isNew ? "5px solid #FFD60A" : "none" }}
                >
                  {n.type === "messages" ? (
                    n.isNew ? (
                      <div style={{ display: "inline-block", background: "#FFD60A", color: "#000000", borderRadius: 14, padding: "4px 12px", fontSize: 14, fontWeight: 800 }}>{n.title}</div>
                    ) : (
                      <div style={{ fontSize: 14, fontWeight: 700 }}>Message</div>
                    )
                  ) : (
                    <div style={{ fontSize: 14, fontWeight: n.isNew ? 800 : 700 }}>{n.icon} {n.title}</div>
                  )}
                  <div style={{ fontSize: 12, marginTop: 3 }}>{n.sub} · {timeAgo(n.time)}</div>
                </button>
              ))}
            </div>
          );
        })}
      </div>
      {chat && (
        <MessageThread startOpen spaceId={chat.spaceId} driverId={chat.driverId} recipientId={chat.senderId} onClose={() => setChat(null)} />
      )}
    </div>
  );
}
