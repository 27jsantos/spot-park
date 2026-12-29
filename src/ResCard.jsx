import { Children } from "react";
import PhotoCarousel from "./PhotoCarousel";
// Shared booking card parts: status bar, START / END date boxes, price + length.
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
function localDate(ymd) {
  const [y, m, d] = String(ymd || "").split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}
export function isHourly(r) {
  return !(r.booking_type === "long_term" && r.start_date);
}
export function resStart(r) {
  if (!isHourly(r)) return localDate(r.start_date);
  if (r.start_time) return new Date(r.start_time);
  return r.created_at ? new Date(r.created_at) : null;
}
export function resEnd(r) {
  if (!isHourly(r)) return localDate(r.end_date);
  if (r.start_time && r.hours) return new Date(new Date(r.start_time).getTime() + Number(r.hours) * 3600000);
  return null;
}
export function resLength(r) {
  if (!isHourly(r) && r.end_date) {
    const n = Math.round((localDate(r.end_date) - localDate(r.start_date)) / 86400000) + 1; // the last day counts too, same as the price
    return n > 0 ? `${n} Day${n === 1 ? "" : "s"}` : "";
  }
  if (r.hours) return `${r.hours} Hour${Number(r.hours) === 1 ? "" : "s"}`;
  return "";
}
function hourLabel(d) {
  let h = d.getHours();
  const ap = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  const m = d.getMinutes();
  return m ? `${h}:${String(m).padStart(2, "0")} ${ap}` : `${h} ${ap}`;
}

export function DateTile({ d, label }) {
  return (
    <div style={{ textAlign: "center", flex: "none" }}>
      <div aria-label={d ? `${label || "Date"} ${d.toDateString()}` : "No date"} style={{ width: 60, height: 62, borderRadius: 12, background: "#0D2C64", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: 12, fontWeight: 800, color: "#FFFFFF" }}>{d ? MONTHS[d.getMonth()] : "—"}</span>
        <span style={{ fontSize: 24, fontWeight: 900, color: "#FFD60A", lineHeight: 1.1 }}>{d ? d.getDate() : ""}</span>
      </div>
      {!!label && <div style={{ fontSize: 10, fontWeight: 800, color: "#0D2C64", marginTop: 4 }}>{label}</div>}
    </div>
  );
}

export function hourlyWhen(r) {
  const d = resStart(r);
  if (!d) return "";
  const day = d.toLocaleDateString([], { month: "short", day: "numeric" });
  const t = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return `${day}, ${t}${r.hours ? ` · ${r.hours} hr${Number(r.hours) === 1 ? "" : "s"}` : ""}`;
}

export function StatusBar({ info }) {
  if (!info) return null;
  return (
    <div style={{ background: info.color, color: "#FFFFFF", padding: "8px 12px", fontSize: 13, fontWeight: 800, textAlign: "center", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{info.text}</div>
  );
}

export function spacePhotos(space) {
  if (!space) return [];
  if (space.photo_urls && space.photo_urls.length > 0) return space.photo_urls;
  return space.photo_url ? [space.photo_url] : [];
}

// Same photo style as the listing cards (4:3, rounded, swipe through photos), with the status label on top.
export function PhotoHeader({ urls, info, label }) {
  if (!urls || urls.length === 0) return <StatusBar info={info} />;
  return (
    <div style={{ position: "relative", margin: "14px 14px 0", aspectRatio: "4 / 3", borderRadius: 8, overflow: "hidden", background: "#C9D6EE" }}>
      <PhotoCarousel urls={urls} label={label ? "Photo of " + label : "Space photo"} />
      {!!info && (
        <span style={{ position: "absolute", top: 10, left: "50%", transform: "translateX(-50%)", maxWidth: "90%", color: "#FFFFFF", fontSize: 12, fontWeight: 800, background: info.color, borderRadius: 10, padding: "6px 10px", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", boxShadow: "0 2px 6px rgba(0,0,0,0.3)", pointerEvents: "none" }}>{info.text}</span>
      )}
    </div>
  );
}

// centered: the date, time and length sit in the middle of the card with the price under them (My Reservations).
export function DatesRow({ r, centered }) {
  if (isHourly(r)) {
    const d = resStart(r);
    const bub = { background: "#EEF2F7", borderRadius: 10, padding: "8px 10px", fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", textAlign: "center" };
    return (
      <div style={{ display: "flex", flexDirection: centered ? "column" : "row", alignItems: "center", gap: centered ? 10 : 8, margin: "12px 0", color: "#000000" }}>
        <div style={centered ? { display: "flex", flexWrap: "wrap", justifyContent: "center", gap: 6 } : { flex: 1, minWidth: 0, display: "flex", gap: 6 }}>
          {d && <span style={bub}>{d.toLocaleDateString([], { month: "short", day: "numeric" })}</span>}
          {d && <span style={bub}>{d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</span>}
          {!!resLength(r) && <span style={bub}>{resLength(r)}</span>}
        </div>
        <span style={{ fontSize: 16, fontWeight: 800 }}>${r.price}</span>
      </div>
    );
  }
  const len = resLength(r);
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 8, margin: "12px 0" }}>
      <DateTile d={resStart(r)} label="START" />
      <div style={{ flex: 1, textAlign: "center", paddingTop: 10, color: "#000000" }}>
        <div style={{ fontSize: 20, fontWeight: 800 }}>${r.price}</div>
        {!!len && <div style={{ fontSize: 12, fontWeight: 700, marginTop: 2 }}>{len}</div>}
      </div>
      <DateTile d={resEnd(r)} label="END" />
    </div>
  );
}

export function pastLine(r) {
  const d = resStart(r);
  if (!d) return "";
  const day = d.toLocaleDateString([], { month: "short", day: "numeric" });
  if (!isHourly(r)) {
    const e = resEnd(r);
    return `${day}${e ? " → " + e.toLocaleDateString([], { month: "short", day: "numeric" }) : ""}${resLength(r) ? " · " + resLength(r) : ""}`;
  }
  return `${day} · ${d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${resLength(r) ? " · " + resLength(r) : ""}`;
}

export function whenText(r) {
  const d = resStart(r);
  if (!d) return "";
  if (!isHourly(r)) {
    const e = resEnd(r);
    return `${d.toLocaleDateString([], { month: "short", day: "numeric" })}${e ? " → " + e.toLocaleDateString([], { month: "short", day: "numeric" }) : ""}`;
  }
  return hourlyWhen(r);
}

export function pastBubbles(r) {
  const d = resStart(r);
  if (!d) return [];
  const day = d.toLocaleDateString([], { month: "short", day: "numeric" });
  if (!isHourly(r)) {
    const e = resEnd(r);
    const eDay = e ? e.toLocaleDateString([], { month: "short", day: "numeric" }) : "";
    return [day + (eDay && eDay !== day ? " → " + eDay : ""), resLength(r)].filter(Boolean);
  }
  return [day, d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), resLength(r)].filter(Boolean);
}

// Short card for bookings that already happened: colored stripe (green paid, red cancelled), small photo,
// centered name lines, the date / time / length in grey bubbles, and the price + status.
export function PastRow({ photo, title, sub, underline, r, price, info, children }) {
  const col = info ? info.color : "#6B7280";
  return (
    <div style={{ background: "#FFFFFF", borderRadius: 12, marginBottom: 10, borderLeft: `8px solid ${col}`, color: "#000000", overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "stretch" }}>
        <div style={{ flex: "none", padding: 8, display: "flex", alignItems: "center" }}>{photo ? <img src={photo} alt={"Photo of " + title} style={{ width: 110, height: 116, borderRadius: 10, objectFit: "cover", display: "block" }} /> : <div style={{ width: 110, height: 116, borderRadius: 10, background: "#C9D6EE" }} />}</div>
        <div style={{ flex: 1, minWidth: 0, textAlign: "center", padding: "10px 8px 10px 2px" }}>
          <div style={{ fontSize: 15, fontWeight: 800, lineHeight: 1.25, textDecoration: underline === "title" ? "underline" : "none" }}>{title}</div>
          {!!sub && <div style={{ fontSize: 13, fontWeight: 700, marginTop: 6, textDecoration: underline === "sub" ? "underline" : "none" }}>{sub}</div>}
          <div style={{ marginTop: 6, fontSize: 16, fontWeight: 800 }}>${price}{!!info && <span style={{ fontSize: 13, color: col, marginLeft: 6 }}>{info.text}</span>}</div>
          <div style={{ display: "flex", justifyContent: "center", flexWrap: "nowrap", gap: 4, marginTop: 6 }}>
            {pastBubbles(r).map((t, i) => (
              <span key={i} style={{ background: "#EEF2F7", borderRadius: 8, padding: "5px 6px", fontSize: 11.5, fontWeight: 700, whiteSpace: "nowrap" }}>{t}</span>
            ))}
          </div>
        </div>
      </div>
      {Children.toArray(children).length > 0 && <div style={{ padding: "0 10px 10px" }}>{children}</div>}
    </div>
  );
}
