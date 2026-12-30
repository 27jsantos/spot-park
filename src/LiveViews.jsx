// The two live pictures on the owner website: the camera photo with the AI's boxes,
// and the lot drawn from straight above. Both come from the same scan, so the spots always match.
import React, { useId, useLayoutEffect, useRef, useState } from "react";
import { lotDrawing, marksOf, spotNames } from "./liveLot";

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

// The best place for a name in a spot: the point furthest from its edges and from the cars in front of it.
function clearest(q, cars) {
  let best = null, most = 0;
  for (let a = 1; a < 16; a++) for (let b = 1; b < 16; b++) {
    const s = a / 16, t = b / 16, at = (k) => (q[0][k] * (1 - s) + q[3][k] * s) * (1 - t) + (q[1][k] * (1 - s) + q[2][k] * s) * t, x = at(0), y = at(1);
    let far = Infinity;
    q.forEach((p, k) => { const o = q[(k + 1) % 4]; far = Math.min(far, Math.abs((o[0] - p[0]) * (y - p[1]) - (o[1] - p[1]) * (x - p[0])) / Math.hypot(o[0] - p[0], o[1] - p[1])); });
    for (const [l, u, r, d] of cars) far = Math.min(far, Math.hypot(Math.max(l - x, 0, x - r), Math.max(u - y, 0, y - d)));
    if (far > most * 1.02) { most = far; best = [x, y]; }
  }
  return best;
}

// plain = a small picture without spot names.
export function CameraPicture({ cam, plain }) {
  const names = spotNames(cam); // open spots carry the same name here and on the diagram
  const view = zoom(cam), smallest = view.split(" ")[2] / 50, id = "ow-cut" + useId().replace(/\W/g, "");
  const marks = marksOf(cam), cars = [...cam.preds.filter((p) => !p.empty).map((p) => [p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2]), ...(cam.moving || [])];
  return (
    <svg className="ow-cam" viewBox={view} preserveAspectRatio="xMidYMid slice" role="img" aria-label={`${cam.name} photo with ${cam.preds.filter((p) => p.empty).length} open spots in green`}>
      <defs><filter id="ow-tint"><feColorMatrix values=".30 .35 .10 0 0  .30 .42 .14 0 .02  .34 .48 .22 0 .06  0 0 0 1 0" /></filter></defs>
      <image filter="url(#ow-tint)" href={cam.uri} width={cam.width} height={cam.height} preserveAspectRatio="none" />
      {marks && <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width={cam.width} height={cam.height}><rect width={cam.width} height={cam.height} fill="#fff" />{cars.map(([x, y, r, b], i) => <rect key={i} x={x} y={y} width={r - x} height={b - y} fill="#000" />)}</mask>}
      {cam.preds.map((p, i) => {
        const x = p.x - p.w / 2, y = p.y - p.h / 2, r = x + p.w, b = y + p.h, k = Math.min(p.w, p.h) * 0.22;
        const color = p.empty ? "#2BF08A" : "#FF4D5E";
        const name = (x, y, size) => p.empty && !plain && <text x={x} y={y} dy=".36em" textAnchor="middle" fontSize={Math.max(smallest, size)} fontWeight="700" fill="#fff" stroke="#03130A" strokeWidth="3" paintOrder="stroke" vectorEffect="non-scaling-stroke">{names[i]}</text>;
        // An open spot with known corners is colored on the ground itself, but never over a parked car.
        if (p.empty && marks) {
          const q = marks[i], cx = q.reduce((t, c) => t + c[0], 0) / 4, cy = q.reduce((t, c) => t + c[1], 0) / 4, shape = q.map(([x, y]) => [cx + (x - cx) * 0.88, cy + (y - cy) * 0.88]);
          const [tx, ty] = clearest(shape, cars) || [cx, cy];
          return (
            <g key={i}>
              <polygon points={shape.join(" ")} fill={color} fillOpacity=".42" stroke={color} strokeWidth="2.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke" mask={`url(#${id})`} />
              {name(tx, ty, Math.min(p.h * 0.5, p.w * 0.4))}
            </g>
          );
        }
        return (
          <g key={i}>
            <rect x={x} y={y} width={p.w} height={p.h} fill={color} fillOpacity={p.empty ? 0.34 : 0.12} />
            <path d={corners(x, y, r, b, k)} fill="none" stroke={color} strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
            {name(p.x, p.y, Math.min(p.h * 0.5, p.w * 0.4))}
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

// A car from above. Its drawing is 100 wide and 210 long. Every car is white or gray: only the box around it has a color.
const CAR = {
  shadow: "M13 31Q15 11 55 10Q95 11 97 31V195Q95 215 55 216Q15 215 13 195Z",
  body: "M50 3C74 3 88 9 91 26C94 42 93 60 93 80V160C93 180 92 192 86 199C78 206 64 207 50 207C36 207 22 206 14 199C8 192 7 180 7 160V80C7 60 6 42 9 26C12 9 26 3 50 3Z",
  hood: "M27 16L32 60M73 16L68 60",
  glass: "M15 70Q50 50 85 70L78 94Q50 84 22 94Z M22 166Q50 172 78 166L84 184Q50 194 16 184Z M12 80L19 98V128H11Z M11 133H19V160L12 176Z M88 80L81 98V128H89Z M89 133H81V160L88 176Z",
  roof: "M24 98Q50 90 76 98V160Q50 166 24 160Z", shine: "M24 72Q46 62 60 64L50 86Q36 86 27 90Z",
  front: "M12 18Q15 10 25 9L22 17Q16 19 13 24Z M88 18Q85 10 75 9L78 17Q84 19 87 24Z",
  back: "M10 194H25V201H14Z M90 194H75V201H86Z",
};
const PAINT = { white: ["#A9B4C8", "#F3F6FB", "#FFFFFF"], gray: ["#39445A", "#667389", "#8A96AB"] };
function Car({ s, few }) {
  const wide = Math.min(0.74 * s.wide, (0.8 * s.long) / 2.1), kind = s.gray ? "gray" : "white";
  return (
    <g transform={`translate(${s.x} ${s.y}) rotate(${s.turn}) scale(${wide / 100}) translate(-50 -105)`}>
      {few && <path d={CAR.shadow} fill="#000" opacity=".45" />}
      <rect y="64" width="100" height="9" rx="4" fill={PAINT[kind][1]} />
      <path d={CAR.body} fill={`url(#ow-${kind})`} stroke="#050B18" strokeOpacity=".6" strokeWidth="2.5" />
      {few && <path d={CAR.hood} stroke="#050B18" strokeOpacity=".28" strokeWidth="2.5" fill="none" />}
      <path d={CAR.glass} fill="url(#ow-glass)" />
      {few && <><path d={CAR.roof} fill="#fff" opacity=".13" /><path d={CAR.shine} fill="#fff" opacity=".22" /></>}
      <path d={CAR.front} fill="#FFF6CF" /><path d={CAR.back} fill="#FF4D5E" />
    </g>
  );
}

// What is around the spots: driving lanes, and only when someone added them for this lot also planted strips, islands and lights.
const pts = (l) => l.map((v) => Math.round(v * 10) / 10).join(" ");
function Ground({ d: { scene: g, scale, left, top } }) {
  const thin = Math.max(3, 1.3 / scale), line = (l) => `M${l[0]} ${l[1]}L${l[2]} ${l[3]}`;
  return (
    <g transform={`translate(${left} ${top}) scale(${scale})`}>
      {g.islands?.map((p, k) => <g key={"i" + k} strokeLinejoin="round"><polygon points={p} fill="#1B4A45" stroke="#C3CFE6" strokeWidth="7" /><polygon points={p} fill="none" stroke="#6F82A8" strokeWidth="3" /></g>)}
      {g.walk && <path d={g.walk.map(([x, y]) => `M${x} ${y}l14 -22h9l-14 22z`).join("")} fill="#F2F6FF" opacity=".85" />}
      {g.strips?.map((s, k) => <g key={"s" + k} strokeLinecap="round"><path d={line(s)} stroke="#C3CFE6" strokeWidth={s[4]} /><path d={line(s)} stroke="#1B4A45" strokeWidth={s[4] - 6} /></g>)}
      {g.walls?.length > 0 && <><path d={g.walls.map(line).join("")} stroke="#0A1838" strokeOpacity=".5" strokeWidth="20" strokeLinecap="round" /><path d={g.walls.map(line).join("")} stroke="#B87A5E" strokeWidth="12" strokeLinecap="round" /></>}
      <path d={g.dashes.map((l) => line(pts(l).split(" "))).join("")} stroke="#FFD66B" strokeOpacity=".7" strokeWidth={thin} />
      {g.arrows && <path d={g.arrows.map((a) => "M" + a.join(" ") + "Z").join("")} fill="#fff" opacity=".55" />}
    </g>
  );
}
function Greens({ d: { scene: g, scale, left, top } }) {
  if (!g.trees && !g.lights) return null;
  return (
    <g transform={`translate(${left} ${top}) scale(${scale})`} pointerEvents="none">
      {g.trees?.filter((t) => t[2] > 20).map(([x, y, r], k) => <circle key={"d" + k} cx={x + 3} cy={y + 9} r={r} fill="#050B18" opacity=".16" />)}
      {g.trees?.map(([x, y, r], k) => <circle key={"t" + k} cx={x} cy={y} r={r} fill="url(#ow-tree)" />)}
      {g.lights?.map(([x, y, r], k) => <g key={"l" + k}><circle cx={x} cy={y} r={r * 9} fill="#FFF3C4" opacity=".1" /><circle cx={x} cy={y} r={r} fill="#E9EEF8" stroke="#0A1838" strokeWidth="3" /><circle cx={x} cy={y} r={r * 0.44} fill="#FFE08A" /></g>)}
    </g>
  );
}

// The lot from above, the same art on the owner page, the Wall Screen and the lot view: pavement, lanes, painted spots and cars.
export const PAVED = "#22335A";
export function LotArt({ d, pick, onPick, waiting }) {
  const { spots, cars, font } = d, few = spots.length < 150, small = Math.max(7, font * 0.86), wide = spots[0]?.wide || 1, id = "ow-asp" + useId().replace(/\W/g, "");
  if (!spots.length) return null;
  const inner = (s) => pts(s.q.flatMap(([x, y]) => [s.x + (x - s.x) * 0.95, s.y + (y - s.y) * 0.95]));
  const name = (s, color, size) => font > 0 && <text x={s.x} y={s.y} dy=".36em" textAnchor="middle" fontSize={size} fontWeight="800" fill={color} {...(color === "#FFFFFF" ? { stroke: "#0A1838", strokeWidth: size * 0.26, strokeLinejoin: "round", paintOrder: "stroke" } : {})}>{s.name}</text>;
  return (
    <>
      <defs>
        {Object.entries(PAINT).map(([k, [side, mid, top]]) => <linearGradient key={k} id={"ow-" + k}><stop stopColor={side} /><stop offset=".2" stopColor={mid} /><stop offset=".5" stopColor={top} /><stop offset=".8" stopColor={mid} /><stop offset="1" stopColor={side} /></linearGradient>)}
        <linearGradient id="ow-glass" x2="0" y2="1"><stop stopColor="#28406B" /><stop offset="1" stopColor="#0A1730" /></linearGradient>
        <linearGradient id="ow-free" x2="0" y2="1"><stop stopColor="#4DF5A0" /><stop offset="1" stopColor="#12B862" /></linearGradient>
        <radialGradient id="ow-tree" cx=".38" cy=".32" r=".8"><stop stopColor="#3E8E78" /><stop offset=".55" stopColor="#1F5E55" /><stop offset="1" stopColor="#12403F" /></radialGradient>
        <pattern id={id} width="46" height="46" patternUnits="userSpaceOnUse"><g fill="#fff" opacity=".05"><circle cx="6" cy="9" r="1.3" /><circle cx="27" cy="4" r="1" /><circle cx="39" cy="21" r="1.4" /><circle cx="14" cy="31" r="1" /><circle cx="31" cy="38" r="1.2" /></g></pattern>
      </defs>
      <rect width={d.width} height={d.height} fill={`url(#${id})`} />
      <Ground d={d} />
      {spots.map((s) => {
        const picked = s.i === pick, open = !waiting && (s.empty || picked), tap = open && onPick;
        return (
          <g key={s.i} className="ow-spot" {...(tap ? { role: "button", tabIndex: 0, "aria-label": "Open Spot " + s.name, "aria-pressed": picked, onClick: () => onPick(s.i), onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onPick(s.i); } }, style: { cursor: "pointer" } } : {})}>
            <title>{s.name + (waiting ? "" : picked ? ", your spot" : s.empty ? ", open" : ", taken")}</title>
            {open && few && <polygon points={pts(s.q.flat())} fill="none" stroke={picked ? "#F5B800" : "#22E07F"} strokeWidth={wide * 0.16} strokeLinejoin="round" opacity=".16" />}
            <polygon points={inner(s)} {...(waiting ? { fill: "#64748B" } : picked ? { fill: "#F5B800", stroke: "#FFFFFF", strokeWidth: 1.5 } : s.empty ? { fill: "url(#ow-free)" } : { fill: "#C22A40", fillOpacity: 0.62 })} />
          </g>
        );
      })}
      <path d={spots.map(({ q: [a, b, c, e] }) => `M${pts(a)}L${pts(b)}M${pts(e)}L${pts(c)}`).join("")} stroke="#fff" strokeWidth={Math.max(1, wide * 0.038)} strokeLinecap="round" pointerEvents="none" />
      <path d={spots.map(({ stop: l }) => `M${pts(l.slice(0, 2))}L${pts(l.slice(2))}`).join("")} stroke="#DCE4F2" strokeWidth={wide * 0.07} strokeLinecap="round" pointerEvents="none" />
      <g pointerEvents="none">
        {spots.map((s) => { const open = s.empty || s.i === pick; return <React.Fragment key={s.i}>{!open && !waiting && <Car s={s} few={few} />}</React.Fragment>; })}
      </g>
      {cars.filter((c) => c.kind === "moving").map((c, i) => (
        <g key={"m" + i} pointerEvents="none">
          <polygon points={pts(c.q.flat())} fill="none" stroke={MOVING} strokeWidth={wide * 0.16} strokeLinejoin="round" opacity=".18" />
          <polygon points={pts(c.q.flat())} fill={MOVING} fillOpacity=".28" stroke="#7FB8FF" strokeWidth={Math.max(1.5, wide * 0.05)} strokeLinejoin="round" />
          <Car s={{ ...c, wide: c.wide / 0.74, long: c.long / 0.8 }} few={few} />
        </g>
      ))}
      <Greens d={d} />
      <g pointerEvents="none">{spots.map((s) => { const open = s.empty || s.i === pick || waiting; return <React.Fragment key={s.i}>{name(s, open && !waiting ? "#04210F" : "#FFFFFF", open ? font * 1.1 : small)}</React.Fragment>; })}</g>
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
