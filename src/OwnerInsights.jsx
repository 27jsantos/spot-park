// Insights: what the camera's history says about one lot, in plain words. Only real counts, nothing guessed.
import React, { useEffect, useState } from "react";
import { DAYS_NEEDED, loadInsights } from "./insights";
import { hourText } from "./ownerStats";
import { Head, Loading, LotPicker, NoLots, Stats } from "./OwnerPages";

const DAY = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const short = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
const dayName = (d) => d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
const clock = (h) => { const m = Math.round(h * 60) % 1440, k = Math.floor(m / 60); return `${k % 12 || 12}:${String(m % 60).padStart(2, "0")} ${k < 12 ? "AM" : "PM"}`; };
const span = (a, b) => `${(a < 12) === (b < 12) ? clock(a).slice(0, -3) : clock(a)} – ${clock(b)}`;
const long = (h) => { const m = Math.round(h * 60); return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`; };

function Rank({ title, list, color }) {
  return <div><h3>{title}</h3><div className="ow-rank">{list.map((c) => <div key={c.day}><span>{DAY[c.day]} {hourText(c.hour)}</span><i><i style={{ width: c.pct + "%", background: color }} /></i><b>{c.pct}%</b></div>)}</div></div>;
}

// One line per day, with a red bar for each time the lot was full.
function FullTimes({ days }) {
  const all = days.flatMap((d) => d.full);
  const from = Math.min(8, ...all.map((s) => Math.floor(s.from / 4) * 4)), to = Math.max(20, ...all.map((s) => Math.ceil(s.to / 4) * 4));
  const x = (h) => ((h - from) / (to - from)) * 100;
  // The time goes where there is room: right of the bar, left of it, or inside a very long one.
  const side = (list) => { const left = x(list[0].from), right = 100 - x(list[list.length - 1].to); return right >= 38 ? "" : left >= 38 && list.length === 1 ? "before" : "inside"; };
  const marks = Array.from({ length: (to - from) / 4 + 1 }, (_, i) => from + i * 4);
  return (
    <div className="ow-fulls" role="img" aria-label={"When the lot was full. " + days.filter((d) => d.full.length).map((d) => `${dayName(d.day)}: ${d.full.map((s) => span(s.from, s.to)).join(", ")}`).join(". ")}>
      {[...days].reverse().map((d) => (
        <div key={+d.day}><span>{dayName(d.day)}</span><div>
          {marks.map((h) => <u key={h} style={{ left: x(h) + "%" }} />)}
          {!d.seen && <small>No Camera Data</small>}
          {d.full.map((s, i) => <i key={s.from} title={span(s.from, s.to)} style={{ left: x(s.from) + "%", width: `max(3px, ${x(s.to) - x(s.from)}%)` }}>{i === d.full.length - 1 && <em className={side(d.full)}>{d.full.length > 1 ? `${d.full.length} Times` : span(s.from, s.to)}</em>}</i>)}
        </div></div>
      ))}
      <div className="ticks"><span /><div>{marks.map((h) => <em key={h} style={{ left: x(h) + "%" }}>{hourText(h % 24)}</em>)}</div></div>
    </div>
  );
}

export default function Insights({ user, lots, stats, onAddLot, error, focus }) {
  const [sel, setSel] = useState(null);
  const [data, setData] = useState(null); // { id, ... } or { id, failed: true }
  const of = (l) => stats.byLot[String(l.id)] || {};
  const withCam = (lots || []).filter((l) => of(l).cam);
  // Start on the lot picked on the Overview, or else the fullest one.
  const lot = withCam.find((l) => String(l.id) === sel) || withCam.find((l) => l.id === focus) || [...withCam].sort((a, b) => (of(b).full ?? -1) - (of(a).full ?? -1))[0];
  const id = lot && String(lot.id), spots = lot && (of(lot).spots ?? of(lot).last?.spots ?? lot.total_spots);
  // Stay on the first lot, so the page doesn't jump when another lot becomes the fullest.
  useEffect(() => { if (id && !sel) setSel(id); }, [id, sel]);
  const today = new Date().toDateString();
  useEffect(() => {
    if (!id) return;
    let alive = true;
    loadInsights(id, spots).then((d) => { if (alive) setData({ ...d, id }); }).catch(() => { if (alive) setData({ id, failed: true }); });
    return () => { alive = false; };
  }, [id, spots, today]);
  if (!lots) return <><Head title="Insights" error={error} />{!error && <Loading />}</>;
  if (!lots.length) return <><Head title="Insights" error={error} /><NoLots user={user} onAddLot={onAddLot} /></>;
  const head = <Head title="Insights" error={error}>{withCam.length > 1 && <LotPicker all={false} lots={withCam} value={id} onChange={setSel} />}</Head>;
  if (!lot) return <>{head}<div className="ow-panel ow-empty"><b>No Camera Yet</b>Insights come from a camera watching your lot.</div></>;
  if (data?.id !== id) return <>{head}<Loading /></>;
  if (data.failed) return <>{head}<div className="ow-err" role="alert">Couldn't load the insights. Check your internet, then refresh the page.</div></>;
  if (!data.ready) return <>{head}<div className="ow-sub"><h2>{lot.name}</h2></div><div className="ow-panel ow-empty"><b>Not Enough Days Yet</b>The camera counted cars on {data.counted} {data.counted === 1 ? "day" : "days"} in the last 4 weeks. Insights start after {DAYS_NEEDED} days.</div></>;

  const { busy, slow, change, days } = data;
  const filled = days.filter((d) => d.full.length), times = filled.flatMap((d) => d.full.map((s) => ({ ...s, day: d.day, long: s.to - s.from })));
  const most = times.reduce((a, b) => (!a || b.long > a.long ? b : a), null);
  const starts = filled.map((d) => d.full[0].from).sort((a, b) => a - b);
  const seen = days.filter((d) => d.seen).length;
  const free = Math.round((spots * (100 - slow[0].pct)) / 100);
  return (
    <>
      {head}
      <div className="ow-sub"><h2>{lot.name}</h2></div>
      <section className="ow-panel">
        <div className="ow-bar"><h2>What Your Lot Is Telling You</h2><span className="ow-note">Last 4 Weeks</span></div>
        <div className="ow-says">
          <div><small>Busiest</small><b>{DAY[busy[0].day]} around {hourText(busy[0].hour)}</b><p>{busy[0].pct}% full on average.{busy[0].pct >= 90 ? " Drivers will have a hard time finding a spot." : ""}</p></div>
          <div><small>Slowest In The Daytime</small><b>{DAY[slow[0].day]} around {hourText(slow[0].hour)}</b><p>About {free} of {spots} spots are empty. A good time for cleaning or repairs.</p></div>
          <div><small>Changing</small>{!change ? <><b>Not Enough Days Yet</b><p>This compares the last 7 days with the 7 days before.</p></> : <><b>{change.now - change.before >= 3 ? "Getting busier" : change.before - change.now >= 3 ? "Getting quieter" : "About the same"}</b><p>{change.now}% full in the daytime in the last 7 days. It was {change.before}% the 7 days before.</p></>}</div>
        </div>
        <div className="ow-duo ow-ranks"><Rank title="Busiest Times" list={busy} color="#FF4D5E" /><Rank title="Slowest Daytime Hours" list={slow} color="#2BF08A" /></div>
      </section>
      <section className="ow-panel">
        <div className="ow-bar"><h2>When Your Lot Was Full</h2><span className="ow-note">{short(days[0].day)} – {short(days[days.length - 1].day)}</span></div>
        <Stats items={[
          ["Days It Filled Up", String(filled.length), `Of ${seen} ${seen === 1 ? "Day" : "Days"}`],
          ["Time Spent Full", times.length ? long(times.reduce((s, t) => s + t.long, 0)) : "0m", "In Total"],
          ["Longest", most ? long(most.long) : "—", most ? dayName(most.day) : null],
          ["Usually Fills Up At", starts.length > 1 ? clock(starts[Math.floor(starts.length / 2)]) : "—", starts.length > 1 ? "On Days It Fills Up" : null],
        ]} />
        <FullTimes days={days} />
      </section>
      <p className="ow-note">Full means {data.almost ? `${data.almost} or fewer spots were open` : "no spots were open"}. Times are to the nearest 5 minutes. Today is left out until the day is over.</p>
    </>
  );
}
