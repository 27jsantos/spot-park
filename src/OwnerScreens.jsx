// "All Screens": every camera of every lot together on one page. Click one to open that lot.
import React, { useEffect, useRef, useState } from "react";
import { fetchLiveCams, camStatus, agoText, lastSeenText } from "./liveLot";
import { useDemoAccount } from "./demoAccount";
import { CameraPicture, LotDiagram } from "./LiveViews";
import { Head, Loading, NoLots } from "./OwnerPages";

// As big as possible while every screen still fits without scrolling. A phone shows one below the other.
function columnsFor(n, box) {
  const wide = box?.clientWidth || 1200;
  if (window.innerWidth <= 820) return 1;
  const tall = window.innerHeight - (box ? box.getBoundingClientRect().top + window.scrollY : 100) - 24, most = Math.max(1, Math.floor(wide / 260));
  for (let c = 1; c < most; c++) if (Math.ceil(n / c) * ((wide - 14 * (c - 1)) / c / 2 + 56) <= tall + 14) return c;
  return Math.min(n, most);
}

const seen = new Map(); // lot id -> its cameras, so coming back to this page is instant

export default function Screens({ user, lots, stats, error, onAddLot, watch }) {
  const [, redraw] = useState(0);
  const demo = useDemoAccount();
  const [above, setAbove] = useState(false); // show the drawings instead of the photos
  const ids = (lots || []).map((l) => l.id).join();
  useEffect(() => {
    if (!ids) return;
    let alive = true;
    const pull = () => ids.split(",").forEach((id) => fetchLiveCams(id).then((c) => { seen.set(id, c); if (alive) redraw((n) => n + 1); }));
    pull();
    const t = setInterval(pull, 15000);
    return () => { alive = false; clearInterval(t); };
  }, [ids]);
  const grid = useRef(null), [, resized] = useState(0);
  useEffect(() => { const f = () => resized((n) => n + 1); f(); window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, [ids]); // draws again once the grid is on the page
  if (!lots) return <><Head title="All Screens" error={error} />{!error && <Loading />}</>;
  if (!lots.length) return <><Head title="All Screens" error={error} /><NoLots user={user} onAddLot={onAddLot} /></>;

  const full = () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {});
  // One screen for each camera. A lot without one still gets its place, so no lot is missing.
  const screens = lots.flatMap((lot) => {
    const cams = seen.get(String(lot.id));
    return cams?.length ? cams.map((cam) => ({ lot, cam, name: cams.length > 1 ? `${lot.name}, ${cam.name}` : lot.name })) : [{ lot, name: lot.name, waiting: !cams || !!stats.byLot[String(lot.id)]?.cam }];
  });
  return (
    <>
      <Head title="All Screens" error={error}>
        <div className="ow-seg" role="group" aria-label="What to show">
          <button type="button" aria-pressed={!above} onClick={() => setAbove(false)}>Cameras</button>
          <button type="button" aria-pressed={above} onClick={() => setAbove(true)}>From Above</button>
        </div>
        <button type="button" className="ow-btn" onClick={full}>Full Screen</button>
      </Head>
      <div ref={grid} className="ow-screens" style={{ "--cols": columnsFor(screens.length, grid.current) }}>{screens.map(({ lot, cam, name, waiting }) => {
        const status = cam && camStatus([cam]), live = status === "live", open = cam ? cam.preds.filter((p) => p.empty).length : 0;
        const when = !cam ? "" : status === "offline" ? `Offline Since ${lastSeenText(cam.time)}` : status === "dark" ? "Too Dark To See" : status === "live" ? `Live, ${agoText(cam.time)}` : "Not Counting";
        return (
          <button key={lot.id + "|" + (cam?.key || "")} type="button" className="ow-panel" onClick={() => watch(lot)} aria-label={`Open ${name}`}>
            <span className="ow-bar"><b>{name}</b>{live && <span className="ow-count">{open} of {cam.preds.length} Open</span>}</span>
            <span className="ow-view">
              {!cam ? <span className="ow-empty">{waiting ? "Loading…" : <>No Camera Yet<br />{lot.open_spots || 0} of {lot.total_spots || 0} Open, Typed In</>}</span> : above ? (cam.preds.length ? <LotDiagram cam={cam} /> : <span className="ow-empty">No spots found yet.</span>) : <CameraPicture cam={cam} />}
              {cam && (live || (demo && cam.uri)) && !above && <i className="ow-scan" />}
              {cam && <span className="ow-tag"><i className="ow-dot" style={{ background: live ? "#2BF08A" : "#FF4D5E" }} />{when}</span>}
            </span>
          </button>
        );
      })}</div>
    </>
  );
}
