import React, { useRef, useState } from "react";

// Swipeable photos that fill their box, with dots and arrows when there is more than one.
export default function PhotoCarousel({ urls, label }) {
  const ref = useRef(null);
  const [index, setIndex] = useState(0);
  const list = (urls || []).filter(Boolean);
  if (list.length === 0) return null;
  function go(e, dir) {
    e.stopPropagation();
    const el = ref.current;
    if (el) el.scrollTo({ left: el.clientWidth * (index + dir), behavior: "smooth" });
  }
  const arrow = { position: "absolute", top: "50%", transform: "translateY(-50%)", width: 36, height: 36, minHeight: 36, borderRadius: 18, border: "none", background: "rgba(255,255,255,0.85)", color: "#000000", fontSize: 20, fontWeight: 700, cursor: "pointer", padding: 0 };
  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <div
        ref={ref}
        onScroll={(e) => setIndex(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
        style={{ display: "flex", width: "100%", height: "100%", overflowX: "auto", scrollSnapType: "x mandatory", scrollbarWidth: "none" }}
      >
        {list.map((url, i) => (
          <img key={i} src={url} alt={`${label || "Photo"} ${i + 1} of ${list.length}`} style={{ flex: "0 0 100%", width: "100%", height: "100%", objectFit: "cover", scrollSnapAlign: "start", display: "block" }} />
        ))}
      </div>
      {list.length > 1 && index > 0 && <button aria-label="Previous photo" onClick={(e) => go(e, -1)} style={{ ...arrow, left: 8 }}>‹</button>}
      {list.length > 1 && index < list.length - 1 && <button aria-label="Next photo" onClick={(e) => go(e, 1)} style={{ ...arrow, right: 8 }}>›</button>}
      {list.length > 1 && (
        <div style={{ position: "absolute", bottom: 8, left: 0, right: 0, display: "flex", justifyContent: "center", gap: 6, pointerEvents: "none" }}>
          {list.map((_, i) => (
            <span key={i} style={{ width: 8, height: 8, borderRadius: 4, background: i === index ? "#FFFFFF" : "rgba(255,255,255,0.5)", border: "1px solid rgba(0,0,0,0.25)", display: "inline-block" }} />
          ))}
        </div>
      )}
    </div>
  );
}
