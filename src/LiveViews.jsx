// The two live pictures on the owner website: the camera photo with the AI's boxes,
// and the lot drawn from straight above. Both come from the same scan, so the spots always match.
import React, { useLayoutEffect, useRef, useState } from "react";
import { lotDrawing, spotNames } from "./liveLot";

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

// The corner marks around a spot or a car.
const corners = (x, y, r, b, k) => `M${x} ${y + k}V${y}H${x + k}M${r - k} ${y}H${r}V${y + k}M${r} ${b - k}V${b}H${r - k}M${x + k} ${b}H${x}V${b - k}`;
export const MOVING = "#4D94FF";

// plain = a small picture without spot names.
export function CameraPicture({ cam, plain }) {
  const names = spotNames(cam); // open spots carry the same name here and on the diagram
  const view = zoom(cam), smallest = view.split(" ")[2] / 50;
  return (
    <svg className="ow-cam" viewBox={view} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${cam.name} photo with ${cam.preds.filter((p) => p.empty).length} open spots in green`}>
      <defs><filter id="ow-tint"><feColorMatrix values=".30 .35 .10 0 0  .30 .42 .14 0 .02  .34 .48 .22 0 .06  0 0 0 1 0" /></filter></defs>
      <image filter="url(#ow-tint)" href={cam.uri} width={cam.width} height={cam.height} preserveAspectRatio="none" />
      {cam.preds.map((p, i) => {
        const x = p.x - p.w / 2, y = p.y - p.h / 2, r = x + p.w, b = y + p.h, k = Math.min(p.w, p.h) * 0.22;
        const color = p.empty ? "#2BF08A" : "#FF4D5E";
        return (
          <g key={i}>
            <rect x={x} y={y} width={p.w} height={p.h} fill={color} fillOpacity={p.empty ? 0.34 : 0.12} />
            <path d={corners(x, y, r, b, k)} fill="none" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
            {p.empty && !plain && <text x={p.x} y={p.y} dy=".36em" textAnchor="middle" fontSize={Math.max(smallest, Math.min(p.h * 0.5, p.w * 0.4))} fontWeight="700" fill="#fff" stroke="#03130A" strokeWidth="3" paintOrder="stroke" vectorEffect="non-scaling-stroke">{names[i]}</text>}
          </g>
        );
      })}
      {cam.moving?.map(([x, y, r, b], i) => (
        <g key={"m" + i}>
          <rect x={x} y={y} width={r - x} height={b - y} fill={MOVING} fillOpacity=".22" />
          <path d={corners(x, y, r, b, Math.min(r - x, b - y) * 0.22)} fill="none" stroke={MOVING} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
        </g>
      ))}
    </svg>
  );
}

// A car from above. Its drawing is 100 wide and 210 long.
const CAR = {
  body: "M50 3C74 3 88 9 91 26C94 42 93 60 93 80V160C93 180 92 192 86 199C78 206 64 207 50 207C36 207 22 206 14 199C8 192 7 180 7 160V80C7 60 6 42 9 26C12 9 26 3 50 3Z",
  glass: ["M15 70Q50 50 85 70L78 94Q50 84 22 94Z", "M22 166Q50 172 78 166L84 184Q50 194 16 184Z", "M12 80L19 98V160L12 176Z M88 80L81 98V160L88 176Z"],
  front: "M12 18Q15 10 25 9L22 17Q16 19 13 24Z M88 18Q85 10 75 9L78 17Q84 19 87 24Z",
  back: "M10 194H25V200H14Z M90 194H75V200H86Z",
};
const PAINT = { taken: ["#8C9DBC", "#DCE6F7", "#F6F9FF"], moving: ["#1648B8", "#3F86FF", "#8CC0FF"] };
function Car({ wide, kind = "taken", few }) {
  return (
    <g transform={`scale(${wide / 100}) translate(-50 -105)`}>
      {few && <rect x="6" y="12" width="96" height="202" rx="34" fill="#050B1A" opacity=".45" />}
      <rect x="1" y="66" width="98" height="9" rx="4" fill="#5C6E90" />
      <path d={CAR.body} fill={`url(#ow-${kind})`} />
      {CAR.glass.map((d) => <path key={d} d={d} fill="url(#ow-glass)" />)}
      <path d={CAR.front} fill="#FFF6CF" /><path d={CAR.back} fill="#FF4D5E" />
    </g>
  );
}

// The lot from above, the same art on the owner page, the Wall Screen and the lot view: pavement, lanes, painted spots and cars.
export const PAVED = "radial-gradient(circle at 50% 45%, #22345C 0%, #182747 70%, #101C38 100%)";
export function LotArt({ d, pick, onPick, waiting }) {
  const { spots, cars, lines, font } = d, few = spots.length < 150, small = Math.max(7, font * 0.8);
  const place = (s) => `translate(${s.x} ${s.y}) rotate(${s.turn})`;
  return (
    <>
      <defs>
        {Object.entries(PAINT).map(([k, [side, mid, top]]) => <linearGradient key={k} id={"ow-" + k}><stop stopColor={side} /><stop offset=".25" stopColor={mid} /><stop offset=".5" stopColor={top} /><stop offset=".75" stopColor={mid} /><stop offset="1" stopColor={side} /></linearGradient>)}
        <linearGradient id="ow-glass" x2="0" y2="1"><stop stopColor="#28406B" /><stop offset="1" stopColor="#0A1730" /></linearGradient>
        <linearGradient id="ow-free" x2="0" y2="1"><stop stopColor="#4DF5A0" /><stop offset="1" stopColor="#12B862" /></linearGradient>
      </defs>
      {lines.map((l, k) => <polyline key={k} points={l.map((p) => p.x.toFixed(1) + "," + p.y.toFixed(1)).join(" ")} fill="none" stroke="#FFD66B" strokeOpacity=".55" strokeWidth="1.8" strokeDasharray="9 9" />)}
      {spots.map((s) => <path key={s.i} transform={place(s)} d={`M${-s.w * 0.532} ${-s.h / 2}V${s.h / 2}M${s.w * 0.532} ${-s.h / 2}V${s.h / 2}`} stroke="#F2F6FF" strokeOpacity=".9" strokeWidth="1.7" />)}
      {spots.map((s) => {
        const picked = s.i === pick, open = !waiting && (s.empty || picked), tap = open && onPick, w = s.w * 0.92, h = s.h * 0.97, tag = s.name.length * small * 0.64 + small * 0.5;
        return (
          <g key={s.i} className="ow-spot" {...(tap ? { role: "button", tabIndex: 0, "aria-label": "Open Spot " + s.name, "aria-pressed": picked, onClick: () => onPick(s.i), onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(s.i); } }, style: { cursor: "pointer" } } : {})}>
            <title>{s.name + (waiting ? "" : picked ? ", your spot" : s.empty ? ", open" : ", taken")}</title>
            <g transform={place(s)}>
              {open && few && <rect x={-w / 2 - 3} y={-h / 2 - 3} width={w + 6} height={h + 6} rx={w * 0.14} fill={picked ? "#F5B800" : "#2BF08A"} opacity=".2" />}
              <rect x={-w / 2} y={-h / 2} width={w} height={h} rx={w * 0.08} {...(waiting ? { fill: "#64748B" } : picked ? { fill: "#F5B800", stroke: "#FFFFFF", strokeWidth: 1.5 } : s.empty ? { fill: "url(#ow-free)" } : { fill: "#E5384B", fillOpacity: 0.5, stroke: "#FF5A6A", strokeWidth: 1.3 })} />
              {!open && !waiting && <Car wide={s.w * 0.72} few={few} />}
            </g>
            {font > 0 && !open && !waiting && <rect x={s.x - tag / 2} y={s.y - small * 0.68} width={tag} height={small * 1.36} rx={small * 0.3} fill="#0A1838" fillOpacity=".88" />}
            {font > 0 && <text x={s.x} y={s.y} dy=".36em" textAnchor="middle" fontSize={open || waiting ? font : small} fontWeight="800" fill={open ? "#04210F" : "#FFFFFF"}>{s.name}</text>}
          </g>
        );
      })}
      {cars.filter((c) => c.kind === "moving").map((c, i) => (
        <g key={"m" + i} transform={place(c)}>
          <rect x={-c.w / 2 - 4} y={-c.h / 2 - 4} width={c.w + 8} height={c.h + 8} rx={c.w * 0.24} fill={MOVING} opacity=".18" />
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} rx={c.w * 0.18} fill={MOVING} fillOpacity=".22" stroke="#6FAEFF" strokeWidth="2" />
          <Car wide={c.w * 0.8} kind="moving" few={few} />
        </g>
      ))}
    </>
  );
}

// How big an element is on the screen right now.
export function useRoom(first) {
  const box = useRef(null), [room, setRoom] = useState(first);
  useLayoutEffect(() => {
    const look = () => { const e = box.current; if (e?.clientWidth) setRoom((was) => (was.width === e.clientWidth && was.height === e.clientHeight ? was : { width: e.clientWidth, height: e.clientHeight })); };
    look();
    const watch = new ResizeObserver(look);
    if (box.current) watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  return [box, room];
}

// The lot from above. Every spot sits where it is in the photo, with its name, and the rows lean the way they do in the photo.
export function LotDiagram({ cam }) {
  const [box, room] = useRoom({ width: 527, height: 367 });
  const d = lotDrawing(cam, { ...room, cars: true });
  return (
    <svg ref={box} className="ow-diagram" viewBox={`0 0 ${d.width} ${d.height}`} role="img" aria-label={`Lot from above, ${cam.preds.filter((p) => p.empty).length} of ${cam.preds.length} spots open`}>
      <LotArt d={d} />
    </svg>
  );
}
