import React, { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import MessageThread from "./MessageThread";
import { latestUnreadChat, onUnreadChange } from "./unread";

// Yellow "New Messages" bar. Clicking it opens the newest unread chat.
export default function NewMessagesBar({ role }) {
  const [info, setInfo] = useState({ count: 0, latest: null });
  const [chat, setChat] = useState(null);

  useEffect(() => {
    let alive = true;
    async function check() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const r = await latestUnreadChat(user.id, role);
      if (alive) setInfo(r);
    }
    check();
    const t = setInterval(check, 8000);
    const off = onUnreadChange(check);
    return () => { alive = false; clearInterval(t); off(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <>
      {info.count > 0 && (
        <button
          type="button"
          aria-label={`${info.count} new ${info.count === 1 ? "message" : "messages"}, open newest`}
          onClick={() => setChat(info.latest)}
          style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", background: "#FFD60A", border: "none", borderRadius: 20, minHeight: 44, fontSize: 16, fontWeight: 800, color: "#000000", cursor: "pointer", marginBottom: 12 }}
        >
          {"New " + (info.count === 1 ? "Message" : "Messages")}
          <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#DC2626", color: "#FFFFFF", fontWeight: 800, fontSize: 12, borderRadius: 11, minWidth: 22, height: 22, padding: "0 6px", boxSizing: "border-box" }}>{info.count}</span>
        </button>
      )}
      {chat && (
        <MessageThread startOpen spaceId={chat.space_id} driverId={chat.driver_id} driverEmail={chat.driver_email} recipientId={chat.sender_id} recipientEmail={role === "host" ? chat.driver_email : undefined} onClose={() => setChat(null)} />
      )}
    </>
  );
}
