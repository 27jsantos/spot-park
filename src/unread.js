import { supabase } from "./supabaseClient";

const key = (userId) => `park_aura_seen_${userId}`;

// Lets every page refresh its red dots the moment something is opened.
export function onUnreadChange(fn) {
  window.addEventListener("parkaura-unread", fn);
  return () => window.removeEventListener("parkaura-unread", fn);
}
export function emitUnread() {
  try { window.dispatchEvent(new Event("parkaura-unread")); } catch (e) {}
}

// How many chats are open full screen, so the yellow new-message bar can hide behind them.
let openChats = 0;
export function setChatOpen(isOpen) {
  openChats = Math.max(0, openChats + (isOpen ? 1 : -1));
  emitUnread();
}
export function chatIsOpen() {
  return openChats > 0;
}

export function getSeen(userId) {
  try {
    return JSON.parse(localStorage.getItem(key(userId)) || "{}");
  } catch (e) {
    return {};
  }
}

export function markSeen(userId, reservationId, maxId) {
  try {
    const seen = getSeen(userId);
    if ((seen[reservationId] || 0) >= maxId) return;
    seen[reservationId] = maxId;
    localStorage.setItem(key(userId), JSON.stringify(seen));
    emitUnread();
  } catch (e) {}
}

export const chatKey = (spaceId, driverId) => spaceId + ":" + driverId;

// Some older databases may not have the read_at column yet; check once so nothing breaks.
let hasReadAt = null;
export async function readAtCol() {
  if (hasReadAt === null) {
    const { error } = await supabase.from("messages").select("read_at").limit(1);
    hasReadAt = !error;
  }
  return hasReadAt ? ", read_at" : "";
}

// Marks every message in one chat as opened (on this device and in the database),
// so its red dot goes away everywhere.
export async function markChatRead(userId, spaceId, driverId) {
  try {
    const { data } = await supabase.from("messages").select("id").eq("space_id", spaceId).eq("driver_id", driverId).eq("recipient_id", userId);
    const ids = (data || []).map((m) => m.id);
    if (ids.length) {
      await supabase.from("messages").update({ read_at: new Date().toISOString() }).in("id", ids).eq("recipient_id", userId).is("read_at", null);
      markSeen(userId, chatKey(spaceId, driverId), Math.max(...ids));
    }
    emitUnread();
  } catch (e) {}
}

// Number of new messages in one chat (messages sent to me that I have not opened).
export async function countUnreadFor(userId, spaceId, driverId) {
  const seen = getSeen(userId);
  const { data } = await supabase
    .from("messages")
    .select("id" + (await readAtCol()))
    .eq("space_id", spaceId)
    .eq("driver_id", driverId)
    .eq("recipient_id", userId)
    .gt("id", seen[chatKey(spaceId, driverId)] || 0);
  return (data || []).filter((m) => !m.read_at).length;
}

// Totals for the home screen: new messages as a host and as a driver.
export async function unreadSummary(userId) {
  const seen = getSeen(userId);
  const { data: msgs } = await supabase.from("messages").select("id, space_id, driver_id, sender_id" + (await readAtCol())).eq("recipient_id", userId);
  const opened = getSeenNotifs(userId);
  let host = 0;
  let driver = 0;
  (msgs || []).forEach((m) => {
    if (m.sender_id === userId || m.space_id == null || m.read_at || opened.has("msg" + m.id)) return;
    if (m.id <= (seen[chatKey(m.space_id, m.driver_id)] || 0)) return;
    if (m.driver_id === userId) driver += 1;
    else host += 1;
  });
  return { host, driver };
}

const rkey = (userId) => `park_aura_seen_reviews_${userId}`;

export function getSeenReviews(userId) {
  try {
    return Number(localStorage.getItem(rkey(userId))) || 0;
  } catch (e) {
    return 0;
  }
}

export function markReviewsSeen(userId, maxId) {
  try {
    if (getSeenReviews(userId) >= maxId) return;
    localStorage.setItem(rkey(userId), String(maxId));
    emitUnread();
  } catch (e) {}
}

export async function loadHostReviews(userId) {
  const { data: spaces } = await supabase.from("spaces").select("id, name").eq("owner_id", userId);
  const ids = (spaces || []).map((s) => s.id);
  if (ids.length === 0) return { reviews: [], newCount: 0, seen: 0 };
  const nameOf = {};
  spaces.forEach((s) => { nameOf[s.id] = s.name; });
  const { data } = await supabase.from("reviews").select("*").in("space_id", ids).order("id", { ascending: false });
  const seen = getSeenReviews(userId);
  const reviews = (data || []).map((r) => ({ ...r, space_name: nameOf[r.space_id] }));
  return { reviews, newCount: reviews.filter((r) => r.id > seen).length, seen };
}

// Requests waiting for the host to answer, and approved requests waiting for the driver to pay
export async function requestCounts(userId) {
  const { data: pending } = await supabase.from("reservations").select("id").eq("owner_id", userId).eq("status", "pending");
  const { data: toPay } = await supabase
    .from("reservations")
    .select("id, payment_intent_id")
    .eq("user_id", userId)
    .eq("status", "confirmed")
    .eq("booking_type", "long_term");
  const seenN = await getSeenNotifs(userId);
  const news = await bookingNews(userId);
  return {
    news,
    requests: (pending || []).filter((r) => !seenN.has("q" + r.id)).length,
    toPay: (toPay || []).filter((r) => !r.payment_intent_id && !seenN.has("p" + r.id)).length,
  };
}

// Bookings paid to me as a host ("r" + id), and my own requests that a host declined ("d" + id), not tapped yet.
// The first time on a computer, everything older counts as seen, so nobody starts with a pile of old news.
async function bookingNews(userId) {
  const { data, error } = await supabase.from("reservations").select("id, status, user_id, owner_id")
    .or(`and(owner_id.eq.${userId},status.eq.paid),and(user_id.eq.${userId},status.eq.declined)`)
    .order("created_at", { ascending: false }).limit(40);
  if (error) return { paid: 0, declined: 0 };
  const paid = (data || []).filter((r) => r.status === "paid" && r.user_id !== userId).map((r) => "r" + r.id);
  const declined = (data || []).filter((r) => r.status === "declined" && r.user_id === userId).map((r) => "d" + r.id);
  const started = `park_aura_booking_news_${userId}`;
  try {
    if (!localStorage.getItem(started)) {
      localStorage.setItem(started, "1");
      markNotifsSeen(userId, [...paid, ...declined]);
    }
  } catch (e) { return { paid: 0, declined: 0 }; }
  const seen = getSeenNotifs(userId);
  return { paid: paid.filter((k) => !seen.has(k)).length, declined: declined.filter((k) => !seen.has(k)).length };
}

// Demo requests from the front page that the admin has not opened yet. The database only lets the admin read them.
export async function newDemoRequests(userId) {
  const { data, error } = await supabase.from("demo_requests").select("id, name, company, created_at").order("created_at", { ascending: false }).limit(50);
  if (error) return [];
  const seen = getSeenNotifs(userId);
  return (data || []).filter((d) => !seen.has("demo" + d.id));
}

// Newest unread chat for one side of the dashboard (role "host" or "driver"), plus how many unread messages.
export async function latestUnreadChat(userId, role) {
  const seen = await getSeen(userId);
  const { data } = await supabase
    .from("messages")
    .select("id, space_id, driver_id, driver_email, sender_id" + (await readAtCol()))
    .eq("recipient_id", userId)
    .order("id", { ascending: false });
  const opened = getSeenNotifs(userId);
  const list = (data || []).filter((m) => m.space_id != null && !opened.has("msg" + m.id) && (role === "any" || (role === "host" ? m.driver_id !== userId : m.driver_id === userId)) && !m.read_at && m.id > (seen[chatKey(m.space_id, m.driver_id)] || 0));
  return { count: list.length, latest: list[0] || null };
}

// Notifications (payments, requests) the person already tapped, so their red dots go away.
const nkey = (userId) => `park_aura_seen_notifs_${userId}`;
export function getSeenNotifs(userId) {
  try {
    return new Set(JSON.parse(localStorage.getItem(nkey(userId)) || "[]"));
  } catch (e) {
    return new Set();
  }
}
// Mark several notifications (for example every message in one chat) as opened at once.
export function markNotifsSeen(userId, keys) {
  try {
    const s = getSeenNotifs(userId);
    let changed = false;
    (keys || []).forEach((k) => { if (!s.has(k)) { s.add(k); changed = true; } });
    if (!changed) return;
    localStorage.setItem(nkey(userId), JSON.stringify([...s].slice(-500)));
    emitUnread();
  } catch (e) {}
}

export function markNotifSeen(userId, key) {
  try {
    const s = getSeenNotifs(userId);
    if (s.has(key)) return;
    s.add(key);
    localStorage.setItem(nkey(userId), JSON.stringify([...s].slice(-500)));
    emitUnread();
  } catch (e) {}
}
