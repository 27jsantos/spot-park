import React from "react";

// Switch between the customer side and the host side of My Dashboard.
export default function DashSwitch({ active, onSwitch }) {
  const items = [["customer", "Customer"], ["host", "Host"]];
  return (
    <div role="tablist" style={{ display: "flex", background: "#FFFFFF", borderRadius: 24, padding: 4, margin: "4px 0 14px" }}>
      {items.map(([key, label]) => (
        <button
          key={key}
          role="tab"
          aria-selected={active === key}
          aria-label={`${label} side of My Dashboard`}
          onClick={() => { if (active !== key && onSwitch) onSwitch(key); }}
          style={{ flex: 1, height: 44, padding: 0, border: "none", borderRadius: 22, cursor: "pointer", fontSize: 15, fontWeight: 800, background: active === key ? "#0D2C64" : "#FFFFFF", color: active === key ? "#FFFFFF" : "#000000" }}
        >{label}</button>
      ))}
    </div>
  );
}
