import React, { useState, useEffect } from "react";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import { Elements, PaymentElement, useStripe, useElements } from "@stripe/react-stripe-js";
import { supabase } from "./supabaseClient";
import MessageThread from "./MessageThread";
import { useNames } from "./names";
import { stripePromise } from "./stripeClient";

const FIT_COPY = {
  good: { label: "Good Fit For Your", ring: "#639922", bg: "#EAF3DE", text: "#3B6D11" },
  tight: { label: "Tight Fit For Your", ring: "#EF9F27", bg: "#FAEEDA", text: "#854F0B" },
  bad: { label: "Not Recommended For Your", ring: "#E24B4A", bg: "#FCEBEB", text: "#791F1F" },
};

// White input style used by every date/time box
const dateInputStyle = {
  display: "block",
  width: "100%",
  boxSizing: "border-box",
  padding: 8,
  marginTop: 2,
  border: "1px solid #B4BBC7",
  borderRadius: 8,
  background: "#FFFFFF",
  color: "#1E2233",
  fontSize: 14,
  textAlign: "center",
  textAlignLast: "center",
};

function fitStatus(space, vehicle) {
  const wClear = space.width - vehicle.width;
  const lClear = space.length - vehicle.length;
  if (wClear < 0.5 || lClear < 1) return "bad";
  if (wClear < 1.5 || lClear < 2.5) return "tight";
  return "good";
}

function FitVisual({ space, vehicle, status }) {
  const c = FIT_COPY[status];
  const sw = Number(space.width) || 1;
  const sl = Number(space.length) || 1;
  // One scale for both directions so the space and the car keep their real proportions
  const scale = Math.min(160 / sw, 220 / sl, 160 / vehicle.width, 220 / vehicle.length) ;
  const spaceW = sw * scale;
  const spaceL = sl * scale;
  const vw = vehicle.width * scale;
  const vl = vehicle.length * scale;
  const sx = 90 - spaceW / 2;
  const sy = 120 - spaceL / 2;
  const vx = 90 - vw / 2;
  const vy = 120 - vl / 2;
  const wheelW = Math.max(vw * 0.12, 2);
  const wheelL = Math.max(vl * 0.16, 4);
  return (
    <div style={{ display: "flex", justifyContent: "center", padding: "8px 0" }}>
      <svg width="120" height="160" viewBox="0 0 180 240">
        <rect x={sx} y={sy} width={spaceW} height={spaceL} rx="4" fill="none" stroke="#3B4F73" strokeWidth="2" strokeDasharray="6 5" />
        <rect x={vx - wheelW / 2} y={vy + vl * 0.14} width={wheelW} height={wheelL} rx="2" fill="#1E2233" />
        <rect x={vx + vw - wheelW / 2} y={vy + vl * 0.14} width={wheelW} height={wheelL} rx="2" fill="#1E2233" />
        <rect x={vx - wheelW / 2} y={vy + vl * 0.7} width={wheelW} height={wheelL} rx="2" fill="#1E2233" />
        <rect x={vx + vw - wheelW / 2} y={vy + vl * 0.7} width={wheelW} height={wheelL} rx="2" fill="#1E2233" />
        <rect x={vx} y={vy} width={vw} height={vl} rx={Math.min(vw, vl) / 3} fill={c.ring} opacity="0.95" />
        <rect x={vx + vw * 0.12} y={vy + vl * 0.2} width={vw * 0.76} height={vl * 0.18} rx="3" fill="#FFFFFF" opacity="0.55" />
        <rect x={vx + vw * 0.12} y={vy + vl * 0.72} width={vw * 0.76} height={vl * 0.12} rx="3" fill="#FFFFFF" opacity="0.35" />
      </svg>
    </div>
  );
}

function PhotoGallery({ space }) {
  const photos = space.photo_urls && space.photo_urls.length > 0 ? space.photo_urls : (space.photo_url ? [space.photo_url] : []);
  const [index, setIndex] = useState(0);

  if (photos.length === 0) {
    return (
      <div style={{ height: 190, background: "#3B4F73", display: "flex", alignItems: "center", justifyContent: "center", color: "#FFFFFF", fontSize: 14 }}>
        Photo Coming Soon
      </div>
    );
  }

  return (
    <div style={{ position: "relative" }}>
      <img src={photos[index]} alt={space.name} style={{ width: "100%", aspectRatio: "4 / 3", objectFit: "contain", background: "#1E3A78", display: "block" }} />
      {photos.length > 1 && (
        <>
          <button onClick={() => setIndex((index - 1 + photos.length) % photos.length)} style={{ position: "absolute", left: 8, top: "50%", transform: "translateY(-50%)", background: "rgba(0,0,0,0.5)", color: "#FFFFFF", border: "none", borderRadius: "50%", width: 28, height: 28, cursor: "pointer" }}>‹</button>
          <button onClick={() => setIndex((index + 1) % photos.length)} style={{ position: "absolute", right: 8, top: "50%", transform: "translateY(-50%)", background: "rgba(0,0,0,0.5)", color: "#FFFFFF", border: "none", borderRadius: "50%", width: 28, height: 28, cursor: "pointer" }}>›</button>
          <div style={{ position: "absolute", bottom: 8, left: "50%", transform: "translateX(-50%)", display: "flex", gap: 5 }}>
            {photos.map((_, i) => (
              <div key={i} style={{ width: 6, height: 6, borderRadius: "50%", background: i === index ? "#FFFFFF" : "rgba(255,255,255,0.5)" }} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}

// Open hours as minutes after midnight, from text like "5 PM – 11 PM" or "1pm-6pm".
// Returns null when the space is open all day or the text can't be read.
function openWindow(text) {
  const v = String(text || "");
  if (/24/.test(v)) return null;
  const m = v.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:[–\-]|to)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
  if (!m) return null;
  const mins = (h, mm, ap) => ((Number(h) % 12) + (ap.toLowerCase() === "pm" ? 12 : 0)) * 60 + Number(mm || 0);
  let openAp = m[3] || m[6];
  if (!m[3] && /pm/i.test(openAp) && (Number(m[1]) % 12) > (Number(m[4]) % 12)) openAp = "am"; // "11-3pm"
  const open = mins(m[1], m[2], openAp);
  let close = mins(m[4], m[5], m[6]);
  if (close === open) return null;
  if (close < open) close += 1440; // overnight, like 10 PM – 6 AM
  return { open, close };
}

function fitsHours(win, start, hours) {
  if (!win) return true;
  let s = start.getHours() * 60 + start.getMinutes();
  if (s < win.open) s += 1440;
  return s >= win.open && s + hours * 60 <= win.close;
}

function CheckoutForm({ total, onSuccess }) {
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

    setSaving(false);
    if (stripeError) {
      setError(stripeError.message);
      return;
    }

    // Stripe confirms the payment to our server, which creates the reservation
    onSuccess();
  }

  return (
    <form onSubmit={handlePay} style={{ marginTop: 12 }}>
      <PaymentElement />
      {error && <div style={{ color: "#a33030", fontSize: 14, marginTop: 8 }}>{error}</div>}
      <button
        type="submit"
        disabled={!stripe || saving}
        style={{ width: "100%", background: "#3B6FE0", color: "#FFFFFF", border: "none", padding: 12, borderRadius: 8, fontWeight: 700, cursor: "pointer", marginTop: 12 }}
      >
        {saving ? "Processing..." : `Pay $${total.toFixed(2)}`}
      </button>
    </form>
  );
}

// The date as picked on this device. toISOString() can give the day before or after.
function localYmd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Counts the picked dates themselves, first and last day included, the same way the database does.
// (Clock times would add a day when the clocks change in the fall.)
function countDays(start, end) {
  const day = (d) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
  return Math.max(1, day(end) - day(start) + 1);
}

function LongTermRequest({ space, onSubmitted }) {
  const [startDate, setStartDate] = useState(null);
  const [endDate, setEndDate] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const days = startDate && endDate ? countDays(startDate, endDate) : 0;
  const total = days * (space.daily_price || 0);

  async function handleRequest() {
    if (!startDate || !endDate) {
      setError("Please select both a start and end date.");
      return;
    }
    setSaving(true);
    setError("");

    const { data: { user } } = await supabase.auth.getUser();
    const { error: dbError } = await supabase.from("reservations").insert({
      user_id: user.id,
      user_email: user.email,
      space_id: space.id,
      space_name: space.name,
      price: total,
      start_date: localYmd(startDate),
      end_date: localYmd(endDate),
      booking_type: "long_term",
      status: "pending",
      owner_id: space.owner_id,
    });

    setSaving(false);
    if (dbError) {
      setError("Something went wrong sending your request.");
      console.error(dbError);
    } else {
      if (space.owner_id) {
        supabase.auth.getSession().then(({ data: { session } }) => {
          fetch("https://ppywqlxnjiiufxjhxjah.supabase.co/functions/v1/send-notification", {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${session.access_token}` },
            body: JSON.stringify({
              user_id: space.owner_id,
              subject: "New long-term request on Park Aura",
              message: `Someone requested a long-term stay at "${space.name}". Log in to Park Aura and open My Dashboard, switch to Host, and approve or decline.`,
            }),
          }).catch(() => {});
        });
      }
      onSubmitted();
    }
  }

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        <div style={{ flex: 1 }}>
          <label style={{ fontSize: 14, fontWeight: 700, color: "#000000" }}>Start Date</label>
          <DatePicker
            withPortal
            selected={startDate}
            onChange={(d) => { setStartDate(d); if (d && endDate && d > endDate) setEndDate(d); }}
            selectsStart
            startDate={startDate}
            endDate={endDate}
            minDate={new Date()}
            placeholderText="Select"
            customInput={<input style={dateInputStyle} />}
          />
        </div>
        <div style={{ flex: 1 }}>
          <label style={{ fontSize: 14, fontWeight: 700, color: "#000000" }}>End Date</label>
          <DatePicker
            withPortal
            selected={endDate}
            onChange={setEndDate}
            selectsEnd
            startDate={startDate}
            endDate={endDate}
            minDate={startDate || new Date()}
            placeholderText="Select"
            customInput={<input style={dateInputStyle} />}
          />
        </div>
      </div>

      {days > 0 && (
        <div style={{ fontSize: 14, color: "#1E2233", marginTop: 10, marginBottom: 14 }}>
          {days} day{days === 1 ? "" : "s"} × ${space.daily_price}/day = <strong>${total.toFixed(2)}</strong>
        </div>
      )}

      {error && <div style={{ color: "#a33030", fontSize: 14, marginBottom: 8 }}>{error}</div>}

      <button
        onClick={handleRequest}
        disabled={saving}
        style={{ width: "100%", background: "#3B6FE0", color: "#FFFFFF", border: "none", padding: 12, borderRadius: 8, fontWeight: 700, cursor: "pointer" }}
      >
        {saving ? "Sending..." : "Send Request To Host"}
      </button>
    </div>
  );
}

export default function SpaceDetail({ space, vehicle, onBack, ratingInfo, prefillHours, jumpToBook }) {
  useEffect(() => {
    if (!jumpToBook) return;
    const t = setTimeout(() => { const el = document.getElementById("book-box"); if (el) el.scrollIntoView({ behavior: "smooth", block: "center" }); }, 400);
    return () => clearTimeout(t);
  }, [jumpToBook]);
  const hostNames = useNames([space.owner_id]);
  const hostName = hostNames[space.owner_id] || ((e) => { const n = String(e || "").split("@")[0].replace(/[._-]+/g, " ").trim(); return n ? n.replace(/\b\w/g, (c) => c.toUpperCase()) : ""; })(space.owner_email) || "";
  const [reserved, setReserved] = useState(false);
  const [requested, setRequested] = useState(false);
  const [paying, setPaying] = useState(false);
  const hourlyOn = space.allow_hourly !== false;
  const longOn = !!space.daily_price && space.allow_long_term !== false;
  const [mode, setMode] = useState(space.allow_hourly === false ? "long_term" : "hourly");
  const [clientSecret, setClientSecret] = useState(null);
  const [loadingPayment, setLoadingPayment] = useState(false);
  const [startTime, setStartTime] = useState(null);
  const [hours, setHours] = useState(prefillHours ? Math.min(24, Math.max(1, prefillHours)) : 1);
  const [timeError, setTimeError] = useState("");
  const [isOwn, setIsOwn] = useState(false);
  const [myUserId, setMyUserId] = useState(null);
  const [showChat, setShowChat] = useState(false);
  async function handleReport() {
    const reason = window.prompt("Report this listing. What's wrong? (Fake or misleading, Unsafe or illegal, Inappropriate content, Other)");
    if (!reason) return;
    const { error } = await supabase.from("reports").insert({ space_id: String(space.id), reported_user_id: space.owner_id || null, reason: reason.slice(0, 500) });
    alert(error ? "Couldn't send report. Please try again." : "Thank you. We got your report and will look into it.");
  }
  async function handleBlock() {
    if (!window.confirm("Block this host? You won't see their spaces anymore.")) return;
    const { error } = await supabase.from("blocks").insert({ blocked_id: space.owner_id });
    if (error) alert("Couldn't block. Please try again.");
    else { alert("Blocked. You won't see this host's spaces."); onBack(); }
  }
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      if (data && data.user) setMyUserId(data.user.id);
      if (data && data.user && space.owner_id && data.user.id === space.owner_id) setIsOwn(true);
    });
  }, [space.id]);
  const status = fitStatus(space, vehicle);
  const c = FIT_COPY[status];

  const total = Number(space.price) * hours;

  async function startPayment() {
    if (!startTime) {
      setTimeError("Please pick a start time.");
      return;
    }
    if (startTime < new Date()) {
      setTimeError("Start time must be in the future.");
      return;
    }
    if (!fitsHours(openWindow(space.hours), startTime, hours)) {
      setTimeError(`This space is open ${space.hours}. Pick a start time and length that fit inside those hours.`);
      return;
    }
    setTimeError("");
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
          body: JSON.stringify({
            space_id: space.id,
            hours,
            start_time: startTime.toISOString(),
          }),
        }
      );
      const data = await res.json();
      setLoadingPayment(false);

      if (data.clientSecret) {
        setClientSecret(data.clientSecret);
        setPaying(true);
      } else {
        alert("Error from server: " + JSON.stringify(data));
      }
    } catch (err) {
      setLoadingPayment(false);
      alert("Network/JS error: " + err.message);
    }
  }

  return (
    <div style={{ minHeight: "100vh", background: "#0d2c64", fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif", display: "flex", justifyContent: "center", padding: 0 }}>
      <style>{".react-datepicker-wrapper{width:100%;display:block}"}</style>
      <div style={{ width: "100%", maxWidth: 380, boxSizing: "border-box", background: "#0d2c64", borderRadius: 24, overflow: "hidden", height: "fit-content" }}>

        <div style={{ padding: "10px 16px 10px" }}>
          <button onClick={onBack} aria-label="Go back" style={{ background: "#3B4F73", border: "none", borderRadius: 8, padding: "0 14px", height: 44, fontSize: 14, color: "#FFFFFF", cursor: "pointer", position: "relative" }}>
            <span style={{ position: "absolute", inset: "-7px -8px" }} aria-hidden="true" />
            ← Back
          </button>
        </div>

        <PhotoGallery space={space} />

        <div style={{ padding: 16, color: "#FFFFFF" }}>
          <h1 style={{ fontSize: 28, margin: "0 0 4px", fontWeight: 800, color: "#FFFFFF", textAlign: "center", fontFamily: "'Playfair Display', serif", WebkitTextStroke: "0.5px currentColor", textDecoration: "underline" }}>{space.name}</h1>
          <div style={{ fontSize: 14, color: "#FFFFFF", marginBottom: 12, textAlign: "center" }}>
            {space.distance != null ? `${space.distance} mi away · ` : ""}⭐ {ratingInfo ? `${ratingInfo.avg} (${ratingInfo.count} review${ratingInfo.count === 1 ? "" : "s"})` : "No Ratings Yet"}
          </div>

          {!isOwn && !!space.owner_id && (
          <div style={{ display: "flex", gap: 8, margin: "12px 0" }}>
            {[
              ["⚑ Report", handleReport, !isOwn && !!space.owner_id],
              ["⊘ Block", handleBlock, !isOwn && !!space.owner_id],
            ].filter((b) => b[2]).map((b) => (
              <button key={b[0]} onClick={b[1]} style={{ flex: 1, minHeight: 44, border: "none", borderRadius: 10, background: "#FFFFFF", color: "#1E2233", fontWeight: 800, fontSize: 14, cursor: "pointer" }}>{b[0]}</button>
            ))}
          </div>
          )}

          {!isOwn && !!space.owner_id && (
            <div style={{ background: "#FFFFFF", borderRadius: 12, padding: 12, marginBottom: 12, color: "#000000", textAlign: "center" }}>
              <div style={{ fontSize: 14, fontWeight: 700 }}>Hosted By</div>
              <div style={{ fontSize: 16, fontWeight: 800 }}>{hostName || "Park Aura Host"}</div>
            </div>
          )}
          {!isOwn && !!space.owner_id && !!myUserId && (
            <div style={{ marginBottom: 12 }}>
              <button onClick={() => setShowChat(true)} style={{ display: "block", width: "100%", minHeight: 44, border: "none", borderRadius: 10, background: "#FFD60A", color: "#000000", fontWeight: 800, fontSize: 14, cursor: "pointer" }}>{`💬 Message ${hostName || "Host"}`}</button>
              {showChat && (
                <MessageThread startOpen spaceId={space.id} driverId={myUserId} recipientId={space.owner_id} recipientEmail={space.owner_email} onClose={() => setShowChat(false)} />
              )}
            </div>
          )}

          <div style={{ background: "#FFFFFF", borderRadius: 16, padding: "4px 14px 12px", textAlign: "center" }}>
            <div style={{ display: "inline-flex", alignItems: "center", background: c.bg, color: c.text, fontSize: 14, fontWeight: 700, padding: "4px 10px", borderRadius: 20, marginTop: 12 }}>
              {c.label} {vehicle.label}
            </div>
            <FitVisual space={space} vehicle={vehicle} status={status} />
            <div style={{ display: "flex", justifyContent: "center", gap: 10, fontSize: 14, color: "#000000" }}>
              <span style={{ background: "#D9DCE3", borderRadius: 16, padding: "6px 14px", fontSize: 14, fontWeight: 600 }}>{space.width}' Wide</span>
              <span style={{ background: "#D9DCE3", borderRadius: 16, padding: "6px 14px", fontSize: 14, fontWeight: 600 }}>{space.length}' Deep</span>
            </div>
          </div>

          <div style={{ margin: "12px 0", display: "flex", justifyContent: "center" }}>
            <span style={{ background: "#D9DCE3", color: "#000000", borderRadius: 16, padding: "6px 14px", fontSize: 14, fontWeight: 600 }}>Available: {space.hours}</span>
          </div>

          <a
            href={space.latitude && space.longitude ? (/iPhone|iPad|iPod|Macintosh/.test(navigator.userAgent) ? "https://maps.apple.com/?dirflg=d&daddr=" : "https://www.google.com/maps/dir/?api=1&destination=") + space.latitude + "," + space.longitude : "#"}
            onClick={(e) => { if (!space.latitude || !space.longitude) { e.preventDefault(); alert("This listing doesn't have a map location yet. The host can relist it and pick the address from the suggestions."); } }}
            target="_blank"
            rel="noreferrer"
            style={{ display: "block", background: "#B45309", color: "#FFFFFF", fontWeight: 800, fontSize: 14, borderRadius: 12, padding: "14px 0", textAlign: "center", textDecoration: "none", marginTop: 0, marginBottom: 12, minHeight: 44, boxSizing: "border-box" }}
          >
            🧭 Directions
          </a>

          {!isOwn && !reserved && !requested && hourlyOn && longOn && (
            <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
              <button
                onClick={() => setMode("hourly")}
                style={{ flex: 1, background: mode === "hourly" ? "#3B6FE0" : "#FFFFFF", color: mode === "hourly" ? "#FFFFFF" : "#1E2233", border: "1px solid #3B4F73", padding: 8, minHeight: 44, borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: "pointer" }}
              >
                Hourly
              </button>
              {space.daily_price && (
                <button
                  onClick={() => setMode("long_term")}
                  style={{ flex: 1, background: mode === "long_term" ? "#3B6FE0" : "#FFFFFF", color: mode === "long_term" ? "#FFFFFF" : "#1E2233", border: "1px solid #3B4F73", padding: 8, minHeight: 44, borderRadius: 8, fontSize: 14, fontWeight: 700, cursor: "pointer" }}
                >
                  Long-term
                </button>
              )}
            </div>
          )}

          {isOwn && (
            <div style={{ background: "#FFFFFF", borderRadius: 14, padding: 14, color: "#000000", fontWeight: 800, fontSize: 14, textAlign: "center" }}>
              This is your own listing. You can't book it. Manage it from your Host Dashboard.
            </div>
          )}
          {!isOwn && (
          <div id="book-box" style={{ background: "#FFFFFF", borderRadius: 14, padding: 14, textAlign: "center" }}>
            {!isOwn && mode === "hourly" && hourlyOn && !paying && !reserved && !requested && (
              <div>
                <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                  <div style={{ flex: 2 }}>
                    <label style={{ fontSize: 14, fontWeight: 700, color: "#000000" }}>Start Time</label>
                    <DatePicker
                      withPortal
                      selected={startTime}
                      onChange={setStartTime}
                      showTimeSelect
                      timeIntervals={30}
                      dateFormat="MMM d, h:mm aa"
                      minDate={new Date()}
                      placeholderText="Select"
                      customInput={<input style={dateInputStyle} />}
                    />
                  </div>
                  <div style={{ flex: 1 }}>
                    <label style={{ fontSize: 14, fontWeight: 700, color: "#000000" }}>Hours</label>
                    <select
                      value={hours}
                      onChange={(e) => setHours(Number(e.target.value))}
                      style={{ ...dateInputStyle, height: 34 }}
                    >
                      {Array.from({ length: 24 }, (_, i) => i + 1).map((n) => (
                        <option key={n} value={n}>{n}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div style={{ fontSize: 14, color: "#1E2233", marginTop: 10, marginBottom: 14 }}>
                  {hours} hour{hours === 1 ? "" : "s"} × ${space.price}/hr = <strong>${total.toFixed(2)}</strong>
                </div>

                {timeError && <div style={{ color: "#a33030", fontSize: 14, marginBottom: 8 }}>{timeError}</div>}

                <button
                  onClick={startPayment}
                  disabled={loadingPayment}
                  style={{ width: "100%", background: "#3B6FE0", color: "#FFFFFF", border: "none", padding: "10px 20px", borderRadius: 8, fontWeight: 700, cursor: "pointer" }}
                >
                  {loadingPayment ? "Loading..." : "Reserve"}
                </button>
              </div>
            )}

            {mode === "hourly" && paying && clientSecret && (
              <Elements stripe={stripePromise} options={{ clientSecret }}>
                <CheckoutForm
                  total={total}
                  onSuccess={() => { setPaying(false); setReserved(true); }}
                />
              </Elements>
            )}

            {!isOwn && mode === "long_term" && longOn && !requested && !reserved && (
              <>
                <div style={{ color: "#1E2233", fontWeight: 700, marginBottom: 4 }}>${space.daily_price}/day</div>
                <LongTermRequest space={space} onSubmitted={() => setRequested(true)} />
              </>
            )}

            {requested && (
              <div style={{ textAlign: "center", color: "#854F0B", fontWeight: 700 }}>
                Request sent — waiting on the host to approve
              </div>
            )}

            {reserved && (
              <div style={{ textAlign: "center", color: "#3B6D11", fontWeight: 700 }}>
                Payment Successful — Reserved ✓
                <div style={{ fontSize: 14, fontWeight: 400, marginTop: 4 }}>
                  It may take a few seconds to show in My Reservations.
                </div>
              </div>
            )}
          </div>
          )}
        </div>
      </div>
    </div>
  );
}
