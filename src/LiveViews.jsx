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

// Rows run straight across, back of the lot on top (row A). Open spots are green and show their name.
export function LotDiagram({ cam }) {
  const rows = diagramRows(cam);
  const W = 46, H = 78, LANE = 30, SIDE = 34;
  const most = Math.max(1, ...rows.map((r) => r.length));
  const width = most * W + SIDE * 2, height = rows.length * (H + LANE) - LANE + 24;
  return (
    <svg className="ow-diagram" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Lot from above, ${cam.preds.filter((p) => p.empty).length} of ${cam.preds.length} spots open`}>
      {rows.map((items, r) => {
        const left = (width - items.length * W) / 2, top = 12 + r * (H + LANE);
        const letter = ROW_LETTERS[r] || "Z";
        return (
          <g key={r} transform={`translate(${left} ${top})`}>
            <text x="-16" y={H / 2 + 6} textAnchor="middle" fontSize="17" fontWeight="700" fill="#5CE1FF">{letter}</text>
            {items.map((it, i) => (
              <g key={it.i} transform={`translate(${i * W} 0)`}>
                <path d={`M0 ${H}V0H${W}V${H}`} fill="none" stroke="#4F7FD6" strokeWidth="1.5" />
                {it.empty ? (
                  <>
                    <rect className="ow-open" x="5" y="5" width={W - 10} height={H - 9} rx="3" fill="#2BF08A" />
                    <text x={W / 2} y={H / 2 + 6} textAnchor="middle" fontSize="15" fontWeight="700" fill="#03130A">{letter + (i + 1)}</text>
                  </>
                ) : (
                  <>
                    <rect x="9" y="9" width={W - 18} height={H - 17} rx="8" fill="#6C8CC8" />
                    <rect x="13" y="24" width={W - 26} height="12" rx="3" fill="#14284C" />
                    <rect x="13" y={H - 25} width={W - 26} height="8" rx="3" fill="#14284C" />
                  </>
                )}
              </g>
            ))}
          </g>
        );
      })}
    </svg>
  );
}
