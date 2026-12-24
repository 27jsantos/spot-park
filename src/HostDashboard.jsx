import React, { useState, useEffect } from "react";
import { bookingLines } from "./bookingInfo";
import { supabase } from "./supabaseClient";
import MessageThread from "./MessageThread";
import { StatusBar, DatesRow, DateTile, resStart, whenText, pastLine, PastRow, spacePhotos } from "./ResCard";
import { loadHostReviews, markReviewsSeen } from "./unread";
import PayoutsCard from "./PayoutsCard";
import ChatInbox from "./ChatInbox";
import NewMessagesBar from "./NewMessagesBar";
import HoursPicker from "./HoursPicker";
import MyLiveLots from "./MyLiveLots";
import { useNames } from "./names";
import DashSwitch from "./DashSwitch";
import PhotoCarousel from "./PhotoCarousel";

const inputStyle = { display: "block", width: "100%", boxSizing: "border-box", padding: 8, marginTop: 4, border: "1px solid #3B4F73", borderRadius: 6, background: "#FFFFFF", color: "#1E2233", fontSize: 13 };

function notifyByEmail(email, subject, message) {
  supabase.auth.getSession().then(({ data: { session } }) => {
    fetch("https://ppywqlxnjiiufxjhxjah.supabase.co/functions/v1/send-notification", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ email, subject, message }),
    }).catch((err) => console.error("Notification failed:", err));
  });
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const STATUS_INFO = {
  paid: { text: "Paid", color: "#1E8E3E" },
  confirmed: { text: "Awaiting Payment", color: "#B45309" },
  declined: { text: "Declined", color: "#D92D20" },
  cancelled: { text: "Cancelled", color: "#D92D20" },
  pending: { text: "Waiting For You", color: "#6D4AE0" },
};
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
    const t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
    return `${shortDay(d)}, ${t}${r.hours ? ` · ${r.hours} hr${Number(r.hours) === 1 ? "" : "s"}` : ""}`;
  }
  return r.created_at ? `Booked ${shortDay(new Date(r.created_at))}` : "";
}
function isUpcoming(r) {
  if (r.status === "cancelled" || r.status === "declined") return false;
  const d = bookingDate(r);
  return !!d && d.getTime() >= Date.now() - 86400000;
}
function sortBookings(list) {
  const now = Date.now();
  const rank = (r) => {
    if (r.status === "cancelled" || r.status === "declined") return 2;
    const d = bookingDate(r);
    return d && d.getTime() >= now - 86400000 ? 0 : 1;
  };
  return [...list].sort((a, b) => {
    const ra = rank(a), rb = rank(b);
    if (ra !== rb) return ra - rb;
    const da = (bookingDate(a) || new Date(0)).getTime(), db = (bookingDate(b) || new Date(0)).getTime();
    return ra === 0 ? da - db : db - da;
  });
}
function driverName(email) {
  const n = String(email || "Driver").split("@")[0].replace(/[._-]+/g, " ").trim();
  return n ? n.replace(/\b\w/g, (c) => c.toUpperCase()) : "Driver";
}

export default function HostDashboard({ onBack, onSwitch, onAddSpace }) {
  const [liveCount, setLiveCount] = useState(0);
  const [welcomePhoto, setWelcomePhoto] = useState(null);
  const [mySpaces, setMySpaces] = useState([]);
  const [requests, setRequests] = useState([]);
  const [bookings, setBookings] = useState([]);
  const driverNames = useNames([...requests, ...bookings].map((r) => r.user_id));
  const nameOf = (r) => driverNames[r.user_id] || driverName(r.user_email);
  const [reviews, setReviews] = useState([]);
  const [reviewSeen, setReviewSeen] = useState(0);
  const [loading, setLoading] = useState(true);
  const [showPast, setShowPast] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [newFiles, setNewFiles] = useState([]);
  const [saving, setSaving] = useState(false);
  const [duplicatingId, setDuplicatingId] = useState(null);
  const [pressedBtn, setPressedBtn] = useState(null);

  async function load() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();

    const { data, error } = await supabase.from("spaces").select("*").eq("owner_id", user.id);
    if (error) console.error(error);
    else setMySpaces(data);

    const { data: reqData, error: reqError } = await supabase
      .from("reservations")
      .select("*")
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false });
    if (reqError) console.error(reqError);
    else {
      setRequests((reqData || []).filter((r) => r.status === "pending"));
      setBookings((reqData || []).filter((r) => r.status !== "pending"));
    }

    const rv = await loadHostReviews(user.id);
    setReviews(rv.reviews);
    setReviewSeen((prev) => Math.max(prev, rv.seen));
    if (rv.reviews.length) markReviewsSeen(user.id, Math.max(...rv.reviews.map((r) => r.id)));

    // For the welcome screen: does this person host anything yet, and a real parking photo to show.
    const { data: lotsData } = await supabase.from("parking_lots").select("id").eq("owner_id", user.id);
    setLiveCount((lotsData || []).length);
    const { data: sample } = await supabase.from("spaces").select("photo_url, photo_urls").limit(20);
    const withPhoto = (sample || []).find((x) => (x.photo_urls && x.photo_urls[0]) || x.photo_url);
    setWelcomePhoto(withPhoto ? (withPhoto.photo_urls && withPhoto.photo_urls[0]) || withPhoto.photo_url : null);
    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  async function handleDelete(id) {
    const confirmed = window.confirm("Remove this space from Park Aura?");
    if (!confirmed) return;
    const { error } = await supabase.from("spaces").delete().eq("id", id);
    if (error) {
      alert("Something went wrong deleting this space.");
      console.error(error);
    } else {
      load();
    }
  }

  async function handleDuplicate(space) {
    setDuplicatingId(space.id);
    const { id, created_at, ...rest } = space;
    const { error } = await supabase.from("spaces").insert({
      ...rest,
      name: `${space.name} (copy)`,
    });
    setDuplicatingId(null);
    if (error) {
      alert("Something went wrong duplicating this space.");
      console.error(error);
    } else {
      load();
    }
  }

  async function setBookingTypes(sp, choice) {
    if (choice !== "hourly" && !sp.daily_price) {
      alert("Add a Price Per Day first: click Edit Space and enter a Price Per Day to turn on long-term bookings.");
      return;
    }
    const patch = { allow_hourly: choice !== "long_term", allow_long_term: choice !== "hourly" };
    const { error } = await supabase.from("spaces").update(patch).eq("id", sp.id);
    if (error) alert("Couldn't update the booking types.");
    else setMySpaces((prev) => prev.map((x) => (x.id === sp.id ? { ...x, ...patch } : x)));
  }

  async function handleRequestDecision(request, decision) {
    const { error } = await supabase
      .from("reservations")
      .update({ status: decision })
      .eq("id", request.id);

    if (error) {
      alert("Something went wrong updating this request.");
      console.error(error);
      return;
    }

    load();

    if (request.user_email) {
      const subject = decision === "confirmed" ? "Your request was approved — payment needed" : "Your Request Was Declined";
      const message = decision === "confirmed"
        ? `Good news — your request for "${request.space_name}" (${request.start_date} to ${request.end_date}) was approved. Open My Reservations in Park Aura and click Pay to lock it in.`
        : `Your request for "${request.space_name}" (${request.start_date} to ${request.end_date}) was declined by the host.`;
      notifyByEmail(request.user_email, subject, message);
    }
  }

  function startEditing(space) {
    setEditingId(space.id);
    setNewFiles([]);
    setEditForm({
      name: space.name,
      price: space.price,
      dailyPrice: space.daily_price != null ? String(space.daily_price) : "",
      hours: space.hours,
      width: space.width,
      length: space.length,
    });
  }

  async function handleSaveEdit(id) {
    setSaving(true);
    let photoPatch = {};
    if (newFiles.length > 0) {
      const { data: { user: me } } = await supabase.auth.getUser();
      const urls = [];
      for (const file of newFiles) {
        const fileExt = file.name.split(".").pop();
        const filePath = `${me.id}-${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`;
        const { error: uploadError } = await supabase.storage.from("space-photos").upload(filePath, file);
        if (uploadError) {
          setSaving(false);
          alert("Something went wrong uploading your photo.");
          return;
        }
        urls.push(supabase.storage.from("space-photos").getPublicUrl(filePath).data.publicUrl);
      }
      photoPatch = { photo_url: urls[0] || null, photo_urls: urls.length > 0 ? urls : null };
    }
    const { error } = await supabase
      .from("spaces")
      .update({
        ...photoPatch,
        name: editForm.name,
        price: Number(editForm.price),
        daily_price: editForm.dailyPrice ? Number(editForm.dailyPrice) : null,
        hours: editForm.hours,
        width: Number(editForm.width),
        length: Number(editForm.length),
      })
      .eq("id", id);
    setSaving(false);
    if (error) {
      alert("Something went wrong saving your changes.");
      console.error(error);
    } else {
      setEditingId(null);
      setNewFiles([]);
      load();
    }
  }

  const totalPossibleEarnings = mySpaces.reduce((sum, s) => sum + s.price, 0);

  const newHost = !loading && mySpaces.length === 0 && bookings.length === 0 && requests.length === 0 && liveCount === 0;

  return (
    <div style={{ minHeight: "100vh", background: "#0d2c64", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif", display: "flex", justifyContent: "center", padding: 0 }}>
      <div style={{ width: "100%", maxWidth: 380, boxSizing: "border-box", background: "#0d2c64", borderRadius: 24, padding: 20, color: "#FFFFFF" }}>
        <button onClick={onBack} style={{ marginBottom: 16, background: "#3B4F73", border: "none", borderRadius: 6, padding: "5px 10px", minHeight: 44, color: "#FFFFFF", cursor: "pointer" }}>
          ← Back
        </button>
        <h1 style={{ margin: "14px 0 24px", textAlign: "center", textDecoration: "underline", fontSize: 28, color: "#FFFFFF", fontWeight: 800, fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor" }}>Host Dashboard</h1>

        {newHost ? (
          <div style={{ background: "#FFFFFF", borderRadius: 16, overflow: "hidden", color: "#000000" }}>
            {welcomePhoto ? (
              <img src={welcomePhoto} alt="A parking space" style={{ width: "100%", height: 160, objectFit: "cover", display: "block" }} />
            ) : (
              <div style={{ height: 120, background: "#0D2C64", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 48 }}>🚗</div>
            )}
            <div style={{ padding: 18 }}>
              <div style={{ fontSize: 21, fontWeight: 800, textAlign: "center" }}>Turn Your Empty Space Into Cash</div>
              <div style={{ fontSize: 14, fontWeight: 600, textAlign: "center", margin: "6px 0 14px" }}>You keep 80% of every booking.</div>
              <div style={{ display: "flex", gap: 12, marginBottom: 12, textAlign: "left" }}>
                <div style={{ width: 32, height: 32, borderRadius: 16, background: "#FFD60A", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, flex: "none" }}>1</div>
                <div><div style={{ fontSize: 15, fontWeight: 800 }}>List Your Space</div><div style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>Add photos, size and your price.</div></div>
              </div>
              <div style={{ display: "flex", gap: 12, marginBottom: 12, textAlign: "left" }}>
                <div style={{ width: 32, height: 32, borderRadius: 16, background: "#FFD60A", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, flex: "none" }}>2</div>
                <div><div style={{ fontSize: 15, fontWeight: 800 }}>Drivers Book It</div><div style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>You get a message when someone books.</div></div>
              </div>
              <div style={{ display: "flex", gap: 12, marginBottom: 12, textAlign: "left" }}>
                <div style={{ width: 32, height: 32, borderRadius: 16, background: "#FFD60A", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, flex: "none" }}>3</div>
                <div><div style={{ fontSize: 15, fontWeight: 800 }}>Get Paid</div><div style={{ fontSize: 13, fontWeight: 600, marginTop: 2 }}>Money goes straight to your bank.</div></div>
              </div>
              <button onClick={() => { if (onAddSpace) onAddSpace(); }} style={{ width: "100%", background: "#16A34A", color: "#FFFFFF", border: "none", borderRadius: 12, minHeight: 52, fontSize: 17, fontWeight: 800, cursor: "pointer", marginTop: 4 }}>+ List Your First Space</button>
            </div>
          </div>
        ) : (
        <>

        {requests.length > 0 && (
          <button
            onClick={() => { const el = document.getElementById("pending-requests"); if (el) el.scrollIntoView({ behavior: "smooth", block: "start" }); }}
            aria-label={`${requests.length} ${requests.length === 1 ? "request" : "requests"} waiting. Click to approve or decline.`}
            style={{ width: "100%", display: "flex", alignItems: "center", gap: 12, background: "#16A34A", color: "#FFFFFF", border: "2px solid #4ADE80", borderRadius: 14, padding: "12px 14px", minHeight: 60, marginBottom: 12, cursor: "pointer", textAlign: "left" }}
          >
            <span style={{ width: 34, height: 34, borderRadius: 17, background: "#FFFFFF", color: "#0E7A35", fontWeight: 900, fontSize: 16, display: "flex", alignItems: "center", justifyContent: "center", flex: "none" }}>{requests.length}</span>
            <span style={{ flex: 1 }}>
              <span style={{ display: "block", fontWeight: 800, fontSize: 16 }}>{requests.length === 1 ? "Request Waiting" : "Requests Waiting"}</span>
              <span style={{ display: "block", fontWeight: 700, fontSize: 12, marginTop: 2 }}>Tap To Approve Or Decline</span>
            </span>
            <span style={{ fontWeight: 800, fontSize: 26 }}>›</span>
          </button>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginBottom: 12 }}>
          <div style={{ background: "#FFFFFF", borderRadius: 12, padding: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 800, textDecoration: "underline", color: "#000000" }}>Earned</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#1E2233", marginTop: 2 }}>${(bookings.filter((b) => b.status === "paid").reduce((sum, b) => sum + Number(b.price || 0), 0) * 0.8).toFixed(2)}</div>
            <div style={{ fontSize: 11, color: "#000000" }}>After 20% Fee</div>
          </div>
          <div style={{ background: "#FFFFFF", borderRadius: 12, padding: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 800, textDecoration: "underline", color: "#000000" }}>Waiting For Payment</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#1E2233", marginTop: 2 }}>${(bookings.filter((b) => b.status === "confirmed").reduce((sum, b) => sum + Number(b.price || 0), 0) * 0.8).toFixed(2)}</div>
            <div style={{ fontSize: 11, color: "#000000" }}>Approved Bookings</div>
          </div>
          <div style={{ background: "#FFFFFF", borderRadius: 12, padding: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 800, textDecoration: "underline", color: "#000000" }}>Your Spaces</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#1E2233", marginTop: 2 }}>{mySpaces.length}</div>
          </div>
          <div style={{ background: "#FFFFFF", borderRadius: 12, padding: 12 }}>
            <div style={{ fontSize: 12, fontWeight: 800, textDecoration: "underline", color: "#000000" }}>Needs Answer</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: "#1E2233", marginTop: 2 }}>{requests.length}</div>
            <div style={{ fontSize: 11, color: "#000000" }}>New Requests</div>
          </div>
        </div>

        <PayoutsCard />

        {requests.length > 0 && (
          <div style={{ marginBottom: 20 }}>
            <h2 id="pending-requests" style={{ fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", fontWeight: 700, fontSize: 22, textAlign: "center", textDecoration: "underline", marginBottom: 12, color: "#FFFFFF", marginTop: 0 }}>Pending Requests ({requests.length})</h2>
            {requests.map((r) => (
              <div key={r.id} style={{ background: "#FFFFFF", borderRadius: 12, marginBottom: 12, overflow: "hidden", color: "#000000" }}>
                <StatusBar info={STATUS_INFO.pending} />
                <div style={{ padding: 14 }}>
                  <div style={{ textAlign: "center", fontSize: 16, fontWeight: 800, textDecoration: "underline" }}>{r.space_name}</div>
                  <div style={{ textAlign: "center", fontSize: 13, fontWeight: 700, marginTop: 4 }}>From: {nameOf(r)}</div>
                  <DatesRow r={r} />
                  <div style={{ display: "flex", gap: 8 }}>
                    <button onClick={() => handleRequestDecision(r, "confirmed")} style={{ flex: 1, background: "#3B6FE0", color: "#FFFFFF", border: "none", minHeight: 44, borderRadius: 10, fontSize: 15, fontWeight: 800, cursor: "pointer" }}>Approve</button>
                    <button onClick={() => handleRequestDecision(r, "declined")} style={{ flex: 1, background: "#D92D20", color: "#FFFFFF", border: "none", minHeight: 44, borderRadius: 10, fontSize: 15, fontWeight: 800, cursor: "pointer" }}>Decline</button>
                  </div>
                  <div style={{ display: "flex", marginTop: 8 }}>
                    <MessageThread button spaceId={r.space_id} driverId={r.user_id} driverEmail={r.user_email} recipientId={r.user_id} recipientEmail={r.user_email} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {(
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", fontWeight: 700, fontSize: 22, textAlign: "center", textDecoration: "underline", marginBottom: 12, color: "#FFFFFF" }}>Bookings</div>
            {bookings.length === 0 && <div style={{ textAlign: "center", color: "#FFFFFF", fontSize: 14, fontWeight: 600, marginBottom: 12 }}>No Bookings Yet</div>}
            {(() => {
              const sorted = sortBookings(bookings);
              const upcoming = sorted.filter(isUpcoming);
              const past = sorted.filter((r) => !isUpcoming(r));
              const card = (r) => {
              const st = STATUS_INFO[r.status] || STATUS_INFO.pending;
              return (
                <div key={r.id} style={{ background: "#FFFFFF", borderRadius: 12, padding: 12, marginBottom: 12, color: "#000000" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <DateTile d={resStart(r)} />
                    <div style={{ flex: 1, minWidth: 0, textAlign: "center" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6 }}>
                        <span style={{ fontSize: 16, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nameOf(r)}</span>
                        <span style={{ background: "#DCE6FF", fontSize: 11, fontWeight: 800, borderRadius: 8, padding: "2px 7px", flexShrink: 0 }}>Driver</span>
                      </div>
                      <div style={{ marginTop: 3, fontSize: 12, fontWeight: 700, textDecoration: "underline", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.space_name}</div>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, marginTop: 8 }}>
                        <span style={{ minWidth: 0, fontSize: 12, fontWeight: 700, background: "#EEF2F7", borderRadius: 10, padding: "5px 8px", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{whenText(r)}</span>
                        <span style={{ fontSize: 16, fontWeight: 800 }}>${r.price}</span>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                    <div style={{ flex: 1, minHeight: 44, borderRadius: 10, background: st.color, color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 13, fontWeight: 800, padding: "0 6px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{st.text}</div>
                    {r.user_id !== r.owner_id && (
                      <MessageThread button spaceId={r.space_id} driverId={r.user_id} driverEmail={r.user_email} recipientId={r.user_id} recipientEmail={r.user_email} />
                    )}
                  </div>
                </div>
              );
              };
              const pastCard = (r) => (
                <PastRow key={r.id} photo={spacePhotos(mySpaces.find((x) => x.id === r.space_id))[0]} title={nameOf(r)} sub={r.space_name} underline="sub" r={r} price={r.price} info={STATUS_INFO[r.status] || STATUS_INFO.pending} />
              );
              return (
                <>
                  {upcoming.map(card)}
                  {bookings.length > 0 && upcoming.length === 0 && <div style={{ textAlign: "center", color: "#FFFFFF", fontSize: 14, fontWeight: 600, marginBottom: 12 }}>No Upcoming Bookings</div>}
                  {past.length > 0 && (
                    <button type="button" onClick={() => setShowPast(!showPast)} style={{ display: "block", width: "100%", background: "#FFFFFF", border: "none", borderRadius: 22, minHeight: 44, fontSize: 15, fontWeight: 800, color: "#000000", cursor: "pointer", marginBottom: 12 }}>
                      {showPast ? "Hide Past Bookings ▴" : `Show Past Bookings (${past.length}) ▾`}
                    </button>
                  )}
                  {showPast && past.length > 0 && <div style={{ color: "#FFD60A", fontWeight: 800, fontSize: 13, letterSpacing: 1, marginBottom: 8 }}>PAST BOOKINGS</div>}
                  {showPast && past.map(pastCard)}
                </>
              );
            })()}
            <ChatInbox role="host" questionsOnly />
          </div>
        )}

        {reviews.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", fontWeight: 700, fontSize: 22, textAlign: "center", textDecoration: "underline", marginBottom: 12, color: "#FFFFFF" }}>
              Reviews{reviews.filter((r) => r.id > reviewSeen).length > 0 && <span style={{ color: "#FFD60A" }}>{`  ·  ${reviews.filter((r) => r.id > reviewSeen).length} New`}</span>}
            </div>
            {reviews.map((r) => (
              <div key={r.id} style={{ background: "#FFFFFF", borderRadius: 12, padding: 14, marginBottom: 10 }}>
                <strong style={{ color: "#1E2233", textDecoration: "underline" }}>{r.space_name}</strong>
                <div style={{ fontSize: 12, color: "#000000", margin: "4px 0" }}>
                  {"⭐".repeat(r.rating)}{r.id > reviewSeen && <span style={{ color: "#D92D20", fontWeight: 800 }}>{"  ·  NEW"}</span>}
                </div>
                {r.comment && <div style={{ fontSize: 13, color: "#1E2233" }}>"{r.comment}"</div>}
              </div>
            ))}
          </div>
        )}

        <h2 style={{ fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", fontWeight: 700, fontSize: 22, textAlign: "center", textDecoration: "underline", color: "#FFFFFF", margin: "0 0 12px" }}>My Listings</h2>
        <MyLiveLots />
        {loading && <div style={{ color: "#FFFFFF" }}>Loading...</div>}

        {!loading && mySpaces.length === 0 && (
          <div style={{ color: "#FFFFFF", fontSize: 14 }}>
            You haven't listed any spaces yet. Go back and tap "+ List A Space" to add one.
          </div>
        )}

        {!loading && mySpaces.map((s) => (
          <div key={s.id} style={{ background: "#FFFFFF", borderRadius: 12, padding: 14, marginBottom: 10 }}>
            {editingId === s.id ? (
              <div>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#000000" }}>
                  Space Name
                  <input value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} style={inputStyle} />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#000000" }}>
                  Price Per Hour ($)
                  <input type="number" value={editForm.price} onChange={(e) => setEditForm({ ...editForm, price: e.target.value })} style={inputStyle} />
                </label>
                <label style={{ fontSize: 12, fontWeight: 700, color: "#000000" }}>
                  Price Per Day ($) — Optional
                  <input type="number" value={editForm.dailyPrice} onChange={(e) => setEditForm({ ...editForm, dailyPrice: e.target.value })} style={inputStyle} />
                </label>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#000000" }}>
                  Available Hours
                  <HoursPicker value={editForm.hours} onChange={(t) => setEditForm((f) => ({ ...f, hours: t }))} />
                </div>
                <div style={{ display: "flex", gap: 8 }}>
                  <label style={{ fontSize: 12, fontWeight: 700, color: "#000000", flex: 1 }}>
                    Width (Feet)
                    <input type="number" step="0.1" value={editForm.width} onChange={(e) => setEditForm({ ...editForm, width: e.target.value })} style={inputStyle} />
                  </label>
                  <label style={{ fontSize: 12, fontWeight: 700, color: "#000000", flex: 1 }}>
                    Length (Feet)
                    <input type="number" step="0.1" value={editForm.length} onChange={(e) => setEditForm({ ...editForm, length: e.target.value })} style={inputStyle} />
                  </label>
                </div>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#000000", marginTop: 8 }}>Photos</div>
                <div style={{ display: "flex", gap: 8, overflowX: "auto", margin: "6px 0" }}>
                  {(newFiles.length > 0 ? newFiles.map((f) => URL.createObjectURL(f)) : (s.photo_urls && s.photo_urls.length > 0 ? s.photo_urls : s.photo_url ? [s.photo_url] : [])).map((src, i) => (
                    <img key={i} src={src} alt={"Photo " + (i + 1)} style={{ width: 120, height: 90, objectFit: "cover", borderRadius: 8, flexShrink: 0 }} />
                  ))}
                </div>
                <label style={{ display: "block", background: "#C9D6EE", color: "#000000", textAlign: "center", borderRadius: 8, padding: "12px 8px", minHeight: 44, boxSizing: "border-box", fontSize: 14, fontWeight: 700, cursor: "pointer" }}>
                  📷 Change Photos
                  <input type="file" accept="image/*" multiple onChange={(e) => setNewFiles(Array.from(e.target.files).slice(0, 5))} style={{ display: "none" }} />
                </label>
                {newFiles.length > 0 && <div style={{ color: "#000000", fontSize: 12, textAlign: "center", marginTop: 6 }}>{newFiles.length} new photo{newFiles.length === 1 ? "" : "s"} will replace the current ones when you save.</div>}
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <button
                    onClick={() => handleSaveEdit(s.id)}
                    disabled={saving}
                    style={{ flex: 1, background: "#3B6FE0", color: "#FFFFFF", border: "none", padding: 8, borderRadius: 6, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                  >
                    {saving ? "Saving..." : "Save"}
                  </button>
                  <button
                    onClick={() => setEditingId(null)}
                    style={{ flex: 1, background: "#E5E7EB", color: "#1E2233", border: "none", padding: 8, borderRadius: 6, fontSize: 12, cursor: "pointer" }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ textAlign: "center" }}>
                  <div style={{ width: "100%", aspectRatio: "4 / 3", borderRadius: 8, background: "#C9D6EE", overflow: "hidden", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, fontWeight: 700, color: "#1E2233" }}>
                    {(s.photo_urls && s.photo_urls[0]) || s.photo_url ? <PhotoCarousel urls={s.photo_urls && s.photo_urls.length > 0 ? s.photo_urls : [s.photo_url]} label={"Photo of " + s.name} /> : "No Photo"}
                  </div>
                  <div style={{ color: "#1E2233", fontSize: 22, fontWeight: 700, marginTop: 8, textDecoration: "underline" }}>{s.name}</div>
                  {(() => {
                    const h = s.allow_hourly !== false;
                    const l = s.allow_long_term !== false && !!s.daily_price;
                    const price = h && l ? `$${s.price}/hr · $${s.daily_price}/day` : l ? `$${s.daily_price}/day` : `$${s.price}/hr`;
                    const chips = [price, s.hours, `${s.width}' × ${s.length}'`].filter(Boolean);
                    return (
                      <div style={{ display: "grid", gridTemplateColumns: `repeat(${chips.length}, minmax(0, 1fr))`, gap: 6, margin: "8px 0 10px" }}>
                        {chips.map((c, ci) => (
                          <span key={ci} style={{ background: "#D9DCE3", borderRadius: 12, padding: "7px 6px", fontSize: 12.5, color: "#000000", fontWeight: 700, textAlign: "center", lineHeight: 1.25 }}>{c}</span>
                        ))}
                      </div>
                    );
                  })()}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                    <span style={{ background: s.paused ? "#5B6475" : "#EAF3DE", color: s.paused ? "#FFFFFF" : "#27500A", fontSize: 13, fontWeight: 800, padding: "2px 10px", borderRadius: 12 }}>{s.paused ? "Paused" : "Live"}</span>
                    {(() => {
                      const rs = reviews.filter((r) => r.space_id === s.id);
                      return rs.length ? <span style={{ fontSize: 13, color: "#000000" }}>⭐ {(rs.reduce((a, r) => a + r.rating, 0) / rs.length).toFixed(1)} ({rs.length})</span> : null;
                    })()}
                  </div>
                </div>
                {(() => {
                  const hourlyOn = s.allow_hourly !== false;
                  const longOn = s.allow_long_term !== false && !!s.daily_price;
                  const current = hourlyOn && longOn ? "both" : longOn ? "long_term" : "hourly";
                  const opts = [["hourly", "Hourly"], ["long_term", "Long-Term"], ["both", "Both"]];
                  return (
                    <div style={{ marginTop: 20 }}>
                      <div style={{ textAlign: "center", textDecoration: "underline", fontWeight: 700, fontSize: 14, color: "#000000", marginBottom: 8 }}>Booking Types</div>
                      <div style={{ display: "flex", background: "#C9D6EE", borderRadius: 14, padding: 4, gap: 4 }}>
                        {opts.map(([key, label]) => (
                          <button key={key} aria-label={`${label} bookings`} onClick={() => setBookingTypes(s, key)} style={{ flex: 1, minHeight: 44, borderRadius: 11, border: "none", cursor: "pointer", background: current === key ? "#2F7BF5" : "transparent", color: current === key ? "#FFFFFF" : "#000000", fontWeight: current === key ? 700 : 400, fontSize: 14 }}>{label}</button>
                        ))}
                      </div>
                    </div>
                  );
                })()}
                <button onMouseDown={() => setPressedBtn("edit-" + s.id)} onMouseUp={() => setPressedBtn(null)} onMouseLeave={() => setPressedBtn(null)} onTouchStart={() => setPressedBtn("edit-" + s.id)} onTouchEnd={() => setPressedBtn(null)} onClick={() => startEditing(s)} style={{ transition: "transform 80ms, box-shadow 80ms", transform: pressedBtn === "edit-" + s.id ? "translateY(3px)" : "none", boxShadow: pressedBtn === "edit-" + s.id ? "none" : "0 3px 0 #8A93A6", width: "100%", marginTop: 12, background: "#0D2C64", border: "2px solid #0D2C64", color: "#FFFFFF", minHeight: 44, borderRadius: 20, fontSize: 14, fontWeight: 700, cursor: "pointer" }}>✏️ Edit Space</button>
                <div style={{ display: "flex", gap: 6, marginTop: 16 }}>
                  <button onMouseDown={() => setPressedBtn("pause-" + s.id)} onMouseUp={() => setPressedBtn(null)} onMouseLeave={() => setPressedBtn(null)} onTouchStart={() => setPressedBtn("pause-" + s.id)} onTouchEnd={() => setPressedBtn(null)} 
                    onClick={async () => {
                      const { error } = await supabase.from("spaces").update({ paused: !s.paused }).eq("id", s.id);
                      if (error) alert("Couldn't update this space."); else load();
                    }}
                    style={{ transition: "transform 80ms, box-shadow 80ms", transform: pressedBtn === "pause-" + s.id ? "translateY(3px)" : "none", boxShadow: pressedBtn === "pause-" + s.id ? "none" : "0 3px 0 #8A93A6", flex: 1, padding: "0 4px", background: "#FFFFFF", border: "2px solid #0D2C64", boxSizing: "border-box", color: "#0D2C64", minHeight: 44, borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: "pointer" }}
                  >{s.paused ? "▶️ Resume" : "⏸ Pause"}</button>
                  <button onMouseDown={() => setPressedBtn("remove-" + s.id)} onMouseUp={() => setPressedBtn(null)} onMouseLeave={() => setPressedBtn(null)} onTouchStart={() => setPressedBtn("remove-" + s.id)} onTouchEnd={() => setPressedBtn(null)}  onClick={() => handleDelete(s.id)} style={{ transition: "transform 80ms, box-shadow 80ms", transform: pressedBtn === "remove-" + s.id ? "translateY(3px)" : "none", boxShadow: pressedBtn === "remove-" + s.id ? "none" : "0 3px 0 #8A93A6", flex: 1, padding: "0 4px", background: "#FFFFFF", border: "2px solid #DC2626", boxSizing: "border-box", color: "#B91C1C", minHeight: 44, borderRadius: 20, fontSize: 12, fontWeight: 700, cursor: "pointer" }}>🗑 Remove</button>
                </div>
              </div>
            )}
          </div>
        ))}
        </>
        )}
      </div>
    </div>
  );
}
