import React, { useId, useState, useEffect } from "react";
import { defaultLayout, fixLayout, blocks, spotId, rowName, cameraForRow } from "./lotLayout";
import { LotArt, PAVED, useRoom } from "./LiveViews";
import { fetchLiveCams, fetchApprovedSpots, camCounts, camStatus, agoText, lastSeenText, lotDrawing, photoSpots, spotNames } from "./liveLot";

// Live Lot View (option 7): the lot drawn from above. Cars show where spots are taken,
// green "P" boxes show open spots. When a Lot Box camera is sending, it shows the real camera view instead.

export const NAVY = "#0d2c64";
const GREEN = "#16A34A";
const GOLD = "#F5B800";
const BLUE = "#4D94FF"; // a car driving by: never counted as open or taken
const ORANGE = "#FF9F2E"; // a car parked where there is no spot: it has its own count

export function loadLayout(lot) {
  try {
    const raw = window.localStorage.getItem("lotLayout:" + lot.id);
    if (raw) return fixLayout(JSON.parse(raw));
  } catch (e) {}
  return defaultLayout(lot);
}
// Did the owner draw this lot in Lot Setup on this device?
const hasLayout = (lot) => { try { return !!window.localStorage.getItem("lotLayout:" + lot.id); } catch (e) { return false; } };
export function saveLayout(lot, layout) {
  try { window.localStorage.setItem("lotLayout:" + lot.id, JSON.stringify(layout)); } catch (e) {}
}

export const page = { minHeight: "100vh", background: NAVY, fontFamily: "-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif", display: "flex", justifyContent: "center", boxSizing: "border-box" };
export const col = { width: "100%", maxWidth: 380, boxSizing: "border-box", padding: 14, color: "#FFFFFF" };
export const backBtn = { background: "#3B4F73", border: "none", borderRadius: 6, padding: "5px 14px", minHeight: 44, color: "#FFFFFF", cursor: "pointer", fontSize: 13 };
export const titleSt = { margin: 0, color: "#FFFFFF", fontSize: 28, fontWeight: 700, fontStyle: "italic", fontFamily: "'Playfair Display', serif", textDecoration: "underline", textAlign: "center" };
export const subSt = { color: GOLD, fontSize: 15, fontWeight: 700, textAlign: "center", marginTop: 6, marginBottom: 14 };
export const bigBtn = (bg) => ({ display: "flex", alignItems: "center", justifyContent: "center", width: "100%", minHeight: 50, borderRadius: 12, border: "none", background: bg, color: "#FFFFFF", fontSize: 17, fontWeight: 800, cursor: "pointer", marginBottom: 10, textDecoration: "none" });
export const card = { background: "#FFFFFF", borderRadius: 14, padding: 12, textAlign: "center", marginBottom: 10, color: "#000000" };

// mode: "empty" (setup step 1), "fix" (setup step 2), "cams" (setup step 3), "live"
export function LotGrid({ layout, mode, taken, target, selected, onTapSpot }) {
  const removed = new Set(layout.removed);
  const cellW = Math.max(22, Math.floor(300 / layout.perRow));
  function cell(r, c) {
    const id = spotId(r, c);
    const gone = removed.has(id);
    const isTaken = taken && taken.has(id);
    let inner = null;
    const box = { flex: 1, borderRadius: 5, margin: "3px 0", display: "flex", alignItems: "center", justifyContent: "center", fontWeight: 900, fontSize: 13 };
    if (gone) {
      if (mode === "fix") inner = <div style={{ ...box, border: "2px dashed #FCA5A5", color: "#FCA5A5" }}>✕</div>;
    } else if (mode === "live") {
      if (id === target) inner = <div style={{ ...box, background: GOLD, color: NAVY }}>★</div>;
      else if (isTaken) inner = <div style={{ flex: 1, borderRadius: 6, background: "#CBD5E1", margin: "4px 2px", padding: "6px 3px 0" }}><div style={{ height: 7, borderRadius: 3, background: "#93C5FD" }} /></div>;
      else inner = <div style={{ ...box, background: "#22C55E", color: "#FFFFFF" }}>P</div>;
    } else inner = <div style={{ ...box, borderRadius: 2, margin: "2px 0", background: "#3F588F", borderTop: "3px solid #DCE4F2" }} />;
    const sel = mode === "fix" && selected === id;
    const canTap = mode === "fix" || (mode === "live" && !gone && !isTaken);
    const st = { width: cellW, height: 42, boxSizing: "border-box", borderLeft: "2px solid #FFFFFF", padding: "0 3px", display: "flex", flexDirection: "column", outline: sel ? "3px solid #DC2626" : "none", outlineOffset: -3, cursor: canTap ? "pointer" : "default", flexShrink: 0 };
    return canTap
      ? <div key={id} role="button" tabIndex={0} aria-label={"Spot " + id} onClick={() => onTapSpot && onTapSpot(id)} onKeyDown={(e) => { if (e.key === "Enter" && onTapSpot) onTapSpot(id); }} style={st}>{inner}</div>
      : <div key={id} style={st}>{inner}</div>;
  }
  return (
    <div style={{ background: "#22335A", borderRadius: 16, padding: "8px 8px 12px" }}>
      <div style={{ overflowX: "auto" }}>
        {blocks(layout).map((b, bi) => (
          <div key={bi} style={{ paddingBottom: 12, marginBottom: 12, borderBottom: "2px dashed rgba(255,214,107,.7)", width: "max-content", minWidth: "100%" }}>
            {b.map((r) => {
              const cam = mode === "cams" ? cameraForRow(layout, r) : null;
              return (
                <div key={r} style={{ display: "flex", alignItems: "center", marginBottom: 3, borderLeft: cam ? "5px solid " + cam.color : "none", width: "max-content" }}>
                  {Array.from({ length: layout.perRow }, (_, c) => cell(r, c))}
                  <div style={{ width: 2, height: 42, background: "#FFFFFF" }} />
                  <span style={{ color: cam ? "#FFFFFF" : GOLD, background: cam ? cam.color : "transparent", fontWeight: 900, fontSize: 13, marginLeft: 6, minWidth: 18, textAlign: "center", borderRadius: 4 }}>{rowName(r)}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div style={{ display: "table", margin: "2px auto 0", background: GOLD, color: NAVY, fontWeight: 900, fontSize: 13, borderRadius: 8, padding: "5px 18px" }}>Entrance</div>
    </div>
  );
}

// The real camera photo. Open spots glow green, cars get a red box,
// the picked spot glows gold. Click a green spot to pick it.
function CameraView({ cam, pick, onPick, small, dim }) {
  const pct = (v, total) => (v / total) * 100 + "%", id = "cut" + useId().replace(/\W/g, ""), { cars, open } = photoSpots(cam);
  const at = (x1, y1, x2, y2) => ({ position: "absolute", left: pct(x1, cam.width), top: pct(y1, cam.height), width: pct(x2 - x1, cam.width), height: pct(y2 - y1, cam.height), boxSizing: "border-box" });
  return (
    <div style={{ position: "relative", width: "100%", aspectRatio: small ? "3 / 2" : undefined, borderRadius: small ? 8 : 12, overflow: "hidden", lineHeight: 0, marginBottom: small ? 0 : 6 }}>
      {!small && pick !== null && pick !== undefined && cam.preds[pick] && (
        <span style={{ position: "absolute", zIndex: 5, left: "calc(" + (cam.preds[pick].x / cam.width) * 100 + "% - 20px)", top: "calc(" + ((cam.preds[pick].y - cam.preds[pick].h / 2) / cam.height) * 100 + "% - 24px)", width: 40, height: 20, borderRadius: 6, background: GOLD, color: NAVY, fontWeight: 900, fontSize: 12, lineHeight: "20px", textAlign: "center", pointerEvents: "none" }}>
          {spotNames(cam)[pick]}
        </span>
      )}
      <img src={cam.uri} alt={cam.name + " camera photo"} style={{ ...(small ? { width: "100%", height: "100%", display: "block" } : { width: "100%", display: "block" }), }} />
      {dim && <span style={{ position: "absolute", zIndex: 6, top: 6, right: 6, background: "#E5E7EB", color: "#374151", borderRadius: 10, padding: "3px 8px", fontSize: 11, fontWeight: 900, lineHeight: 1.2 }}>Offline</span>}
      {/* Green for open spots, cut out wherever a car is in front of them */}
      <svg viewBox={`0 0 ${cam.width} ${cam.height}`} preserveAspectRatio="none" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }} aria-hidden="true">
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width={cam.width} height={cam.height}><rect width={cam.width} height={cam.height} fill="#fff" />{cars.map(([x, y, r, b], i) => <rect key={i} x={x} y={y} width={r - x} height={b - y} fill="#000" />)}</mask>
        <g mask={`url(#${id})`}>{open.map(({ i, shape }) => <polygon key={i} points={shape.join(" ")} fill={i === pick ? GOLD : "#22C55E"} fillOpacity={i === pick ? 0.55 : 0.45} stroke={i === pick ? GOLD : "#22C55E"} strokeWidth={small ? 1 : 3} vectorEffect="non-scaling-stroke" />)}</g>
      </svg>
      {cam.preds.map((p, i) => {
        const box = at(p.x - p.w / 2, p.y - p.h / 2, p.x + p.w / 2, p.y + p.h / 2);
        if (!p.empty) return <div key={i} style={{ ...box, border: (small ? 1 : 2) + "px solid #DC2626", pointerEvents: "none" }} />;
        if (small || !onPick) return null;
        return <div key={i} role="button" tabIndex={0} aria-label={"Open Spot " + (i + 1)} onClick={() => onPick(i)} onKeyDown={(e) => { if (e.key === "Enter") onPick(i); }} style={{ ...box, minWidth: 24, minHeight: 24, cursor: "pointer" }} />;
      })}
      {[[BLUE, "rgba(77,148,255,0.22)", cam.moving], [ORANGE, "rgba(255,159,46,0.22)", cam.offSpot || []]].map(([color, fill, list]) => list.map((b, i) => (
        <div key={color + i} style={{ ...at(...b), border: (small ? 1 : 3) + "px solid " + color, background: fill, pointerEvents: "none" }} />
      )))}
    </div>
  );
}

// Small "Diagram" box on the All tab: the real drawing of every camera, side by side.
function MiniDiagram({ cams }) {
  const cols = Math.ceil(Math.sqrt(cams.length));
  return (
    <div style={{ background: PAVED, borderRadius: 8, padding: 6, boxSizing: "border-box", width: "100%", aspectRatio: "3 / 2", overflow: "hidden", display: "grid", gap: 6, gridAutoRows: "minmax(0, 1fr)", gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {cams.map((c, n) => {
        const d = { ...lotDrawing(c, { width: 300, height: cams.length > 1 ? 210 : 200 }), font: 0 }, rest = n === cams.length - 1 ? cols - (n % cols) : 1; // the last camera fills its row
        return <svg key={c.key} viewBox={`0 0 ${d.width} ${d.height || 1}`} style={{ gridColumn: `span ${rest}`, width: "100%", height: "100%", minHeight: 0, display: "block" }} aria-hidden="true"><LotArt d={d} /></svg>;
      })}
    </div>
  );
}

// Diagram built from the camera: dark red with a car = taken, green = open, gold = your spot. Every spot has its name, like "F4".
// Every row sits where it is in the photo and leans the same way, and all spots are the same size.
// waiting = no camera yet, so every spot is gray with its name.
function CamDiagram({ cam, pick, onPick, waiting, cars }) {
  const [box, room] = useRoom({ width: 340 });
  // The whole lot is on the screen first, like the owner sees it. A wide lot also has a bigger view that slides sideways, with spots big enough to tap.
  const [near, setNear] = useState(false);
  const big = lotDrawing(cam, { width: room.width, most: 60, cars }, 30), wide = big.width > room.width + 1;
  const d = wide && !near ? lotDrawing(cam, { width: room.width, most: 60, cars }) : big;
  // The bigger view starts at the picked spot, or in the middle.
  useEffect(() => {
    if (!near || !box.current) return;
    const s = d.spots.find((x) => x.i === pick);
    box.current.scrollLeft = (s ? s.x : d.width / 2) - room.width / 2;
  }, [near]);
  return (
    <div style={{ background: PAVED, borderRadius: 14, boxSizing: "border-box", width: "100%", overflow: "hidden" }}>
      {!d.spots.length && <div style={{ color: "#FFFFFF", textAlign: "center", fontWeight: 700, padding: 20 }}>No Spots Found Yet</div>}
      <div ref={box} style={{ overflowX: "auto" }}>
        <svg width={d.width} height={d.height} style={{ display: "block" }} role="group" aria-label="Lot from above">
          <LotArt d={d} pick={pick} onPick={onPick} waiting={waiting} />
        </svg>
      </div>
      {wide && <button type="button" onClick={() => setNear(!near)} style={{ display: "block", width: "100%", minHeight: 44, border: "none", borderTop: "1px solid #41639F", borderRadius: 0, boxShadow: "none", background: "#2B4378", color: "#FFFFFF", fontSize: 14, fontWeight: 800, cursor: "pointer" }}>{near ? "Show The Whole Lot" : "Zoom In"}</button>}
    </div>
  );
}

// driver: opened from the driver side. Everyone gets the drawing there, never the camera, also an owner or team member who is looking for a spot.
export default function LotMap({ lot, onBack, canEdit, onEdit, driver }) {
  const [layout] = useState(() => loadLayout(lot));
  const [cams, setCams] = useState([]); // live cameras from the Lot Box
  const [tab, setTab] = useState(null); // "all" | camera key | "diagram"
  const [, setTick] = useState(0);
  const [pick, setPick] = useState(null); // { cam: key, i: spot number }
  const live = cams.length > 0;
  const [approved, setApproved] = useState([]); // a new lot: the spots its owner approved on the photo
  useEffect(() => {
    let alive = true;
    if (canEdit && !hasLayout(lot)) fetchApprovedSpots(lot.id).then((a) => { if (alive) setApproved(a); });
    return () => { alive = false; };
  }, [lot.id, canEdit]);

  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => {
    let alive = true;
    const pull = async () => { const c = await fetchLiveCams(lot.id, { photos: !driver }); if (alive) { setCams(c); setTick((n) => n + 1); } };
    pull();
    const t = setInterval(pull, 15000);
    return () => { alive = false; clearInterval(t); };
  }, [lot.id, driver]);

  const many = cams.length > 1;
  const photos = driver ? [] : cams.filter((c) => c.uri); // photos are only for the owner and their team; everyone else gets the diagram
  const keys = photos.map((c) => c.key);
  const curTab = tab === "diagram" || (tab === "all" && photos.length > 1) || keys.includes(tab) ? tab : photos.length > 1 ? "all" : keys[0] || "diagram";
  const curCam = photos.find((c) => c.key === curTab);
  // Same rule as the Live list: only cameras that scanned in the last 10 minutes and can see are counted.
  const camNow = camCounts(cams);
  const status = camStatus(cams); // "live" | "dark" | "offline" | null (no cameras)
  const ownerOpen = lot.owner_open_spots !== undefined ? lot.owner_open_spots : lot.open_spots;
  const ownerTotal = lot.owner_total_spots !== undefined ? lot.owner_total_spots : lot.total_spots;
  const byOwner = !status && ownerTotal > 0; // owner's numbers only for lots with no cameras
  // Never make a number up: with no camera and no owner count, the open spots are unknown.
  const noCount = status === "dark" || status === "offline" || (!status && !byOwner);
  const open = camNow && camNow.total > 0 ? camNow.open : ownerOpen || 0;
  const total = camNow && camNow.total > 0 ? camNow.total : ownerTotal;
  // Which cameras the guide speaks about. The drawing shows these cars to the owner, while the cameras are live.
  const shown = curCam ? [curCam] : curTab === "all" ? photos : curTab === "diagram" && canEdit && !driver && !noCount ? cams || [] : [];
  // Drivers get the drawing with open and taken spots only. Passing cars and cars outside a spot are for the owner and their team.
  const staff = !driver && (canEdit || photos.length > 0);
  const offSpot = staff ? shown.reduce((n, c) => n + c.offSpot.length, 0) : 0;
  const showsMoving = staff && shown.some((c) => c.moving.length > 0);
  const pickIn = (cam) => (pick && pick.cam === cam.key ? pick.i : null);
  const choose = (cam) => (i) => setPick({ cam: cam.key, i });
  const pickedCam = pick && cams.find((c) => c.key === pick.cam);
  // The picked spot. Maps can only drive to the lot, so the diagram covers the last part. Nobody holds the spot, so say so when it fills up.
  const old = noCount && live; // camera off: pick from its last scan, and the page says how old that is
  const noPick = noCount && !old;
  const spotName = pickedCam && !noPick ? spotNames(pickedCam)[pick.i] : null;
  const spotTaken = !!spotName && !pickedCam.preds[pick.i].empty;

  // Open spots, nearest first, camera by camera.
  const openSpots = () => (curCam ? [curCam, ...cams.filter((c) => c !== curCam)] : cams).flatMap((c) =>
    c.preds.map((p, i) => ({ cam: c.key, i, empty: p.empty, y: p.y + p.h / 2 })).filter((s) => s.empty).sort((a, b) => b.y - a.y));
  // First press: the nearest open spot. "Pick Another Spot": the next one, then around again.
  function takeMe() {
    if (noPick || !live) return;
    const list = openSpots(), at = pick ? list.findIndex((s) => s.cam === pick.cam && s.i === pick.i) : -1;
    if (!list.length) return alert("No open spots right now. Try again in a minute.");
    if (at >= 0 && list.length === 1) return alert("This is the only open spot right now.");
    const next = list[(at + 1) % list.length];
    setPick({ cam: next.cam, i: next.i });
    if (curTab !== "diagram" && keys.includes(next.cam)) setTab(next.cam);
    showSpot(next.cam);
  }
  // Bring the drawing with the picked spot onto the screen.
  function showSpot(key) {
    const el = driver && document.getElementById("lot-cam-" + key);
    if (el) el.scrollIntoView({ block: "start", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  const dirUrl = lot.latitude && lot.longitude ? "https://www.google.com/maps/dir/?api=1&destination=" + lot.latitude + "," + lot.longitude : null;
  const leg = (c, t) => <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13 }}><span style={{ width: 16, height: 16, borderRadius: 4, background: c, display: "block" }} />{t}</span>;
  const offline = status === "offline";
  const dark = status === "dark";
  const newest = live ? new Date(Math.max(...cams.map((c) => c.time.getTime()))) : null;
  const tabs = photos.length ? [...(photos.length > 1 ? [{ key: "all", name: "All" }] : []), ...photos.map((c) => ({ key: c.key, name: c.name })), { key: "diagram", name: "Diagram" }] : [];
  const pill = (on) => ({ minHeight: 44, padding: "0 16px", borderRadius: 22, border: "none", background: on ? GOLD : "#33528C", color: on ? NAVY : "#FFFFFF", fontSize: 14, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 });

  // Drivers keep these buttons on the screen, under the diagram, without scrolling.
  const pinned = driver && live;
  const going = !!spotName && !spotTaken; // a spot is picked: the green button is now the way there

  return (
    <div style={page}>
      <div style={{ ...col, ...(pinned ? { paddingBottom: spotName ? 310 : 160 } : {}) }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <button type="button" onClick={onBack} style={backBtn}>← Back</button>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, background: noCount || !live ? "#E5E7EB" : "#DDF5E5", color: noCount || !live ? "#374151" : "#0E6B2E", fontWeight: 800, fontSize: 12, borderRadius: 20, padding: "5px 10px" }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: noCount || !live ? "#6B7280" : GREEN, display: "block" }} />{offline ? "Camera Offline" : dark ? "Too Dark To See" : live ? (driver ? "Live Now" : "Live Camera") : "No Camera Yet"}
          </span>
        </div>
        <h1 style={titleSt}>{live ? "Live Lot View" : "Lot Details"}</h1>
        <div style={subSt}>{lot.name}{driver && lot.price ? " · $" + lot.price + "/Hour" : ""}</div>
        <div style={{ ...card, padding: "10px 0", marginBottom: 14 }}>
          {noCount ? (<>
            <div style={{ color: "#4B5563", fontSize: 24, fontWeight: 900 }}>Open Spots Unknown</div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{offline ? "Camera Offline Since " + lastSeenText(newest) : dark ? "Too Dark For The Camera To See" : "This Lot Has No Count Yet"}</div>
          </>) : (<>
            <div style={{ color: GREEN, fontSize: 24, fontWeight: 900 }}>{open} Spots Open</div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>Out Of {total}{byOwner ? " · Owner's Count" : ""}</div>
          </>)}
        </div>
        {live ? (
          <>
            <div className="no-scrollbar" style={{ display: "flex", gap: 6, overflowX: "auto", paddingBottom: 14, scrollbarWidth: "none" }}>
              {tabs.map((t) => <button key={t.key} type="button" aria-pressed={t.key === curTab} onClick={() => setTab(t.key)} style={pill(t.key === curTab)}>{t.name}</button>)}
            </div>
            {curTab === "all" && (
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
                {[...photos, { key: "diagram" }].map((c) => (
                  <button key={c.key} type="button" aria-label={"Open " + (c.name || "Diagram")} onClick={() => setTab(c.key)}
                    style={{ background: "transparent", border: "none", boxShadow: "none", padding: 0, cursor: "pointer", textAlign: "left", color: "#FFFFFF" }}>
                    {c.key === "diagram" ? (
                      <MiniDiagram cams={cams} />
                    ) : (
                      <div style={{ position: "relative" }}>
                        <CameraView cam={c} pick={pickIn(c)} small dim={noCount} />
                        {!noCount && <span style={{ position: "absolute", top: 6, right: 6, background: "#FFFFFF", borderRadius: 11, padding: "3px 8px", color: GREEN, fontSize: 11, fontWeight: 900 }}>
                          {c.preds.filter((p) => p.empty).length} Open
                        </span>}
                      </div>
                    )}
                    <div style={{ fontSize: 13, fontWeight: 800, marginTop: 4 }}>{c.name || "Diagram"}</div>
                  </button>
                ))}
              </div>
            )}
            {curCam && <CameraView cam={curCam} pick={pickIn(curCam)} onPick={noPick ? undefined : choose(curCam)} dim={noCount} />}
            {curTab === "diagram" && (
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
                <div style={{ color: noCount ? "#CBD5E1" : "#86EFAC", fontSize: 12, fontWeight: 700, textAlign: "center" }}>{noCount ? "From The Last Scan — Not Live Right Now" : "Built From The Camera — Same Spots"}</div>
                {cams.map((c) => (
                  <div key={c.key} id={"lot-cam-" + c.key} style={{ scrollMarginTop: 10 }}>
                    {many && <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>{c.name}</div>}
                    <CamDiagram cam={c} pick={pickIn(c)} onPick={noPick ? undefined : choose(c)} cars={canEdit && !driver && !noCount} />
                  </div>
                ))}
              </div>
            )}
            <div style={{ color: noCount ? "#CBD5E1" : "#86EFAC", fontSize: 12, fontWeight: 700, textAlign: "center", margin: "8px 0 14px" }}>
              {offline ? (photos.length ? "Last Photo From " : "Last Scan From ") + lastSeenText(newest) : dark ? "Counts Come Back When It's Light Enough" : "Updated " + agoText(newest) + "  •  " + (curTab === "all" ? "Tap A Camera To Open It Big" : "Tap A Green Spot To Pick It")}
            </div>
          </>
        ) : (
          <>
            <div style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.45, textAlign: "center", margin: "0 0 14px" }}>{canEdit ? "This is your lot drawing. It shows open and taken spots once a camera is connected." : byOwner ? "The owner updates this number. There's no camera here yet to show each spot." : "There's no camera here yet to show each spot."}</div>
            {canEdit && (approved.length ? approved.map((c) => <CamDiagram key={c.key} cam={c} waiting />) : <LotGrid layout={layout} mode="empty" />)}
          </>
        )}
        {live ? <div style={{ display: "flex", justifyContent: "center", gap: 18, margin: "12px 0 10px" }}>
          {leg("#22C55E", "Open")}{leg("#DC2626", "Taken")}{showsMoving && leg(BLUE, "Moving")}{offSpot > 0 && leg(ORANGE, offSpot + " Not In A Spot")}{leg(GOLD, "Your Spot")}
        </div> : <div style={{ height: 14 }} />}
        <div style={pinned ? { position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 5, background: NAVY, borderTop: "1px solid #33528C", padding: "10px 0 6px" } : undefined}>
        <div style={pinned ? { maxWidth: 380, margin: "0 auto", padding: "0 14px", boxSizing: "border-box" } : undefined}>
        {live && spotTaken && (
          <div role="status" style={card}>
            <div style={{ color: "#B42318", fontSize: 22, fontWeight: 900 }}>Spot {spotName} Was Just Taken</div>
            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>Press Take Me To A Spot to pick another one.</div>
          </div>
        )}
        {live && spotName && !spotTaken && (
          <div style={card}>
            <div style={{ color: NAVY, fontSize: 22, fontWeight: 900 }}>Your Spot: {spotName}</div>
            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>{(many ? pickedCam.name.replace(/ camera$/i, "") + " Camera • " : "") + "Row " + spotName.replace(/[0-9]/g, "")}{photos.length ? " • Same Spot On The Camera And The Diagram" : ""}</div>
            {lot.latitude && lot.longitude && <div style={{ fontSize: 13, fontWeight: 700, marginTop: 6, lineHeight: 1.4 }}>Maps takes you to the lot. Then use the diagram to find {spotName}. {old ? "This is from the last scan, " + lastSeenText(pickedCam.time) + ". It may have been taken since then." : "The spot isn't held for you."}</div>}
          </div>
        )}
        {live && !going && <button type="button" disabled={noPick} style={{ ...bigBtn(noPick ? "#64748B" : GREEN), ...(noPick ? { cursor: "default" } : {}) }} onClick={takeMe}>Take Me To A Spot</button>}
        {dirUrl && <a href={dirUrl} target="_blank" rel="noreferrer" style={bigBtn(going ? GREEN : "#3B6FE0")}>{going ? "Get Directions To Spot " + spotName : "Get Directions To Lot"}</a>}
        {live && going && <button type="button" style={bigBtn("#3B6FE0")} onClick={takeMe}>Pick Another Spot</button>}
        </div>
        </div>
        {canEdit && (
          <>
            <button type="button" style={bigBtn("#3B4F73")} onClick={onEdit}>Edit Lot Setup</button>
          </>
        )}
      </div>
    </div>
  );
}
