import React, { useState, useEffect } from "react";
import { bookingLines, bookingEnded } from "./bookingInfo";
import { Elements, PaymentElement, useStripe, useElements } from "@stripe/react-stripe-js";
import { supabase } from "./supabaseClient";
import { stripePromise } from "./stripeClient";
import MessageThread from "./MessageThread";
import { PhotoHeader, DatesRow, spacePhotos, PastRow, pastLine } from "./ResCard";
import ChatInbox from "./ChatInbox";
import NewMessagesBar from "./NewMessagesBar";
import { useNames } from "./names";
import DashSwitch from "./DashSwitch";

function PayForm({ reservation, onPaid }) {
  const stripe = useStripe();
  const elements = useElements();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function handlePay(e) {
    e.preventDefault();
    if (!stripe || !elements) return;
    setSaving(true);
    setError("");

    const { error: stripeError } = await stripe.confirmPayment({
      elements,
      redirect: "if_required",
    });

    if (stripeError) {
      setError(stripeError.message);
      setSaving(false);
      return;
    }

    // The server marks the reservation as paid once Stripe confirms the payment
    await new Promise((r) => setTimeout(r, 2500));
    setSaving(false);
    onPaid();
  }

  return (
    <form onSubmit={handlePay} style={{ marginTop: 10 }}>
      <PaymentElement />
      {error && <div style={{ color: "#a33030", fontSize: 12, marginTop: 8 }}>{error}</div>}
      <button
        type="submit"
        disabled={!stripe || saving}
        style={{ width: "100%", background: "#3B6FE0", color: "#FFFFFF", border: "none", padding: 10, borderRadius: 8, fontWeight: 700, cursor: "pointer", marginTop: 10, fontSize: 13 }}
      >
        {saving ? "Processing..." : `Pay $${reservation.price}`}
      </button>
    </form>
  );
}

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
function localDate(ymd) {
  const [y, m, d] = String(ymd || "").split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}
function resDate(r) {
  if (r.booking_type === "long_term" && r.start_date) return localDate(r.start_date);
  if (r.start_time) return new Date(r.start_time);
  return r.created_at ? new Date(r.created_at) : null;
}
const shortDay = (d) => (d ? d.toLocaleDateString([], { month: "short", day: "numeric" }) : "");
function resWhen(r) {
  if (r.booking_type === "long_term" && r.start_date) return `${shortDay(localDate(r.start_date))} → ${shortDay(localDate(r.end_date))}`;
  if (r.start_time) {
    const d = new Date(r.start_time);
    return `${shortDay(d)}, ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${r.hours ? ` · ${r.hours} hr${Number(r.hours) === 1 ? "" : "s"}` : ""}`;
  }
  return "";
}

// Host name for a booking: saved name, or the part of their email before the @, or a friendly fallback.
function hostOf(r, names) {
  if (r && names && names[r.owner_id]) return names[r.owner_id];
  const e = r && r.owner_email ? String(r.owner_email).split("@")[0].replace(/[._-]+/g, " ").trim() : "";
  return e ? e.replace(/\b\w/g, (c) => c.toUpperCase()) : "Park Aura Host";
}

export default function MyReservations({ onBack, onSwitch, onBookAgain }) {
  const [reservations, setReservations] = useState([]);
  const [myReviews, setMyReviews] = useState({});
  const [loading, setLoading] = useState(true);
  const [showPast, setShowPast] = useState(false);
  const hostNames = useNames(reservations.map((x) => x.owner_id));
  const [ratingId, setRatingId] = useState(null);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [payingId, setPayingId] = useState(null);
  const [spaceMap, setSpaceMap] = useState({});
  const [clientSecret, setClientSecret] = useState(null);
  const [loadingPayment, setLoadingPayment] = useState(false);

  async function load() {
    setLoading(true);
    const { data: { user } } = await supabase.auth.getUser();

    const { data: resData, error: resError } = await supabase
      .from("reservations")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });
    if (resError) console.error(resError);
    else {
      setReservations(resData);
      const ids = [...new Set((resData || []).map((x) => x.space_id).filter(Boolean))];
      if (ids.length) {
        const { data: sp } = await supabase.from("spaces").select("id, width, length, photo_url, photo_urls").in("id", ids);
        const m = {};
        (sp || []).forEach((x) => { m[x.id] = x; });
        setSpaceMap(m);
      }
    }

    const { data: reviewData } = await supabase
      .from("reviews")
      .select("*")
      .eq("user_id", user.id);
    const map = {};
    (reviewData || []).forEach((r) => { map[r.space_id] = r; });
    setMyReviews(map);

    setLoading(false);
  }

  useEffect(() => {
    load();
  }, []);

  // Opens the same listing again so the driver can pick a new time. Keeps the same number of hours.
  async function bookAgain(r) {
    const { data: sp } = await supabase.from("spaces").select("*").eq("id", r.space_id).maybeSingle();
    if (!sp) { alert("This listing is no longer available."); return; }
    if (onBookAgain) onBookAgain(sp, r.hours ? Number(r.hours) : null);
  }

  async function handleCancel(id) {
    const confirmed = window.confirm("Cancel this reservation?");
    if (!confirmed) return;
    const { error } = await supabase.from("reservations").delete().eq("id", id);
    if (error) {
      alert("Something went wrong cancelling this reservation.");
      console.error(error);
    } else {
      load();
    }
  }

  async function handleRefund(r) {
    if (!window.confirm("Cancel and get a full refund? You can cancel up to 24 hours before your booking starts.")) return;
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch("https://ppywqlxnjiiufxjhxjah.supabase.co/functions/v1/cancel-booking", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
        body: JSON.stringify({ reservation_id: r.id }),
      });
      const data = await res.json();
      if (data.ok) { alert(data.refunded ? "Cancelled. Your refund is on its way." : "Your booking was cancelled."); load(); }
      else alert("Couldn't cancel: " + (data.error || "Please try again."));
    } catch (e) { alert("Couldn't cancel. Please check your connection and try again."); }
  }

  async function startPayment(reservation) {
    setLoadingPayment(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        "https://ppywqlxnjiiufxjhxjah.supabase.co/functions/v1/create-payment",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ reservation_id: reservation.id }),
        }
      );
      const data = await res.json();
      setLoadingPayment(false);

      if (data.clientSecret) {
        setClientSecret(data.clientSecret);
        setPayingId(reservation.id);
      } else {
        alert("Error from server: " + JSON.stringify(data));
      }
    } catch (err) {
      setLoadingPayment(false);
      alert("Network/JS error: " + err.message);
    }
  }

  function startRating(res) {
    setRatingId(res.id);
    setStars(5);
    setComment("");
  }

  async function submitRating(res) {
    setSaving(true);
    const { data: { user } } = await supabase.auth.getUser();
    const { error } = await supabase.from("reviews").insert({
      space_id: res.space_id,
      user_id: user.id,
      rating: stars,
      comment,
    });
    setSaving(false);
    if (error) {
      alert("Something went wrong saving your review.");
      console.error(error);
    } else {
      setRatingId(null);
      load();
    }
  }

  const STATUS_LABEL = {
    pending: { text: "Waiting For Host Approval", color: "#6D4AE0" },
    confirmed: { text: "Approved — Not Paid Yet", color: "#B45309" },
    declined: { text: "Declined By Host", color: "#D92D20" },
    paid: { text: "Paid", color: "#1E8E3E" },
    cancelled: { text: "Cancelled", color: "#D92D20" },
  };

  return (
    <div style={{ minHeight: "100vh", background: "#0d2c64", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif", display: "flex", justifyContent: "center", padding: 0 }}>
      <div style={{ width: "100%", maxWidth: 380, boxSizing: "border-box", background: "#0d2c64", borderRadius: 24, padding: 20, color: "#FFFFFF" }}>
        <button onClick={onBack} style={{ marginBottom: 16, background: "#3B4F73", border: "none", borderRadius: 6, padding: "5px 10px", minHeight: 44, color: "#FFFFFF", cursor: "pointer" }}>
          ← Back
        </button>
        <h1 style={{ margin: "14px 0 24px", textAlign: "center", fontSize: 28, color: "#FFFFFF", fontWeight: 800, fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", textDecoration: "underline" }}>My Reservations</h1>

        {!loading && reservations.length === 0 && (
          <div style={{ color: "#FFFFFF", fontSize: 14, textAlign: "center", margin: "14px 0 24px" }}>
            You haven't reserved a space yet.
          </div>
        )}

        {!loading && (() => {
          const owe = reservations.filter((x) => x.status === "confirmed" && !x.payment_intent_id).length;
          const upCount = reservations.filter((x) => !(x.status === "cancelled" || x.status === "declined" || bookingEnded(x))).length;
          return (
            <>
              {owe > 0 && <div style={{ background: "#FFD60A", color: "#000000", borderRadius: 20, minHeight: 44, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 15, fontWeight: 800, marginBottom: 12 }}>{owe} {owe === 1 ? "Booking Needs" : "Bookings Need"} Payment</div>}
              {upCount > 0 && <div style={{ color: "#FFD60A", fontWeight: 800, fontSize: 13, letterSpacing: 1, marginBottom: 8 }}>UPCOMING</div>}
            </>
          );
        })()}

        {loading && <div style={{ color: "#FFFFFF", textAlign: "center" }}>Loading...</div>}

        {!loading && (() => {
          const isPast = (x) => x.status === "cancelled" || x.status === "declined" || bookingEnded(x);
          const up = reservations.filter((x) => !isPast(x));
          return showPast ? [...up, ...reservations.filter(isPast)] : up;
        })().map((r) => {
          const myReview = r.space_id ? myReviews[r.space_id] : null;
          const statusInfo = r.status ? STATUS_LABEL[r.status] : null;
          if (r.status === "cancelled" || r.status === "declined" || bookingEnded(r)) {
            return (
              <PastRow key={r.id} photo={spacePhotos(spaceMap[r.space_id])[0]} title={r.space_name} sub={"Host: " + hostOf(r, hostNames)} underline="title" r={r} price={r.price} info={r.status === "paid" || !r.status ? { text: "Paid", color: "#1E8E3E" } : statusInfo}>
              {r.space_id && (r.status === "paid" || !r.status) && bookingEnded(r) && (
                myReview ? (
                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid #EEE", fontSize: 12, color: "#000000", textAlign: "center" }}>
                    You rated this {"⭐".repeat(myReview.rating)}
                    {myReview.comment && <div style={{ marginTop: 2 }}>"{myReview.comment}"</div>}
                  </div>
                ) : ratingId === r.id ? (
                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid #EEE" }}>
                    <div style={{ display: "flex", justifyContent: "center", gap: 4, marginBottom: 8 }}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <span
                          key={n}
                          onClick={() => setStars(n)}
                          style={{ cursor: "pointer", fontSize: 20, color: n <= stars ? "#F5B301" : "#DDD" }}
                        >
                          ★
                        </span>
                      ))}
                    </div>
                    <textarea
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Optional comment..."
                      style={{ textAlign: "center", width: "100%", padding: 8, border: "1px solid #DDD", borderRadius: 6, fontSize: 12, resize: "none", minHeight: 50 }}
                    />
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      <button
                        onClick={() => submitRating(r)}
                        disabled={saving}
                        style={{ flex: 1, background: "#3B6FE0", color: "#FFFFFF", border: "none", padding: 8, minHeight: 44, borderRadius: 20, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
                      >
                        {saving ? "Saving..." : "Submit Rating"}
                      </button>
                      <button
                        onClick={() => setRatingId(null)}
                        style={{ flex: 1, background: "#FFFFFF", color: "#B3261E", border: "2px solid #D92D20", padding: 8, minHeight: 44, borderRadius: 20, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : null
              )}
              {ratingId !== r.id && (
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  {r.space_id && (r.status === "paid" || !r.status) && bookingEnded(r) && !myReview && (
                    <button onClick={() => startRating(r)} style={{ flex: 1, background: "#D1D5DB", color: "#000000", border: "none", minHeight: 44, borderRadius: 10, fontSize: 14, fontWeight: 800, cursor: "pointer" }}>⭐ Rate</button>
                  )}
                  {!!r.space_id && (
                    <button onClick={() => bookAgain(r)} style={{ flex: 1, background: "#16A34A", color: "#FFFFFF", border: "none", minHeight: 44, borderRadius: 10, fontSize: 14, fontWeight: 800, cursor: "pointer" }}>↻ Book Again</button>
                  )}
                </div>
              )}
              </PastRow>
            );
          }

          return (
            <div key={r.id} style={{ background: "#FFFFFF", borderRadius: 12, marginBottom: 12, color: "#000000", overflow: "hidden" }}>
              <PhotoHeader urls={spacePhotos(spaceMap[r.space_id])} info={statusInfo} label={r.space_name} />
              <div style={{ padding: 14 }}>
              <div style={{ textAlign: "center", fontSize: 16, fontWeight: 800, textDecoration: "underline" }}>{r.space_name}</div>
              <div style={{ textAlign: "center", fontSize: 13, fontWeight: 700, marginTop: 4 }}>Host: {hostOf(r, hostNames)}</div>
              <DatesRow r={r} centered />
              <div style={{ display: "flex", gap: 8 }}>
                {r.status === "confirmed" && payingId !== r.id && (
                  <button
                    onClick={() => startPayment(r)}
                    disabled={loadingPayment}
                    style={{ flex: 1, background: "#3B6FE0", color: "#FFFFFF", border: "none", padding: 10, minHeight: 44, borderRadius: 10, fontWeight: 800, fontSize: 15, cursor: "pointer" }}
                  >
                    {loadingPayment ? "Loading..." : "Pay Now"}
                  </button>
                )}
                {r.owner_id && r.space_id && (
                  <MessageThread button spaceId={r.space_id} driverId={r.user_id} recipientId={r.owner_id} recipientEmail={r.owner_email} />
                )}
              </div>

              {payingId === r.id && clientSecret && (
                <Elements stripe={stripePromise} options={{ clientSecret }}>
                  <PayForm reservation={r} onPaid={() => { setPayingId(null); load(); }} />
                </Elements>
              )}

              <div style={{ textAlign: "center" }}>
              {r.status === "paid" && (
                <button
                  onClick={() => handleRefund(r)}
                  style={{ background: "transparent", color: "#B91C1C", border: "none", padding: "0 2px", minHeight: 44, fontSize: 13, fontWeight: 800, textDecoration: "underline", cursor: "pointer" }}
                >
                  Cancel And Refund
                </button>
              )}
              {r.status !== "paid" && r.status !== "cancelled" && r.status !== "declined" && (
                <button
                  onClick={() => handleCancel(r.id)}
                  style={{ background: "transparent", color: "#B91C1C", border: "none", padding: "0 2px", minHeight: 44, fontSize: 13, fontWeight: 800, textDecoration: "underline", cursor: "pointer" }}
                >
                  Cancel Booking
                </button>
              )}
              </div>

              {r.space_id && r.status === "paid" && !myReview && !bookingEnded(r) && (
                <div style={{ marginTop: 10, fontSize: 12, color: "#000000", textAlign: "center" }}>You can rate this space after your booking ends.</div>
              )}

              {r.space_id && (r.status === "paid" || !r.status) && bookingEnded(r) && (
                myReview ? (
                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid #EEE", fontSize: 12, color: "#000000", textAlign: "center" }}>
                    You rated this {"⭐".repeat(myReview.rating)}
                    {myReview.comment && <div style={{ marginTop: 2 }}>"{myReview.comment}"</div>}
                  </div>
                ) : ratingId === r.id ? (
                  <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid #EEE" }}>
                    <div style={{ display: "flex", justifyContent: "center", gap: 4, marginBottom: 8 }}>
                      {[1, 2, 3, 4, 5].map((n) => (
                        <span
                          key={n}
                          onClick={() => setStars(n)}
                          style={{ cursor: "pointer", fontSize: 20, color: n <= stars ? "#F5B301" : "#DDD" }}
                        >
                          ★
                        </span>
                      ))}
                    </div>
                    <textarea
                      value={comment}
                      onChange={(e) => setComment(e.target.value)}
                      placeholder="Optional comment..."
                      style={{ textAlign: "center", width: "100%", padding: 8, border: "1px solid #DDD", borderRadius: 6, fontSize: 12, resize: "none", minHeight: 50 }}
                    />
                    <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                      <button
                        onClick={() => submitRating(r)}
                        disabled={saving}
                        style={{ flex: 1, background: "#3B6FE0", color: "#FFFFFF", border: "none", padding: 8, minHeight: 44, borderRadius: 20, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
                      >
                        {saving ? "Saving..." : "Submit Rating"}
                      </button>
                      <button
                        onClick={() => setRatingId(null)}
                        style={{ flex: 1, background: "#FFFFFF", color: "#B3261E", border: "2px solid #D92D20", padding: 8, minHeight: 44, borderRadius: 20, fontSize: 13, fontWeight: 700, cursor: "pointer" }}
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    onClick={() => startRating(r)}
                    style={{ marginTop: 10, background: "#E8ECFB", color: "#2A4FA0", border: "none", padding: "6px 12px", minHeight: 44, borderRadius: 6, fontSize: 12, cursor: "pointer" }}
                  >
                    Rate This Space
                  </button>
                )
              )}
              </div>
            </div>
          );
        })}

        {!loading && (() => {
          const pastCount = reservations.filter((x) => x.status === "cancelled" || x.status === "declined" || bookingEnded(x)).length;
          return pastCount > 0 && (
            <button type="button" onClick={() => setShowPast(!showPast)} style={{ display: "block", width: "100%", background: "#FFFFFF", border: "none", borderRadius: 22, minHeight: 44, fontSize: 15, fontWeight: 800, color: "#000000", cursor: "pointer", margin: "4px 0 12px" }}>
              {showPast ? "Hide Past Bookings ▴" : `Show Past Bookings (${pastCount}) ▾`}
            </button>
          );
        })()}

        <ChatInbox role="driver" questionsOnly />
      </div>
    </div>
  );
}