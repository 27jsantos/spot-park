// Website home for lot owners and their team, laid out like desktop software:
// side menu on the left, one page at a time on the right (Overview, All Screens, Lots, Reports, Team, Billing).
import React, { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabaseClient";
import { loadOwnerStats } from "./ownerStats";
import { loadUsual } from "./insights";
import LotSetup from "./LotSetup";
import CameraSetup from "./CameraSetup";
import Insights from "./OwnerInsights";
import OwnerWall from "./OwnerWall";
import Screens from "./OwnerScreens";
import ExampleDesk from "./ExampleDesk";
import { Overview, Lots, Count, Reports, Team, Billing } from "./OwnerPages";
import OwnerBell, { BellSpot, useLotAlerts } from "./OwnerBell";
import "./ownerDesk.css";

const PAGES = [
  ["overview", "Overview", <path d="M3 13h7V3H3zM14 21h7V11h-7zM3 21h7v-4H3zM14 7h7V3h-7z" />],
  ["screens", "All Screens", <path d="M3 4h8v7H3zM13 4h8v7h-8zM3 13h8v7H3zM13 13h8v7h-8z" />],
  ["lots", "Lots", <path d="M3 5h18M3 12h18M3 19h18M8 5v14" />],
  ["count", "Car Count", <path d="M4 16v-4l2-5h12l2 5v4zM4 12h16M6 16v3M18 16v3M7.5 14h.01M16.5 14h.01" />],
  ["insights", "Insights", <path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9V16h7v-2.1A6 6 0 0012 3z" />],
  ["reports", "Reports", <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />],
  ["team", "Team", <path d="M9 11a3.5 3.5 0 100-7 3.5 3.5 0 000 7zM2.5 20a6.5 6.5 0 0113 0M16 4.5a3.5 3.5 0 010 6M18 14.5a6.5 6.5 0 013.5 5.5" />],
  ["billing", "Billing", <path d="M3 6h18v12H3zM3 10h18M7 15h4" />],
];
const Icon = ({ children }) => <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;

// Each page has its own address (like #owner/reports), so refresh and the browser's Back button work.
// Stripe sends people back to "#billing" or "#billing-done".
function pageFromHash() {
  const h = window.location.hash;
  if (h.startsWith("#billing")) return "billing";
  const p = h.replace("#owner/", "");
  if (p === "wall") return p; // the Wall Screen has no menu button of its own
  return PAGES.some(([k]) => k === p) ? p : "overview";
}

export default function OwnerDesk({ user, name, onAddLot, adding, onStopAdding, onSpaces, onDriverSide, onLogOut, inExample, news = [] }) {
  const [page, setPage] = useState(pageFromHash);
  const [lots, setLots] = useState(null); // null = still loading. "team: true" = another owner's lot shared with me
  const [stats, setStats] = useState(null);
  const [usual, setUsual] = useState(null); // what a usual day looks like, per lot (see insights.js)
  const [error, setError] = useState("");
  const [setup, setSetup] = useState(null); // the lot whose Lot Setup (or camera setup, with "camera: true") is open
  const [example, setExampleState] = useState(!!user.user_metadata?.example_lots); // an owner with lots pressed "See Example Lots"
  const [focus, setFocus] = useState(null); // id of the lot on the Overview

  useEffect(() => {
    const onHash = () => { const p = pageFromHash(); setPage(p); setSetup(null); if (p !== "wall" && document.fullscreenElement) document.exitFullscreen().catch(() => {}); window.scrollTo(0, 0); };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const go = (p) => { if (adding) onStopAdding(); setSetup(null); window.location.hash = "#owner/" + p; };
  // Remembered on the account, so every page stays filled with examples, also after logging in again.
  const picked = useRef(false);
  const setExample = (on) => { picked.current = true; setExampleState(on); supabase.auth.updateUser({ data: { example_lots: on } }).catch(() => {}); };
  // This computer may hold an older copy of the account, so ask for the newest choice (a demo account opens on the examples).
  useEffect(() => {
    if (inExample) return;
    let alive = true;
    supabase.auth.getUser().then(({ data }) => { if (alive && data?.user && !picked.current) setExampleState(!!data.user.user_metadata?.example_lots); }).catch(() => {});
    return () => { alive = false; };
  }, [user.id, inExample]);
  // Leave a clean address behind, so the front page and driver side don't open on an owner address.
  const leave = (then) => () => { window.history.replaceState(null, "", window.location.pathname); then(); };

  const load = useCallback(async () => {
    const mine = await supabase.from("parking_lots").select("*").eq("owner_id", user.id).order("id", { ascending: true });
    if (mine.error) { setError("Couldn't load your lots. Check your internet. We'll keep trying."); return; }
    const { data: invites } = await supabase.from("lot_team").select("owner_id").ilike("email", user.email || "-");
    const owners = [...new Set((invites || []).map((t) => t.owner_id))].filter((o) => o !== user.id);
    let shared = [];
    if (owners.length) {
      const { data } = await supabase.from("parking_lots").select("*").in("owner_id", owners).order("id", { ascending: true });
      shared = (data || []).map((l) => ({ ...l, team: true }));
    }
    const all = [...(mine.data || []), ...shared];
    const numbers = await loadOwnerStats(all);
    setStats(numbers);
    setLots(all);
    setError("");
  }, [user.id, user.email]);

  useEffect(() => {
    if (adding) return; // reload once the new lot is saved
    const run = () => load().catch(() => setError("Couldn't load your lots. Check your internet. We'll keep trying."));
    run();
    const t = setInterval(run, 30000);
    return () => clearInterval(t);
  }, [load, !!adding]); // eslint-disable-line react-hooks/exhaustive-deps

  // The usual day only changes once a day, so load it when the lots or the date change.
  const lotIds = (lots || []).map((l) => l.id).join();
  const today = new Date().toDateString();
  useEffect(() => {
    if (!lotIds) return;
    let alive = true;
    loadUsual(lotIds.split(",").map((id) => ({ id }))).then((u) => { if (alive) setUsual(u); }).catch(() => {}); // without it, the comparisons are just left out
    return () => { alive = false; };
  }, [lotIds, today]);

  // Someone who just added a lot wants to see that one, not the examples.
  const hadLots = useRef(null);
  useEffect(() => {
    if (!lots) return;
    if (example && hadLots.current !== null && lots.length > hadLots.current) setExample(false);
    hadLots.current = lots.length;
  }, [lots]); // eslint-disable-line react-hooks/exhaustive-deps

  const openWall = () => { document.documentElement.requestFullscreen?.().catch(() => {}); go("wall"); };
  const closeWall = useCallback(() => { window.location.hash = "#owner/overview"; }, []);

  async function setOpen(lot, n) {
    const open = Math.max(0, Math.min(lot.total_spots || 0, Math.round(n)));
    const { error: e } = await supabase.from("parking_lots").update({ open_spots: open, updated_at: new Date().toISOString() }).eq("id", lot.id);
    if (e) alert("Couldn't update the lot. Try again.");
    await load();
  }
  async function removeLot(lot) {
    if (!window.confirm(`Remove ${lot.name}? It will no longer show on the Live Parking map.`)) return false;
    const { error: e } = await supabase.from("parking_lots").delete().eq("id", lot.id);
    if (e) { alert("Couldn't remove the lot. Try again."); return false; }
    await load();
    return true;
  }

  const [alerts, sawAlerts] = useLotAlerts(user, lots, stats, inExample);
  const openAlert = (e) => { if (e.kind === "bill") { go("billing"); return; } const lot = lots?.find((l) => String(l.id) === e.lotId); if (lot) setFocus(lot.id); go("overview"); };
  const newsCount = news.reduce((n, x) => n + x.count, 0);

  const shared = { user, lots, stats, usual, onAddLot };
  const show = adding || setup ? "" : page;
  // No lots yet, or "See Example Lots" is on: every page shows the examples. Coming back from paying (Stripe) always shows the real bill.
  if (lots && !inExample && (!lots.length || example) && show && !window.location.hash.startsWith("#billing")) return (
    <ExampleDesk page={show} name={name} email={user.email} onAddLot={onAddLot} onBack={lots.length ? () => { setExample(false); go("overview"); } : null} onSpaces={onSpaces && leave(onSpaces)} onDriverSide={leave(onDriverSide)} onLogOut={leave(onLogOut)} newsCount={newsCount} onNews={news[0]?.open}
      onPage={(p) => { if (pageFromHash() !== p) window.history.replaceState(null, "", "#owner/" + p); }} />
  );
  if (show === "wall") return <OwnerWall {...shared} error={error} onExit={closeWall} />;
  return (
    <div className="ow">
      <aside className="ow-side">
        <div className="ow-brand">Park Aura</div>
        <nav className="ow-nav" aria-label="Owner pages">
          {PAGES.map(([k, label, icon]) => <button key={k} type="button" aria-current={!adding && page === k ? "page" : undefined} onClick={() => go(k)}><Icon>{icon}</Icon><span>{label}</span></button>)}
        </nav>
        <div className="ow-me">
          <p title={user.email}>{name || user.email}</p>
          {!inExample && <button type="button" onClick={() => { if (adding) onStopAdding(); setSetup(null); setExample(true); }}><Icon><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z" /></Icon><span>Example Lots</span></button>}
          {onSpaces && <button type="button" onClick={leave(onSpaces)}><Icon><path d="M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6" /></Icon><span>My Driveways</span></button>}
          <button type="button" onClick={leave(onDriverSide)}><Icon><path d="M7 7h13l-3-3M17 17H4l3 3" /></Icon><span>Driver Side</span></button>
          <button type="button" onClick={leave(onLogOut)}><Icon><path d="M10 4H4v16h6M15 8l4 4-4 4M19 12H9" /></Icon><span>Log Out</span></button>
        </div>
      </aside>
      <main className="ow-main">
        <BellSpot.Provider value={<OwnerBell log={alerts} onSeen={sawAlerts} stats={stats} extras={news} onPick={openAlert} inExample={inExample} />}>
        {adding && <div className="ow-embed">{adding}</div>}
        {!adding && setup && <div className="ow-embed">{setup.camera ? <CameraSetup lot={setup} onDone={() => { setSetup(null); load(); }} /> : <LotSetup lot={setup} onClose={(saved) => { setSetup(null); if (saved) load(); }} />}</div>}
        {show === "overview" && <Overview {...shared} error={error} focus={focus} setFocus={setFocus} reload={load} onScreens={() => go("screens")} onWall={openWall} onExample={() => setExample(true)} />}
        {show === "screens" && <Screens {...shared} error={error} watch={(lot) => { setFocus(lot.id); go("overview"); }} />}
        {show === "lots" && <Lots {...shared} error={error} setOpen={setOpen} removeLot={removeLot} watch={(lot) => { setFocus(lot.id); go("overview"); }} setUp={(lot, what) => setSetup(what === "camera" ? { ...lot, camera: true } : lot)} reload={load} />}
        {show === "count" && <Count {...shared} error={error} />}
        {show === "insights" && <Insights {...shared} error={error} focus={focus} />}
        {show === "reports" && <Reports {...shared} error={error} />}
        {show === "team" && <Team {...shared} />}
        {show === "billing" && <Billing {...shared} />}
        </BellSpot.Provider>
      </main>
    </div>
  );
}
