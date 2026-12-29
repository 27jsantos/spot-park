import React, { useState, useEffect, useRef } from "react";
import { supabase } from "./supabaseClient";
import { countUnreadFor, markSeen, onUnreadChange, setChatOpen } from "./unread";
import { useNames } from "./names";

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const STATUS_INFO = { paid: { text: "Paid", color: "#1E8E3E" }, confirmed: { text: "Awaiting Payment", color: "#B45309" }, declined: { text: "Declined", color: "#D92D20" }, cancelled: { text: "Cancelled", color: "#D92D20" }, pending: { text: "Waiting For Approval", color: "#6D4AE0" } };
function localDate(ymd) {
  const [y, m, d] = String(ymd).split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}
function bookingDate(r) {
  if (r.booking_type === "long_term" && r.start_date) return localDate(r.start_date);
  if (r.start_time) return new Date(r.start_time);
  return r.created_at ? new Date(r.created_at) : null;
}
function shortDay(d) {
  return d ? d.toLocaleDateString([], { month: "short", day: "numeric" }) : "";
}
function bookingWhen(r) {
  if (r.booking_type === "long_term" && r.start_date) return `${shortDay(localDate(r.start_date))} → ${shortDay(localDate(r.end_date))}`;
  if (r.start_time) {
    const d = new Date(r.start_time);
    return `${shortDay(d)}, ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  }
  return "";
}
function personName(email, fallback) {
  const n = String(email || "").split("@")[0].replace(/[._-]+/g, " ").trim();
  return n ? n.replace(/\b\w/g, (c) => c.toUpperCase()) : fallback;
}
const HOST_REPLIES = ["Yes, It's Open", "Here's Where To Park: ", "Thanks!"];
const DRIVER_REPLIES = ["On My Way", "Where Should I Park?", "Thanks!"];

function formatTime(iso) {
  try {
    return new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  } catch {
    return "";
  }
}

export default function MessageThread({ spaceId, driverId, driverEmail, recipientId, recipientEmail, startOpen, onClose, compact, preview, button }) {
  const [messages, setMessages] = useState([]);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [myId, setMyId] = useState(null);
  const [open, setOpen] = useState(!!startOpen);
  useEffect(() => {
    if (!open) return;
    setChatOpen(true);
    return () => setChatOpen(false);
  }, [open]);
  const chatKey = spaceId + ":" + driverId;
  const [title, setTitle] = useState("");
  const listRef = useRef(null);
  const formRef = useRef(null);
  const lastCount = useRef(0);
  const [blocked, setBlocked] = useState([]);
  const [unread, setUnread] = useState(0);
  const [booking, setBooking] = useState(null);
  const [last, setLast] = useState(null);
  useEffect(() => { supabase.auth.getUser().then(({ data: { user } }) => { if (user) setMyId(user.id); }); }, []);
  const iAmDriver = myId && myId === driverId;
  const otherId = myId ? (iAmDriver ? recipientId : driverId) : null;
  const otherNames = useNames([otherId]);
  const otherName = (otherId && otherNames[otherId]) || (iAmDriver ? personName(recipientEmail, "Host") : personName(driverEmail, "Driver"));
  const otherRole = iAmDriver ? "Host" : "Driver";
  const [menuOpen, setMenuOpen] = useState(false);

  async function load() {
    const { data: { user } } = await supabase.auth.getUser();
    setMyId(user.id);
    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .eq("space_id", spaceId)
      .eq("driver_id", driverId)
      .order("id", { ascending: true });
    if (error) console.error(error);
    else {
      setMessages(data || []);
      const incoming = (data || []).filter((x) => x.recipient_id === user.id).map((x) => x.id);
      if (incoming.length) markSeen(user.id, chatKey, Math.max(...incoming));
      setUnread(0);
      const unreadIds = (data || []).filter((x) => x.recipient_id === user.id && "read_at" in x && !x.read_at).map((x) => x.id);
      if (unreadIds.length) {
        await supabase.from("messages").update({ read_at: new Date().toISOString() }).in("id", unreadIds).eq("recipient_id", user.id);
      }
    }
    const { data: b } = await supabase.from("blocked_users").select("blocked_id").eq("blocker_id", user.id);
    const { data: listingBlocks } = await supabase.from("blocks").select("blocked_id");
    setBlocked([...(b || []), ...(listingBlocks || [])].map((x) => x.blocked_id));
  }

  async function reportMessage(m) {
    if (!window.confirm("Report this message to Park Aura? We review reports within 24 hours.")) return;
    const { error } = await supabase.from("reports").insert({ reporter_id: myId, reported_user_id: m.sender_id, message_id: m.id, reason: "Objectionable Content" });
    alert(error ? "Could not send the report. Please email parkauraapp@gmail.com." : "Thanks. We will review this within 24 hours.");
  }

  async function blockUser(userId) {
    if (!window.confirm("Block this user? You will no longer see their messages.")) return;
    const { error } = await supabase.from("blocked_users").insert({ blocker_id: myId, blocked_id: userId });
    if (error) alert("Could not block this user.");
    else setBlocked([...blocked, userId]);
  }

  useEffect(() => {
    if (open) return;
    let alive = true;
    async function check() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const n = await countUnreadFor(user.id, spaceId, driverId);
      if (alive) setUnread(n);
      if (preview) {
        const { data: lm } = await supabase.from("messages").select("body, sender_id").eq("space_id", spaceId).eq("driver_id", driverId).order("id", { ascending: false }).limit(1);
        if (alive) setLast(lm && lm[0] ? { body: lm[0].body, mine: lm[0].sender_id === user.id } : null);
      }
    }
    check();
    const t = setInterval(check, 8000);
    const off = onUnreadChange(check);
    return () => { alive = false; clearInterval(t); off(); };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, [open]);

  async function handleSend(e) {
    e.preventDefault();
    if (!text.trim()) return;
    setSending(true);
    const { data: { user } } = await supabase.auth.getUser();

    const { error } = await supabase.from("messages").insert({
      space_id: spaceId,
      driver_id: driverId,
      driver_email: user.id === driverId ? user.email : (driverEmail || null),
      sender_id: user.id,
      recipient_id: recipientId,
      body: text.trim(),
    });

    setSending(false);
    if (error) {
      alert("Something went wrong sending your message.");
      console.error(error);
    } else {
      if (recipientId) {
        supabase.auth.getSession().then(({ data: { session } }) => {
          fetch("https://ppywqlxnjiiufxjhxjah.supabase.co/functions/v1/send-notification", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({
              user_id: recipientId,
              subject: "New message on Park Aura",
              message: `You have a new message about a parking space: "${text.trim()}". Log in to Park Aura to reply.`,
            }),
          }).catch((err) => console.error("Notification failed:", err));
        });
      }
      setText("");
      load();
    }
  }

  useEffect(() => {
    if (!open) return;
    supabase.from("spaces").select("name").eq("id", spaceId).maybeSingle().then(({ data }) => { if (data && data.name) setTitle(data.name); });
    supabase.from("reservations").select("*").eq("space_id", spaceId).eq("user_id", driverId).order("id", { ascending: false }).limit(1).then(({ data }) => { if (data && data[0]) setBooking(data[0]); });
  }, [open, spaceId]);

  function closeChat() {
    setOpen(false);
    if (onClose) onClose();
  }

  useEffect(() => {
    if (messages.length !== lastCount.current && listRef.current) {
      lastCount.current = messages.length;
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages, open]);

  if (!open && button) {
    return (
      <button type="button" onClick={() => setOpen(true)} aria-label={unread > 0 ? `Message, ${unread} new` : "Message"} style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 44, border: "none", borderRadius: 10, background: "#D1D5DB", color: "#000000", fontWeight: 800, fontSize: 14, cursor: "pointer", padding: "0 10px" }}>
        💬 Message
        {unread > 0 && <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#DC2626", color: "#FFFFFF", fontWeight: 800, fontSize: 12, borderRadius: 11, minWidth: 22, height: 22, padding: "0 6px", boxSizing: "border-box" }}>{unread}</span>}
      </button>
    );
  }

  if (!open && preview) {
    return (
      <button type="button" onClick={() => setOpen(true)} aria-label={unread > 0 ? `Open chat, ${unread} new` : "Open chat"} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", boxSizing: "border-box", background: unread > 0 ? "#FEF9C3" : "#EEF2F7", border: "none", borderLeft: unread > 0 ? "4px solid #FFD60A" : "none", borderRadius: 10, padding: "0 10px", minHeight: 44, marginTop: 10, cursor: "pointer", textAlign: "left", color: "#000000" }}>
        <span style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: unread > 0 ? 800 : 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>💬 {last ? (last.mine ? "You: " : otherName + ": ") + last.body : "Send A Message"}</span>
        {unread > 0 && <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#DC2626", color: "#FFFFFF", fontWeight: 800, fontSize: 12, borderRadius: 11, minWidth: 22, height: 22, padding: "0 6px", boxSizing: "border-box", flexShrink: 0 }}>{unread}</span>}
      </button>
    );
  }

  if (!open && compact) {
    return (
      <button onClick={() => setOpen(true)} aria-label={unread > 0 ? `Message, ${unread} new` : "Message"} style={{ marginLeft: "auto", background: "transparent", border: "none", padding: "9px 0", cursor: "pointer" }}>
        <span style={{ position: "relative", display: "inline-block", background: "#D1D5DB", borderRadius: 12, padding: "6px 11px", color: "#000000", fontWeight: 800, fontSize: 12, whiteSpace: "nowrap" }}>
          💬 Message
          {unread > 0 && <span style={{ position: "absolute", top: -8, right: -6, minWidth: 18, height: 18, borderRadius: 9, background: "#DC2626", color: "#FFFFFF", fontSize: 10, fontWeight: 800, border: "2px solid #FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box", padding: "0 3px" }}>{unread}</span>}
        </span>
      </button>
    );
  }

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        style={{ display: "block", width: "100%", marginTop: 10, background: "#FFD60A", color: "#000000", border: "none", padding: "6px 12px", minHeight: 44, borderRadius: 8, fontSize: 14, fontWeight: 700, textAlign: "center", cursor: "pointer" }}
      >
        💬 Messages{unread > 0 && <span style={{ color: "#B42318", fontWeight: 800 }}>{`  ·  ${unread} New`}</span>}
      </button>
    );
  }

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "#F5F8FF", display: "flex", flexDirection: "column", height: "100dvh" }}>
      <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "14px 14px 12px", background: "#0D2C64" }}>
        <button type="button" onClick={closeChat} style={{ background: "#3B4F73", color: "#FFFFFF", border: "none", borderRadius: 8, minHeight: 44, minWidth: 76, fontSize: 13, cursor: "pointer" }}>← Back</button>
        <div style={{ flex: 1, minWidth: 0, textAlign: "center", margin: "0 8px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
            <span style={{ fontSize: 20, fontWeight: 800, color: "#FFFFFF", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{otherName}</span>
            <span style={{ background: otherRole === "Host" ? "#FFD60A" : "#DCE6FF", color: "#000000", fontSize: 11, fontWeight: 800, borderRadius: 8, padding: "2px 7px", flexShrink: 0 }}>{otherRole}</span>
          </div>
          {!!title && <div style={{ fontSize: 12, fontWeight: 600, color: "#FFFFFF", textDecoration: "underline", marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</div>}
        </div>
        <button type="button" aria-label="Chat options" onClick={() => setMenuOpen((v) => !v)} style={{ width: 44, height: 44, marginLeft: 32, borderRadius: 22, border: "none", background: "#E5E7EB", color: "#000000", fontSize: 20, fontWeight: 900, cursor: "pointer" }}>⋯</button>
        {menuOpen && (() => {
          const lastTheirs = [...messages].reverse().find((m) => m.sender_id !== myId);
          const otherId = recipientId || (lastTheirs && lastTheirs.sender_id);
          const item = { display: "block", width: "100%", minHeight: 44, padding: "0 16px", background: "#FFFFFF", border: "none", textAlign: "left", fontSize: 14, fontWeight: 700, cursor: "pointer" };
          return (
            <div style={{ position: "absolute", top: 62, right: 14, zIndex: 5, background: "#FFFFFF", borderRadius: 12, boxShadow: "0 6px 18px rgba(0,0,0,.25)", overflow: "hidden", minWidth: 230 }}>
              {lastTheirs && <button type="button" style={{ ...item, color: "#B3261E" }} onClick={() => { setMenuOpen(false); reportMessage(lastTheirs); }}>Report Their Last Message</button>}
              {otherId && <button type="button" style={{ ...item, color: "#B3261E", borderTop: "1px solid #E5E7EB" }} onClick={() => { setMenuOpen(false); blockUser(otherId); }}>Block This Person</button>}
              <button type="button" style={{ ...item, color: "#000000", borderTop: "1px solid #E5E7EB" }} onClick={() => setMenuOpen(false)}>Cancel</button>
            </div>
          );
        })()}
      </div>
      <div style={{ flex: 1, display: "flex", flexDirection: "column", width: "100%", maxWidth: 640, margin: "0 auto", padding: "10px 14px 14px", boxSizing: "border-box", minHeight: 0 }}>
      {booking && (() => {
        const d = bookingDate(booking);
        const st = STATUS_INFO[booking.status];
        return (
          <div style={{ display: "flex", alignItems: "center", gap: 10, background: "#FFFFFF", borderRadius: 12, padding: 10, marginBottom: 8, border: "1px solid #C9D6EE" }}>
            <div style={{ width: 46, height: 50, flex: "none", borderRadius: 10, background: "#0D2C64", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
              <span style={{ color: "#FFFFFF", fontSize: 10, fontWeight: 800 }}>{d ? MONTHS[d.getMonth()] : "—"}</span>
              <span style={{ color: "#FFD60A", fontSize: 19, fontWeight: 900, lineHeight: 1 }}>{d ? d.getDate() : ""}</span>
            </div>
            <div style={{ flex: 1, minWidth: 0, color: "#000000" }}>
              <div style={{ fontSize: 13, fontWeight: 800, textDecoration: "underline", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{title}</div>
              <div style={{ fontSize: 12, fontWeight: 600, marginTop: 2 }}>{bookingWhen(booking)}{booking.price != null ? ` · $${booking.price}` : ""}</div>
            </div>
            {st && <span style={{ background: st.color, color: "#FFFFFF", fontSize: 11, fontWeight: 800, padding: "5px 9px", borderRadius: 10, whiteSpace: "nowrap" }}>{st.text}</span>}
          </div>
        );
      })()}
      <div ref={listRef} style={{ flex: 1, minHeight: 0, overflowY: "auto", marginBottom: 10, display: "flex", flexDirection: "column" }}>
        {messages.length === 0 && (
          <div style={{ fontSize: 12, color: "#000000", textAlign: "center" }}>No Messages Yet</div>
        )}
        {messages.filter((m) => !blocked.includes(m.sender_id)).map((m) => {
          const mine = m.sender_id === myId;
          return (
            <div key={m.id} style={{ display: "flex", flexDirection: "column", alignItems: mine ? "flex-end" : "flex-start", marginBottom: 6 }}>
              <div
                style={{
                  background: mine ? "#3B6FE0" : "#D9DCE3",
                  color: mine ? "#FFFFFF" : "#000000",
                  padding: "14px 18px",
                  borderRadius: mine ? "18px 18px 4px 18px" : "18px 18px 18px 4px",
                  fontSize: 14,
                  maxWidth: "85%",
                  wordBreak: "break-word",
                }}
              >
                {m.body}
              </div>
              {!!m.created_at && (
                <div style={{ fontSize: 11, fontWeight: 600, marginTop: 4, color: "#000000" }}>
                  {!mine ? otherName + "  ·  " : ""}{formatTime(m.created_at)}{mine ? (m.read_at ? `  ·  ✓ Read ${formatTime(m.read_at)}` : "  ·  Not Read Yet") : ""}
                </div>
              )}
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
        {(myId && myId !== driverId ? HOST_REPLIES : DRIVER_REPLIES).map((r) => (
          <button key={r} type="button" onClick={() => setText(r)} style={{ background: "#FFFFFF", border: "2px solid #0D2C64", color: "#0D2C64", borderRadius: 16, padding: "7px 11px", minHeight: 36, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>{r.replace(/: $/, "")}</button>
        ))}
      </div>
      <form ref={formRef} onSubmit={handleSend} style={{ display: "flex", gap: 8 }}>
        <input
          autoFocus
          onFocus={() => setTimeout(() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; formRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, 250)}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Type a message..."
          style={{ flex: 1, padding: "12px 16px", minHeight: 48, boxSizing: "border-box", border: "1px solid #C9D6EE", borderRadius: 22, fontSize: 16, color: "#000000", background: "#FFFFFF" }}
        />
        <button
          type="submit"
          disabled={sending}
          style={{ background: "#3B6FE0", color: "#FFFFFF", border: "none", padding: "8px 20px", minHeight: 48, borderRadius: 22, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
        >
          Send
        </button>
      </form>
      </div>
    </div>
  );
}