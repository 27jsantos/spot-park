// The two live pictures on the owner website: the camera photo with the AI's boxes,
// and the lot drawn from straight above. Both come from the same scan, so the spots always match.
import React from "react";
import { diagramRows, ROW_LETTERS } from "./liveLot";

// Zoom in on the parking spots instead of the sky. The picture area is twice as wide as it is tall.
function zoom(cam) {
  const { width: W, height: H, preds } = cam;
  const most = Math.min(W, H * 2);
  let w = most, cx = W / 2, cy = H / 2;
  if (preds.length) {
    const x1 = Math.min(...preds.map((p) => p.x - p.w / 2)), x2 = Math.max(...preds.map((p) => p.x + p.w / 2));
    const y1 = Math.min(...preds.map((p) => p.y - p.h / 2)), y2 = Math.max(...preds.map((p) => p.y + p.h / 2));
    w = Math.min(most, Math.max((x2 - x1) * 1.1, (y2 - y1) * 1.8 * 2, W * 0.4));
    cx = (x1 + x2) / 2; cy = (y1 + y2) / 2;
  }
  const h = w / 2, inside = (v, max) => Math.max(0, Math.min(v, max));
  return `${inside(cx - w / 2, W - w)} ${inside(cy - h / 2, H - h)} ${w} ${h}`;
}

export function CameraPicture({ cam }) {
  return (
    <svg className="ow-cam" viewBox={zoom(cam)} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${cam.name} photo with ${cam.preds.filter((p) => p.empty).length} open spots in green`}>
      <defs><filter id="ow-tint"><feColorMatrix values=".30 .35 .10 0 0  .30 .42 .14 0 .02  .34 .48 .22 0 .06  0 0 0 1 0" /></filter></defs>
      <image filter="url(#ow-tint)" href={cam.uri} width={cam.width} height={cam.height} preserveAspectRatio="none" />
      {cam.preds.map((p, i) => {
        const x = p.x - p.w / 2, y = p.y - p.h / 2, r = x + p.w, b = y + p.h, k = Math.min(p.w, p.h) * 0.22;
        const color = p.empty ? "#2BF08A" : "#FF4D5E";
        return (
          <g key={i}>
            <rect x={x} y={y} width={p.w} height={p.h} fill={color} fillOpacity={p.empty ? 0.34 : 0.12} />
            <path d={`M${x} ${y + k}V${y}H${x + k}M${r - k} ${y}H${r}V${y + k}M${r} ${b - k}V${b}H${r - k}M${x + k} ${b}H${x}V${b - k}`} fill="none" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
          </g>
        );
      })}
    </svg>
  );
}

// One parked car seen from above, nose up.
function Car() {
  return (
    <g>
      <path d="M12 21Q12 9 23 9Q34 9 34 21V60Q34 70 23 70Q12 70 12 60Z" fill="url(#ow-body)" stroke="#9DB8EA" strokeWidth=".8" />
      <path d="M10 27h3v5h-3zM33 27h3v5h-3z" fill="#5C7EBE" />
      <path d="M15 29Q23 23 31 29L29 37H17Z" fill="#0B1836" />
      <path d="M17 57H29L31 63Q23 67 15 63Z" fill="#0B1836" />
      <path d="M14.5 34L16 39V54L14.5 59ZM31.5 34L30 39V54L31.5 59Z" fill="#132449" />
      <path d="M14 13.5l4-2.5M32 13.5l-4-2.5" stroke="#F4F8FF" strokeWidth="2" strokeLinecap="round" />
      <path d="M14.5 67.5h4M27.5 67.5h4" stroke="#FF6B79" strokeWidth="1.8" strokeLinecap="round" />
    </g>
  );
}

// Rows run straight across, back of the lot on top (row A). Open spots are green and show their name.
export function LotDiagram({ cam }) {
  const rows = diagramRows(cam);
  const W = 46, H = 78, LANE = 34, SIDE = 34;
  const most = Math.max(1, ...rows.map((r) => r.length));
  const width = most * W + SIDE * 2, height = rows.length * (H + LANE) + 14;
  return (
    <svg className="ow-diagram" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Lot from above, ${cam.preds.filter((p) => p.empty).length} of ${cam.preds.length} spots open`}>
      <defs>
        <linearGradient id="ow-body"><stop stopColor="#5878B4" /><stop offset=".5" stopColor="#8FACE2" /><stop offset="1" stopColor="#5878B4" /></linearGradient>
        <linearGradient id="ow-free" x2="0" y2="1"><stop stopColor="#5BFFAB" /><stop offset="1" stopColor="#17C96C" /></linearGradient>
      </defs>
      <rect width={width} height={height} rx="6" fill="#0D1D40" stroke="#1E3B73" />
      {rows.map((items, r) => {
        const left = (width - items.length * W) / 2, top = 12 + r * (H + LANE);
        const letter = ROW_LETTERS[r] || "Z";
        return (
          <g key={r}>
            <path d={`M14 ${top + H + LANE / 2}H${width - 14}`} stroke="#35569A" strokeWidth="1.5" strokeDasharray="12 10" />
            <g transform={`translate(${left} ${top})`}>
              <text x="-16" y={H / 2 + 6} textAnchor="middle" fontSize="17" fontWeight="700" fill="#5CE1FF">{letter}</text>
              {items.map((it, i) => (
                <g key={it.i} transform={`translate(${i * W} 0)`}>
                  <path d={`M0 ${H}V0H${W}V${H}`} fill="none" stroke="#7FA2E6" strokeWidth="1.5" />
                  {it.empty ? (
                    <g className="ow-spot">
                      <rect className="ow-open" x="5" y="5" width={W - 10} height={H - 9} rx="3" fill="url(#ow-free)" />
                      <text x={W / 2} y={H / 2 + 6} textAnchor="middle" fontSize="15" fontWeight="700" fill="#03130A">{letter + (i + 1)}</text>
                    </g>
                  ) : <g className="ow-spot"><Car /></g>}
                </g>
              ))}
            </g>
          </g>
        );
      })}
    </svg>
  );
}
