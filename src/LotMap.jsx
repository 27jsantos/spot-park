import React, { useState, useEffect } from "react";
import { defaultLayout, fixLayout, blocks, spotId, rowName, allSpots, cameraForRow, demoTaken, tickTaken, closestOpen } from "./lotLayout";
import { fetchLiveCams, camCounts, camStatus, agoText, lastSeenText, diagramRows, placeRow, nearestOpen, spotNames, ROW_LETTERS } from "./liveLot";

// Live Lot View (option 7): the lot drawn from above. Cars show where spots are taken,
// green "P" boxes show open spots. When a Lot Box camera is sending, it shows the real camera view instead.

export const NAVY = "#0d2c64";
const GREEN = "#16A34A";
const GOLD = "#F5B800";

export function loadLayout(lot) {
  try {
    const raw = window.localStorage.getItem("lotLayout:" + lot.id);
    if (raw) return fixLayout(JSON.parse(raw));
  } catch (e) {}
  return defaultLayout(lot);
}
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
    } else inner = <div style={{ ...box, background: "#64748B" }} />;
    const sel = mode === "fix" && selected === id;
    const canTap = mode === "fix" || (mode === "live" && !gone && !isTaken);
    const st = { width: cellW, height: 42, boxSizing: "border-box", borderLeft: "2px solid #FFFFFF", padding: "0 3px", display: "flex", flexDirection: "column", outline: sel ? "3px solid #DC2626" : "none", outlineOffset: -3, cursor: canTap ? "pointer" : "default", flexShrink: 0 };
    return canTap
      ? <div key={id} role="button" tabIndex={0} aria-label={"Spot " + id} onClick={() => onTapSpot && onTapSpot(id)} onKeyDown={(e) => { if (e.key === "Enter" && onTapSpot) onTapSpot(id); }} style={st}>{inner}</div>
      : <div key={id} style={st}>{inner}</div>;
  }
  return (
    <div style={{ background: "#4B5563", borderRadius: 16, padding: "8px 8px 12px" }}>
      <div style={{ overflowX: "auto" }}>
        {blocks(layout).map((b, bi) => (
          <div key={bi} style={{ marginBottom: 18 }}>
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
  const pct = (v, total) => (v / total) * 100 + "%";
  return (
    <div style={{ position: "relative", width: "100%", aspectRatio: small ? "3 / 2" : undefined, borderRadius: small ? 8 : 12, overflow: "hidden", lineHeight: 0, marginBottom: small ? 0 : 6 }}>
      {!small && pick !== null && pick !== undefined && cam.preds[pick] && (
        <span style={{ position: "absolute", zIndex: 5, left: "calc(" + (cam.preds[pick].x / cam.width) * 100 + "% - 20px)", top: "calc(" + ((cam.preds[pick].y - cam.preds[pick].h / 2) / cam.height) * 100 + "% - 24px)", width: 40, height: 20, borderRadius: 6, background: GOLD, color: NAVY, fontWeight: 900, fontSize: 12, lineHeight: "20px", textAlign: "center", pointerEvents: "none" }}>
          {spotNames(cam)[pick]}
        </span>
      )}
      <img src={cam.uri} alt={cam.name + " camera photo"} style={{ ...(small ? { width: "100%", height: "100%", display: "block" } : { width: "100%", display: "block" }), }} />
      {dim && <span style={{ position: "absolute", zIndex: 6, top: 6, right: 6, background: "#E5E7EB", color: "#374151", borderRadius: 10, padding: "3px 8px", fontSize: 11, fontWeight: 900, lineHeight: 1.2 }}>Offline</span>}
      {cam.preds.map((p, i) => {
        const box = { position: "absolute", left: pct(p.x - p.w / 2, cam.width), top: pct(p.y - p.h / 2, cam.height), width: pct(p.w, cam.width), height: pct(p.h, cam.height), boxSizing: "border-box" };
        const picked = i === pick;
        if (!p.empty) return <div key={i} style={{ ...box, border: (small ? 1 : 2) + "px solid #DC2626", pointerEvents: "none" }} />;
        const look = { border: (small ? 1 : 3) + "px solid " + (picked ? GOLD : "#22C55E"), background: picked ? "rgba(245,184,0,0.55)" : "rgba(34,197,94,0.45)" };
        if (small || !onPick) return <div key={i} style={{ ...box, ...look, pointerEvents: "none" }} />;
        return (
          <div key={i} role="button" tabIndex={0} aria-label={"Open Spot " + (i + 1)} onClick={() => onPick(i)} onKeyDown={(e) => { if (e.key === "Enter") onPick(i); }}
            style={{ ...box, ...look, minWidth: 24, minHeight: 24, cursor: "pointer" }} />
        );
      })}
    </div>
  );
}

// Small "Diagram" box on the All tab: a 4 by 8 lot picture (rows A-D, lane between B and C).
const MINI_GRID = ["TOTTTOTT", "TTOTTTTO", "OTTTOTTT", "TTTOTTOT"];
function MiniGrid() {
  const line = "1px solid rgba(255,255,255,0.8)";
  return (
    <div style={{ background: "#4B5563", borderRadius: 8, padding: 8, boxSizing: "border-box", width: "100%", aspectRatio: "3 / 2", overflow: "hidden", display: "flex", flexDirection: "column", justifyContent: "space-between" }}>
      {MINI_GRID.map((row, r) => (
        <div key={r} style={{ display: "contents" }}>
          {r === 2 && (
            <div style={{ display: "flex", justifyContent: "space-between", marginLeft: 14, height: 2 }}>
              {Array.from({ length: 8 }).map((_, k) => <div key={k} style={{ width: "6%", height: 2, background: "#F2D35B" }} />)}
            </div>
          )}
          <div style={{ display: "flex", alignItems: "stretch", flex: 1, maxHeight: "21%" }}>
            <div style={{ width: 14, color: GOLD, fontWeight: 900, fontSize: 9, display: "flex", alignItems: "center" }}>{"ABCD"[r]}</div>
            {row.split("").map((ch, i) => (
              <div key={i} style={{ flex: 1, padding: "0 1.5px", borderLeft: line, borderRight: i === 7 ? line : "none", display: "flex" }}>
                {ch === "O" ? (
                  <div style={{ flex: 1, borderRadius: 3, background: "#22C55E", color: "#FFFFFF", fontWeight: 900, fontSize: 9, display: "flex", alignItems: "center", justifyContent: "center" }}>P</div>
                ) : (
                  <div style={{ flex: 1, margin: "0 1px", borderRadius: 4, background: "#DC2626", padding: "3px 2px 0", boxSizing: "border-box" }}>
                    <div style={{ height: 3, borderRadius: 2, background: "#93C5FD" }} />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

// Diagram built from the camera: red cars = taken, green "P" = open (with its name, like "F4"),
// gold = your spot. Back row (A) on top, front row at the bottom by the Entrance.
function CamDiagram({ cam, pick, onPick, small, dim }) {
  const rows = diagramRows(cam);
  const rowH = small ? Math.max(6, Math.floor(100 / Math.max(1, rows.length)) - 2) : 52;
  return (
    <div style={{ background: "#4B5563", borderRadius: small ? 8 : 14, padding: small ? 6 : 10, boxSizing: "border-box", width: "100%", aspectRatio: small ? "3 / 2" : undefined, overflow: "hidden" }}>
      {rows.length === 0 && <div style={{ color: "#FFFFFF", textAlign: "center", fontWeight: 700, padding: 10 }}>No Spots Found Yet</div>}
      {rows.map((items, r) => (
        <div key={r} style={{ display: "flex", alignItems: "center", height: rowH, marginBottom: small ? 2 : 6 }}>
          <div style={{ position: "relative", flex: 1, height: rowH }}>
            {placeRow(items, cam.width, 1000, small ? 10 : 14, 90).map((it, k) => {
              const picked = it.i === pick;
              const name = (ROW_LETTERS[r] || "Z") + (k + 1);
              const pos = { position: "absolute", left: it.x / 10 + "%", top: small ? 1 : 4, width: it.w / 10 + "%", height: rowH - (small ? 3 : 8), boxSizing: "border-box" };
              const lane = !small && <div key={"l" + it.i} style={{ position: "absolute", left: "calc(" + it.x / 10 + "% - 3px)", top: 0, width: 1.5, height: rowH, background: "rgba(255,255,255,0.85)", pointerEvents: "none" }} />;
              if (!it.empty && !picked) {
                return [lane, (
                  <div key={it.i} style={{ ...pos, borderRadius: small ? 2 : 6, background: "#DC2626", padding: small ? 0 : "5px 3px 0", pointerEvents: "none" }}>
                    {!small && <div style={{ height: 6, borderRadius: 3, background: "#93C5FD" }} />}
                  </div>
                )];
              }
              const txt = picked ? NAVY : "#FFFFFF";
              const look = { ...pos, borderRadius: small ? 2 : 5, background: picked ? GOLD : "#22C55E", border: "none", padding: 0, color: txt, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", lineHeight: 1.1, overflow: "hidden" };
              const label = !small && (<><span style={{ fontWeight: 900, fontSize: 13 }}>P</span><span style={{ fontWeight: 800, fontSize: 9 }}>{name}</span></>);
              if (small || !onPick) return [lane, <div key={it.i} style={{ ...look, pointerEvents: "none" }}>{label}</div>];
              return [lane, <button key={it.i} type="button" aria-label={"Open Spot " + name} onClick={() => onPick(it.i)} style={{ ...look, cursor: "pointer" }}>{label}</button>];
            })}
          </div>
          {!small && <div style={{ width: 22, textAlign: "center", color: GOLD, fontWeight: 900, fontSize: 14 }}>{ROW_LETTERS[r] || "Z"}</div>}
        </div>
      ))}
      {!small && rows.length > 0 && (
        <div style={{ display: "flex", justifyContent: "center", marginTop: 4 }}>
          <span style={{ background: GOLD, color: NAVY, borderRadius: 8, padding: "5px 18px", fontWeight: 900, fontSize: 13 }}>Entrance</span>
        </div>
      )}
    </div>
  );
}

export default function LotMap({ lot, onBack, canEdit, onEdit }) {
  const [layout] = useState(() => loadLayout(lot));
  const [taken, setTaken] = useState(() => demoTaken(layout));
  const [target, setTarget] = useState(null);
  const [cams, setCams] = useState([]); // live cameras from the Lot Box
  const [tab, setTab] = useState(null); // "all" | camera key | "diagram"
  const [, setTick] = useState(0);
  const [pick, setPick] = useState(null); // { cam: key, i: spot number }
  const live = cams.length > 0;

  useEffect(() => {
    if (live) return; // demo cars stop moving once a real camera is showing
    const t = setInterval(() => setTaken((prev) => tickTaken(prev, layout, target)), 4000);
    return () => clearInterval(t);
  }, [layout, target, live]);
  useEffect(() => { window.scrollTo(0, 0); }, []);
  useEffect(() => {
    let alive = true;
    const pull = async () => { const c = await fetchLiveCams(lot.id); if (alive) { setCams(c); setTick((n) => n + 1); } };
    pull();
    const t = setInterval(pull, 15000);
    return () => { alive = false; clearInterval(t); };
  }, [lot.id]);

  const many = cams.length > 1;
  const photos = cams.filter((c) => c.uri); // photos are only for the owner and their team; everyone else gets the diagram
  const keys = photos.map((c) => c.key);
  const curTab = tab === "diagram" || (tab === "all" && photos.length > 1) || keys.includes(tab) ? tab : photos.length > 1 ? "all" : keys[0] || "diagram";
  const curCam = photos.find((c) => c.key === curTab);
  const spots = allSpots(layout);
  // Same rule as the Live list: only cameras that scanned in the last 10 minutes and can see are counted.
  const camNow = camCounts(cams);
  const status = camStatus(cams); // "live" | "dark" | "offline" | null (no cameras)
  const noCount = status === "dark" || status === "offline";
  const open = camNow ? camNow.open : spots.filter((id) => !taken.has(id)).length;
  const total = camNow ? camNow.total : spots.length;
  const pickIn = (cam) => (pick && pick.cam === cam.key ? pick.i : null);
  const choose = (cam) => (i) => setPick({ cam: cam.key, i });
  const pickedCam = pick && cams.find((c) => c.key === pick.cam);

  function takeMe() {
    if (noCount) return;
    if (live) {
      const order = curCam ? [curCam, ...cams.filter((c) => c !== curCam)] : cams;
      for (const c of order) {
        const i = nearestOpen(c);
        if (i !== null) { setPick({ cam: c.key, i }); if (curTab === "all") setTab(c.key); return; }
      }
      alert("No open spots right now. Try again in a minute."); return;
    }
    const id = closestOpen(layout, taken);
    if (!id) { alert("No open spots right now. Try again in a minute."); return; }
    setTarget(id);
  }
  const dirUrl = lot.latitude && lot.longitude ? "https://www.google.com/maps/dir/?api=1&destination=" + lot.latitude + "," + lot.longitude : null;
  const leg = (c, t) => <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13 }}><span style={{ width: 16, height: 16, borderRadius: 4, background: c, display: "block" }} />{t}</span>;
  const offline = status === "offline";
  const dark = status === "dark";
  const newest = live ? new Date(Math.max(...cams.map((c) => c.time.getTime()))) : null;
  const tabs = photos.length ? [...(photos.length > 1 ? [{ key: "all", name: "All" }] : []), ...photos.map((c) => ({ key: c.key, name: c.name })), { key: "diagram", name: "Diagram" }] : [];
  const pill = (on) => ({ minHeight: 44, padding: "0 16px", borderRadius: 22, border: "none", background: on ? GOLD : "#33528C", color: on ? NAVY : "#FFFFFF", fontSize: 14, fontWeight: 800, cursor: "pointer", whiteSpace: "nowrap", flexShrink: 0 });

  return (
    <div style={page}>
      <div style={col}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
          <button type="button" onClick={onBack} style={backBtn}>← Back</button>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6, background: noCount ? "#E5E7EB" : "#DDF5E5", color: noCount ? "#374151" : "#0E6B2E", fontWeight: 800, fontSize: 12, borderRadius: 20, padding: "5px 10px" }}>
            <span style={{ width: 8, height: 8, borderRadius: 4, background: noCount ? "#6B7280" : GREEN, display: "block" }} />{offline ? "Camera Offline" : dark ? "Too Dark To See" : live ? "Live Camera" : "Demo"}
          </span>
        </div>
        <h1 style={titleSt}>Live Lot View</h1>
        <div style={subSt}>{lot.name}</div>
        <div style={{ ...card, padding: "10px 0", marginBottom: 14 }}>
          {noCount ? (<>
            <div style={{ color: "#4B5563", fontSize: 24, fontWeight: 900 }}>Open Spots Unknown</div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>{offline ? "Camera Offline Since " + lastSeenText(newest) : "Too Dark For The Camera To See"}</div>
          </>) : (<>
            <div style={{ color: GREEN, fontSize: 24, fontWeight: 900 }}>{open} Spots Open</div>
            <div style={{ fontSize: 13, fontWeight: 700 }}>Out Of {total}</div>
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
                      <MiniGrid />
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
            {curCam && <CameraView cam={curCam} pick={pickIn(curCam)} onPick={noCount ? undefined : choose(curCam)} dim={noCount} />}
            {curTab === "diagram" && (
              <div style={{ display: "grid", gap: 14 }}>
                <div style={{ color: noCount ? "#CBD5E1" : "#86EFAC", fontSize: 12, fontWeight: 700, textAlign: "center" }}>{noCount ? "From The Last Scan — Not Live Right Now" : "Built From The Camera — Same Spots"}</div>
                {cams.map((c) => (
                  <div key={c.key}>
                    {many && <div style={{ fontSize: 14, fontWeight: 800, marginBottom: 4 }}>{c.name}</div>}
                    <CamDiagram cam={c} pick={pickIn(c)} onPick={noCount ? undefined : choose(c)} dim={noCount} />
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
            <div style={{ color: "#FBBF24", fontSize: 12, fontWeight: 700, textAlign: "center", marginBottom: 10 }}>Demo Mode — Cars Move On Their Own Until Cameras Are Connected. Only You Can See This.</div>
            <LotGrid layout={layout} mode="live" taken={taken} target={target} onTapSpot={setTarget} />
          </>
        )}
        <div style={{ display: "flex", justifyContent: "center", gap: 18, margin: "12px 0 10px" }}>
          {leg("#22C55E", "Open")}{leg(live ? "#DC2626" : "#CBD5E1", "Taken")}{leg(GOLD, "Your Spot")}
        </div>
        {live && !noCount && pickedCam && (
          <div style={card}>
            <div style={{ color: NAVY, fontSize: 22, fontWeight: 900 }}>Your Spot: {spotNames(pickedCam)[pick.i]}</div>
            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>{(many ? pickedCam.name.replace(/ camera$/i, "") + " Camera • " : "") + "Row " + String(spotNames(pickedCam)[pick.i] || "").replace(/[0-9]/g, "")}{photos.length ? " • Same Spot On The Camera And The Diagram" : ""}</div>
          </div>
        )}
        {!live && target && (
          <div style={card}>
            <div style={{ color: NAVY, fontSize: 22, fontWeight: 900 }}>Spot {target}</div>
            <div style={{ fontSize: 13, fontWeight: 700, marginTop: 2 }}>Row {target.split("-")[0]} • Tap Another Green Spot To Change It</div>
          </div>
        )}
        <button type="button" disabled={noCount} style={{ ...bigBtn(noCount ? "#64748B" : GREEN), ...(noCount ? { cursor: "default" } : {}) }} onClick={takeMe}>Take Me To A Spot</button>
        {dirUrl && <a href={dirUrl} target="_blank" rel="noreferrer" style={bigBtn("#3B6FE0")}>Get Directions To Lot</a>}
        {canEdit && (
          <>
            <button type="button" style={bigBtn("#3B4F73")} onClick={onEdit}>Edit Lot Setup</button>
          </>
        )}
      </div>
    </div>
  );
}
