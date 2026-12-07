import React from "react";

// Switch between the customer side and the host side of My Dashboard.
export default function DashSwitch({ active, onSwitch }) {
  const items = [["customer", "Customer"], ["host", "Host"]];
  return (
    <div role="tablist" style={{ display: "flex", background: "#1E3A78", borderRadius: 22, padding: 3, margin: "4px 0 14px" }}>
      {items.map(([key, label]) => (
        <button
          key={key}
          role="tab"
          aria-selected={active === key}
          aria-label={`${label} side of My Dashboard`}
          onClick={() => { if (active !== key && onSwitch) onSwitch(key); }}
          style={{ flex: 1, minHeight: 40, border: "none", borderRadius: 19, cursor: "pointer", fontSize: 14, fontWeight: active === key ? 800 : 600, background: active === key ? (key === "host" ? "#FFD60A" : "#3B6FE0") : "transparent", color: active === key ? (key === "host" ? "#000000" : "#FFFFFF") : "#FFFFFF" }}
        >{label}</button>
      ))}
    </div>
  );
}
