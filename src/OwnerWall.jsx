// Wall Screen: one full page for a big TV in an office or security room.
// Shows a new lot every 15 seconds and keeps the totals and warnings on screen.
import React, { useEffect, useState } from "react";
import { Attention, Gauges, LiveScreens, companyStats, Stats } from "./OwnerPages";
import { needsAttention } from "./insights";

const TURN = 15000;

export default function OwnerWall({ lots, stats, usual, error, onExit }) {
  const [turn, setTurn] = useState(0);
  const [paused, setPaused] = useState(false);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t); }, []);
  useEffect(() => { if (paused) return; const t = setInterval(() => setTurn((n) => n + 1), TURN); return () => clearInterval(t); }, [paused]);
  // Keep the TV awake where the browser allows it.
  useEffect(() => {
    let lock = null, over = false;
    const ask = () => { if (document.visibilityState === "visible") navigator.wakeLock?.request("screen").then((l) => { if (over) l.release(); else lock = l; }).catch(() => {}); };
    ask();
    document.addEventListener("visibilitychange", ask);
    return () => { over = true; lock?.release().catch(() => {}); document.removeEventListener("visibilitychange", ask); };
  }, []);
  // Leaving full screen (the Esc key) also leaves the Wall Screen.
  useEffect(() => {
    const out = () => { if (!document.fullscreenElement) onExit(); };
    const esc = (e) => { if (e.key === "Escape") onExit(); };
    document.addEventListener("fullscreenchange", out); window.addEventListener("keydown", esc);
    return () => { document.removeEventListener("fullscreenchange", out); window.removeEventListener("keydown", esc); };
  }, [onExit]);

  if (!lots?.length) return <div className="ow ow-wall"><div className="ow-empty">{error || (lots ? "Add a lot first." : "Loading…")}<br /><button type="button" className="ow-btn" onClick={onExit}>Exit</button></div></div>;
  const withCamera = lots.filter((l) => stats.byLot[String(l.id)]?.cam);
  const list = withCamera.length ? withCamera : lots;
  const lot = list[turn % list.length];
  const pick = (l) => { const i = list.findIndex((x) => x.id === l.id); if (i >= 0) { setTurn(i); setPaused(true); } };
  return (
    <div className="ow ow-wall">
      <header className="ow-head">
        <span className="ow-brand">Park Aura</span>
        <h1>{lot.name}</h1>
        <time>{now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time>
        {list.length > 1 && <button type="button" className="ow-btn" onClick={() => setPaused(!paused)}>{paused ? "Keep Switching Lots" : "Stay On This Lot"}</button>}
        <button type="button" className="ow-btn" onClick={onExit}>Exit</button>
      </header>
      {error && <div className="ow-err" role="alert">{error}</div>}
      <Stats items={companyStats(lots, stats, usual)} />
      <LiveScreens lot={lot} />
      <div className="ow-wallrow">
        <Gauges lots={lots} stats={stats} picked={lot.id} onPick={pick} most={7} />
        <Attention items={needsAttention(lots, stats, usual).slice(0, 3)} onPick={pick} />
      </div>
    </div>
  );
}
