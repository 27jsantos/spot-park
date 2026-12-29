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
  const { width, height, spots, cars, font } = lotDrawing(cam, { ...room, cars: true });
  const place = (s) => `translate(${s.x} ${s.y}) rotate(${s.turn})`;
  return (
    <svg ref={box} className="ow-diagram" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`Lot from above, ${cam.preds.filter((p) => p.empty).length} of ${cam.preds.length} spots open`}>
      <defs>
        <linearGradient id="ow-body"><stop stopColor="#5878B4" /><stop offset=".5" stopColor="#8FACE2" /><stop offset="1" stopColor="#5878B4" /></linearGradient>
      </defs>
      {spots.map((s) => (
        <g key={s.name} className="ow-spot">
          <title>{s.name + (s.empty ? ", open" : ", taken")}</title>
          <g transform={place(s)}>
            <rect className={s.empty && spots.length < 150 ? "ow-open" : undefined} x={-s.w / 2} y={-s.h / 2} width={s.w} height={s.h} rx={s.w * 0.07} fill={s.empty ? "#22D97C" : "#5A1F33"} stroke={s.empty ? "#A9FFD2" : "#FF4D5E"} strokeWidth="1.2" />
            {!s.empty && <g transform={`scale(${s.w / 46}) translate(-23 -39.5)`} opacity=".8"><Car /></g>}
          </g>
          {font > 0 && <text x={s.x} y={s.y} dy=".36em" textAnchor="middle" fontSize={font} fontWeight="700" {...(s.empty ? { fill: "#03130A" } : { fill: "#fff", stroke: "#2A0B17", strokeWidth: 3.5, strokeLinejoin: "round", paintOrder: "stroke" })}>{s.name}</text>}
        </g>
      ))}
      {cars.filter((c) => c.kind === "moving").map((c, i) => (
        <g key={"m" + i} transform={place(c)}>
          <rect x={-c.w / 2} y={-c.h / 2} width={c.w} height={c.h} rx={c.w * 0.1} fill={MOVING} fillOpacity=".3" stroke={MOVING} strokeWidth="2" />
          <g transform={`scale(${c.w / 46}) translate(-23 -39.5)`}><Car /></g>
        </g>
      ))}
    </svg>
  );
}
