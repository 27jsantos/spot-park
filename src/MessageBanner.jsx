import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";
import MessageThread from "./MessageThread";
import { latestUnreadChat, onUnreadChange, chatIsOpen } from "./unread";

// Yellow bar across the top of every page when a new message comes in. Clicking it opens that chat.
export default function MessageBanner() {
  const [info, setInfo] = useState({ count: 0, latest: null, me: null });
  const [chat, setChat] = useState(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    let alive = true;
    async function check() {
      if (alive) setHidden(chatIsOpen());
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { if (alive) setInfo({ count: 0, latest: null, me: null }); return; }
      const r = await latestUnreadChat(user.id, "any");
      if (alive) setInfo({ ...r, me: user.id });
    }
    check();
    const t = setInterval(check, 8000);
    const off = onUnreadChange(check);
    return () => { alive = false; clearInterval(t); off(); };
  }, []);

  const showing = info.count > 0 && !chat && !hidden;
  useEffect(() => {
    // Push the page down while the bar is showing so it never covers a button.
    document.body.style.paddingTop = showing ? "56px" : "0px";
    return () => { document.body.style.paddingTop = "0px"; };
  }, [showing]);

  const iAmHost = chat && chat.driver_id !== info.me;
  return (
    <>
      {info.count > 0 && !chat && !hidden && (
        <button
          type="button"
          onClick={() => setChat(info.latest)}
          aria-label={`${info.count} new ${info.count === 1 ? "message" : "messages"}, click to open`}
          style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 9999, display: "flex", alignItems: "center", gap: 10, background: "#FFD60A", color: "#000000", border: "none", borderBottom: "4px solid #B89A07", boxShadow: "0 4px 12px rgba(0,0,0,0.35)", padding: "14px 16px", minHeight: 52, cursor: "pointer", fontFamily: "inherit" }}
        >
          <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", background: "#D92D20", color: "#FFFFFF", borderRadius: 12, minWidth: 24, height: 24, padding: "0 6px", boxSizing: "border-box", fontWeight: 900, fontSize: 13 }}>{info.count}</span>
          <span style={{ flex: 1, textAlign: "left", fontSize: 15, fontWeight: 800 }}>{info.count === 1 ? "New Message — Tap To Open" : "New Messages — Tap To Open"}</span>
          <span style={{ fontSize: 22, fontWeight: 800 }}>›</span>
        </button>
      )}
      {chat && (
        <MessageThread startOpen spaceId={chat.space_id} driverId={chat.driver_id} driverEmail={chat.driver_email} recipientId={chat.sender_id} recipientEmail={iAmHost ? chat.driver_email : undefined} onClose={() => setChat(null)} />
      )}
    </>
  );
}
