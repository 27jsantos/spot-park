import { supabase } from "./supabaseClient";

const key = (userId) => `park_aura_seen_${userId}`;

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
  } catch (e) {}
}

export const chatKey = (spaceId, driverId) => spaceId + ":" + driverId;

// Number of new messages in one chat (messages sent to me that I have not opened).
export async function countUnreadFor(userId, spaceId, driverId) {
  const seen = getSeen(userId);
  const { data } = await supabase
    .from("messages")
    .select("id")
    .eq("space_id", spaceId)
    .eq("driver_id", driverId)
    .eq("recipient_id", userId)
    .gt("id", seen[chatKey(spaceId, driverId)] || 0);
  return (data || []).length;
}

// Totals for the home screen: new messages as a host and as a driver.
export async function unreadSummary(userId) {
  const seen = getSeen(userId);
  const { data: msgs } = await supabase.from("messages").select("id, space_id, driver_id, sender_id").eq("recipient_id", userId);
  let host = 0;
  let driver = 0;
  (msgs || []).forEach((m) => {
    if (m.sender_id === userId || m.space_id == null) return;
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
  return {
    requests: (pending || []).length,
    toPay: (toPay || []).filter((r) => !r.payment_intent_id).length,
  };
}
