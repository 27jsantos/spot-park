// Charts on the owner website. Point at one (or use the arrow keys on Today) to read exact numbers.
import React, { useState } from "react";
import { hourText } from "./ownerStats";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// Today (blue area) against a usual day (gray dashes). Hours with no camera data leave a gap.
export function DayChart({ today, usual, name = "Today" }) {
  const [at, setAt] = useState(null);
  const v = today || [], u = usual || [];
  const x = (i) => ((i + 0.5) / 24) * 960, y = (p) => 170 - p * 1.7;
  // Splits the day into unbroken runs of hours that have a number.
  const runs = (list) => {
    const out = [];
    list.forEach((p, i) => { if (p == null) return; if (i > 0 && list[i - 1] != null) out[out.length - 1].push(i); else out.push([i]); });
    return out;
  };
  const line = (list, r) => (r.length > 1 ? "M" + r.map((i) => `${x(i)} ${y(list[i])}`).join("L") : `M${x(r[0]) - 20} ${y(list[r[0]])}h40`);
  if (!runs(v).length) return <div className="ow-empty">No camera data yet today.</div>;
  const newest = v.findLastIndex((p) => p != null);
  const pct = (p) => (p == null ? "No Data" : p + "%");
  return (
    <div className="ow-chart">
      <div className="ow-y"><span>100%</span><span>50%</span><span>0%</span></div>
      <div className="ow-plot" tabIndex="0" role="img" aria-label={`How full, ${name}. ` + v.map((p, i) => (p == null ? "" : `${hourText(i)}: ${p}%${u[i] == null ? "" : `, usually ${u[i]}%`}`)).filter(Boolean).join(". ")}
        onPointerMove={(e) => { const b = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(23, Math.floor(((e.clientX - b.left) / b.width) * 24)))); }}
        onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)}
        onKeyDown={(e) => { const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); setAt(Math.max(0, Math.min(23, (at ?? new Date().getHours() - d) + d))); } }}>
        <svg viewBox="0 0 960 170" preserveAspectRatio="none" aria-hidden="true">
          <defs><linearGradient id="ow-fade" x2="0" y2="1"><stop stopColor="#5CE1FF" stopOpacity=".32" /><stop offset="1" stopColor="#5CE1FF" stopOpacity="0" /></linearGradient></defs>
          {[0, 85, 170].map((g) => <path key={g} d={`M0 ${g}H960`} stroke="#1E3B73" vectorEffect="non-scaling-stroke" />)}
          {runs(v).map((r) => <g key={r[0]}>{r.length > 1 && <path d={`${line(v, r)}V170H${x(r[0])}Z`} fill="url(#ow-fade)" />}<path className="ow-line" d={line(v, r)} fill="none" stroke="#5CE1FF" strokeWidth="2" vectorEffect="non-scaling-stroke" /></g>)}
          {runs(u).map((r) => <path key={r[0]} d={line(u, r)} fill="none" stroke="#A9BCDD" strokeWidth="2" strokeDasharray="5 5" vectorEffect="non-scaling-stroke" />)}
          {at != null && <path d={`M${x(at)} 0V170`} stroke="#E8F1FF" vectorEffect="non-scaling-stroke" />}
        </svg>
        {newest >= 0 && <i className="ow-now" style={{ left: `${(x(newest) / 960) * 100}%`, top: y(v[newest]) }} />}
        {at != null && (
          <div className="ow-tip" style={at < 12 ? { left: `calc(${(x(at) / 960) * 100}% + 10px)` } : { right: `calc(${100 - (x(at) / 960) * 100}% + 10px)` }}>
            <span>{hourText(at)}</span><div><b>{pct(v[at])}</b> {name}</div>{usual && <div><b>{pct(u[at])}</b> Usual</div>}
          </div>
        )}
      </div>
      <div className="ow-x">{["12 AM", "6 AM", "12 PM", "6 PM"].map((t) => <span key={t}>{t}</span>)}</div>
    </div>
  );
}

// Cars parked each day. A week shows every number, a month only the highest.
export function DayBars({ days }) {
  const [at, setAt] = useState(null);
  const most = Math.max(1, ...days.map((d) => d.cars));
  const top = days.findIndex((d) => d.cars === most);
  const label = (d) => (days.length > 7 ? d.day.toLocaleDateString([], { month: "short", day: "numeric" }) : d.day.toLocaleDateString([], { weekday: "short" }));
  return (
    <div className="ow-bars" role="img" aria-label={"Cars parked each day. " + days.map((d) => `${d.date}: ${d.cars}`).join(". ")} onPointerLeave={() => setAt(null)}>
      {days.map((d, i) => (
        <div key={d.date} onPointerEnter={() => setAt(i)} className={at === i ? "on" : ""}>
          <b>{at === i || (at == null && (days.length <= 7 || i === top)) ? d.cars.toLocaleString() : "\u00a0"}</b>
          <i style={{ height: `${(d.cars / most) * 100}%` }} />
          <span>{at === i || days.length <= 7 || (at == null && i % 7 === 1) ? label(d) : "\u00a0"}</span>
        </div>
      ))}
    </div>
  );
}

// Average percent full for each weekday and hour. Brighter = fuller.
// Soft traffic light colors: blue is quiet, green has room, orange is filling up, red is almost full.
const LEVELS = [
  { name: "Quiet", range: "0–40%", upTo: 40, bg: "#15304F", ink: "#F2F7FF" },
  { name: "Plenty Of Room", range: "41–70%", upTo: 70, bg: "#1F8577", ink: "#F2F7FF" },
  { name: "Filling Up", range: "71–90%", upTo: 90, bg: "#E0A03C", ink: "#04101F" },
  { name: "Almost Full", range: "91–100%", upTo: 100, bg: "#D8464D", ink: "#FFFFFF" },
];
const levelOf = (p) => LEVELS.find((l) => p <= l.upTo) || LEVELS[3];

export function BusyTimes({ week }) {
  // Leave out the hours at the start and end of the day that never have any data.
  const used = Array.from({ length: 24 }, (_, h) => h).filter((h) => week.some((d) => d[h] != null));
  const hours = used.length ? Array.from({ length: used[used.length - 1] - used[0] + 1 }, (_, i) => used[0] + i) : [];
  return (
    <>
      <div className="ow-levels">{LEVELS.map((l) => <span key={l.name}><i style={{ background: l.bg }} />{l.name} <small>{l.range}</small></span>)}</div>
    <div className="ow-scroll">
      <table className="ow-heat">
        <thead><tr><th scope="col">Day</th>{hours.map((h) => <th key={h} scope="col" aria-label={hourText(h)}>{h % 3 === 0 ? hourText(h) : ""}</th>)}</tr></thead>
        <tbody>{[1, 2, 3, 4, 5, 6, 0].map((d) => (
          <tr key={d}><th scope="row">{DAYS[d]}</th>{hours.map((h) => {
            const p = week[d][h];
            return <td key={h} title={`${DAYS[d]}, ${hourText(h)}: ${p == null ? "No Data" : p + "% Full"}`} style={p == null ? undefined : { background: levelOf(p).bg, color: levelOf(p).ink }}>{p == null ? "" : p + "%"}</td>;
          })}</tr>
        ))}</tbody>
      </table>
    </div>
    </>
  );
}

// "Friday around 12 PM (91% full)"
export function busiestTime(week) {
  let best = null;
  week.forEach((day, d) => day.forEach((p, h) => { if (p != null && (!best || p > best.p)) best = { d, h, p }; }));
  return best && `${DAYS[best.d]} Around ${hourText(best.h)} (${best.p}% Full)`;
}

// Two kinds of cars side by side: parked in the lot, and drove past the camera. items: [{ key, name, tick, parked, passed }]
export function CountBars({ items, label }) {
  const [at, setAt] = useState(null);
  const highest = Math.max(1, ...items.map((d) => Math.max(d.parked, d.passed)));
  // Round the top of the chart up to an easy number, like 200 or 2,500.
  const ten = 10 ** Math.floor(Math.log10(highest)), top = Math.max(2, (highest > 20 ? [1, 2, 2.5, 3, 4, 5, 6, 8, 10] : [1, 2, 4, 6, 8, 10]).map((k) => k * ten).find((v) => v >= highest));
  return (
    <div className="ow-chart ow-counts">
      <div className="ow-y"><span>{top.toLocaleString()}</span><span>{(top / 2).toLocaleString()}</span><span>0</span></div>
      <div className="ow-plot" role="img" aria-label={`${label}. ` + items.map((d) => `${d.name}: ${d.parked} parked, ${d.passed} drove past`).join(". ")} onPointerLeave={() => setAt(null)}>
        {items.map((d, i) => (
          <div key={d.key} className={at === i ? "on" : ""} onPointerEnter={() => setAt(i)}><i style={{ height: `${(d.parked / top) * 100}%` }} /><i className="past" style={{ height: `${(d.passed / top) * 100}%` }} /></div>
        ))}
        {at != null && (
          <div className="ow-tip" style={at < items.length / 2 ? { left: `calc(${((at + 1) / items.length) * 100}% + 6px)` } : { right: `calc(${(1 - at / items.length) * 100}% + 6px)` }}>
            <span>{items[at].name}</span><div><b>{items[at].parked.toLocaleString()}</b> Parked</div><div><b>{items[at].passed.toLocaleString()}</b> Drove Past</div>
          </div>
        )}
      </div>
      <div className="ow-x">{items.map((d) => <span key={d.key}>{d.tick}</span>)}</div>
    </div>
  );
}
