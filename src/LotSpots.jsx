import React, { useState, useEffect, useRef } from "react";
import { page, backBtn, titleSt, subSt, bigBtn, NAVY } from "./LotMap";
import { scanLot, kept, toCheck, compareText, newSpot, dotAt, tapTree } from "./lotScan";

// "How many spots does it have?" for a new lot: type it, let the AI scan a photo, or do both and compare.
// The owner checks every spot the AI isn't sure about before anything counts.

const GOLD = "#F5B800", GREEN = "#16A34A", SLATE = "#3B4F73";
const css = `
.ls-wrap{width:100%;max-width:380px;box-sizing:border-box;padding:14px;color:#fff;display:flex;flex-direction:column;align-items:center}
.ls-two{width:100%;display:flex;flex-direction:column;align-items:center;gap:18px}
.ls-side{width:100%;display:flex;flex-direction:column;align-items:center;gap:18px;text-align:center}
@media(min-width:900px){.ls-wrap{max-width:1130px;padding:24px 40px 40px}.ls-two{flex-direction:row;gap:36px;align-items:center;margin-top:10px}
.ls-pic{flex:0 0 62%}.ls-side{flex:1}}`;

// The photo, made smaller first so it sends fast.
async function shrink(file) {
  const url = URL.createObjectURL(file);
  const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = url; });
  const k = Math.min(1, 1920 / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement("canvas");
  c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  URL.revokeObjectURL(url);
  const blob = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.85));
  return { blob, url: URL.createObjectURL(blob), ratio: c.width / c.height };
}

function Photo({ photo, spots, active, onDot, onAdd, onPick, plants }) {
  if (!photo) return (
    <button type="button" onClick={onPick} style={{ width: "100%", aspectRatio: "2", borderRadius: 18, border: "2px dashed #7F95C4", background: "transparent", color: "#FFFFFF", cursor: "pointer", fontSize: 15, fontWeight: 700, lineHeight: 1.4, padding: 20 }}>
      <span style={{ display: "block", fontSize: 34 }}>📷</span>Add A Photo From Where<br />Your Camera Will Be
    </button>
  );
  const tap = (e) => { if (!onAdd) return; const r = e.currentTarget.getBoundingClientRect(); onAdd((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); };
  return (
    <div onClick={tap} style={{ position: "relative", width: `min(100%, ${Math.round(440 * photo.ratio)}px)`, aspectRatio: String(photo.ratio), margin: "0 auto", borderRadius: 18, overflow: "hidden", cursor: onAdd ? "crosshair" : "default" }}>
      <img src={photo.url} alt="Your lot" style={{ width: "100%", height: "100%", display: "block" }} />
      {plants && <svg viewBox={`0 0 1 ${1 / photo.ratio}`} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}>
        {plants.map(([x, y, r], i) => <circle key={i} cx={x} cy={y} r={Math.max(r, 0.014)} fill="rgba(34,197,94,.55)" stroke="#FFFFFF" strokeWidth=".003" />)}
      </svg>}
      {(plants ? [] : spots || []).map((s, i) => {
        if (!s.keep && i !== active) return null;
        const p = dotAt(s), q = !s.checked, on = i === active, size = on ? 30 : q ? 22 : 14;
        const dot = { position: "absolute", left: p.x + "%", top: p.y + "%", width: size, height: size, transform: "translate(-50%,-50%)", borderRadius: "50%", boxSizing: "border-box", border: (on ? 3 : 2) + "px solid #FFFFFF", background: q ? GOLD : s.keep ? "#22C55E" : "#DC2626", color: NAVY, fontSize: on ? 16 : 12, fontWeight: 900, lineHeight: 1, padding: 0, display: "flex", alignItems: "center", justifyContent: "center", zIndex: on ? 2 : 1 };
        return onDot && !onAdd
          ? <button key={i} type="button" aria-label={"Spot " + (i + 1)} onClick={(e) => { e.stopPropagation(); onDot(i); }} style={{ ...dot, cursor: "pointer", boxShadow: "none" }}>{q ? "?" : ""}</button>
          : <span key={i} style={dot}>{q ? "?" : ""}</span>;
      })}
    </div>
  );
}

export default function LotSpots({ start, onBack, onDone, again }) {
  const [view, setView] = useState("main"); // main, check, done, trees
  const [typed, setTyped] = useState(start && start.typed ? String(start.typed) : "");
  const [photo, setPhoto] = useState((start && start.photo) || null);
  const [spots, setSpots] = useState((start && start.spots) || null);
  const [plants, setPlants] = useState((start && start.plants) || []);
  const [treesOk, setTreesOk] = useState(!!(start && start.treesOk)); // trees are only used after the owner looked at them
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [active, setActive] = useState(-1);
  const [adding, setAdding] = useState(false);
  const file = useRef(null), alive = useRef(true), run = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { window.scrollTo(0, 0); }, [view]);

  const n = parseInt(typed, 10) || 0, count = kept(spots).length, left = toCheck(spots).length;
  const setNum = (v) => setTyped(v > 0 ? String(Math.min(5000, v)) : "");
  const pick = () => { if (!busy) file.current.click(); };

  async function onFile(e) {
    const f = e.target.files[0]; e.target.value = "";
    if (!f) return;
    const mine = ++run.current, here = () => alive.current && run.current === mine;
    setError(""); setSpots(null); setPlants([]); setBusy(true);
    try {
      const p = await shrink(f).catch(() => { throw new Error("That photo couldn't be opened. Try a JPG or PNG."); });
      if (!here()) return;
      setPhoto(p);
      const { spots: found, plants: trees } = await scanLot(p.blob, "image/jpeg", () => !here());
      if (!here()) return;
      if (!found.length) throw new Error("The AI didn't find any spots. Try again when more cars are parked, or type the number in.");
      setSpots(found); setPlants(trees); setTreesOk(false);
    } catch (err) { if (here()) setError(err.message); }
    if (here()) setBusy(false);
  }

  function openCheck() { setAdding(false); setActive(spots.findIndex((s) => !s.checked)); setView("check"); }
  function answer(keep) {
    const next = spots.map((s, i) => (i === active ? { ...s, keep, checked: true } : s));
    setSpots(next); setActive(next.findIndex((s) => !s.checked));
  }
  const finish = (total) => onDone({ total, typed: n || null, spots, photo, plants: treesOk ? plants : [], treesOk });
  const toDone = () => setView(plants.length && !treesOk ? "trees" : "done");

  const sub = { main: "How Many Spots Does It Have?", check: `${count} Spots  •  ${left} To Check`, done: "Your Spots Are Ready", trees: plants.length === 1 ? "1 Tree Or Bush" : `${plants.length} Trees And Bushes` }[view];
  const soft = { height: 44, borderRadius: 11, border: "none", background: "#EEF2F7", color: NAVY, fontWeight: 800, cursor: "pointer" };
  const half = { flex: 1, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 10 };
  const label = { fontSize: 15, fontWeight: 800, color: "#4B5563" };
  const big = { fontSize: 48, lineHeight: "56px", height: 56, fontWeight: 900, color: NAVY };
  const btn = (bg, more) => ({ ...bigBtn(bg), marginBottom: 0, ...more });
  const dotKey = (c) => <span style={{ width: 13, height: 13, boxSizing: "border-box", borderRadius: 7, background: c, border: "2px solid #FFFFFF" }} />;

  return (
    <div style={{ ...page, position: "fixed", inset: 0, zIndex: 3000, overflowY: "auto", alignItems: "flex-start" }}>
      <style>{css}</style>
      <div className="ls-wrap">
        <button type="button" style={{ ...backBtn, alignSelf: "flex-start", marginBottom: 14 }} onClick={() => (view === "main" ? onBack() : setView(view === "trees" && treesOk ? "done" : "main"))}>← Back</button>
        <h1 style={titleSt}>{view === "check" ? "Check Your Spots" : view === "trees" ? "Check Your Trees" : again ? "Rescan Your Lot" : "Add A New Lot"}</h1>
        <div style={subSt}>{sub}</div>
        <input ref={file} type="file" accept="image/*" onChange={onFile} aria-label="Lot photo" style={{ position: "absolute", width: 1, height: 1, opacity: 0 }} tabIndex={-1} />
        <div className="ls-two">
          <div className="ls-pic" style={{ width: "100%" }}>
            <Photo photo={photo} spots={spots} active={view === "check" ? active : -1} onPick={pick}
              onDot={view === "check" ? setActive : null}
              plants={view === "trees" ? plants : null}
              onAdd={view === "trees" ? (x, y) => setPlants(tapTree(plants, x, y, photo.ratio)) : view === "check" && adding ? (x, y) => { setSpots([...spots, newSpot(kept(spots), x, y)]); setAdding(false); } : null} />
          </div>
          <div className="ls-side">
            {view === "main" && (<>
              {spots && <div style={{ display: "flex", gap: 22, fontSize: 14, fontWeight: 700 }}>
                <span style={{ display: "flex", gap: 7, alignItems: "center" }}>{dotKey("#22C55E")}{count - left} {left ? "Sure" : "Spots"}</span>
                {left > 0 && <span style={{ display: "flex", gap: 7, alignItems: "center" }}>{dotKey(GOLD)}{left} To Check</span>}
              </div>}
              <div style={{ background: "#FFFFFF", borderRadius: 18, width: "100%", boxSizing: "border-box", padding: "20px 8px", display: "flex" }}>
                <div style={half}>
                  <label htmlFor="ls-num" style={label}>You Type</label>
                  <input id="ls-num" inputMode="numeric" value={typed} placeholder="0" onChange={(e) => setNum(parseInt(e.target.value.replace(/\D/g, ""), 10))}
                    style={{ ...big, width: "100%", boxSizing: "border-box", border: "none", background: "transparent", textAlign: "center", padding: 0, fontFamily: "inherit" }} />
                  <div style={{ display: "flex", gap: 10 }}>
                    <button type="button" aria-label="One less spot" style={{ ...soft, width: 54, fontSize: 22 }} onClick={() => setNum(n - 1)}>−</button>
                    <button type="button" aria-label="One more spot" style={{ ...soft, width: 54, fontSize: 22 }} onClick={() => setNum(n + 1)}>+</button>
                  </div>
                </div>
                <div style={{ width: 1, background: "#D9DCE3" }} />
                <div style={half}>
                  <div style={label}>AI Finds</div>
                  <div style={big}>{busy ? "..." : spots ? count : "?"}</div>
                  <button type="button" disabled={busy} style={{ ...soft, width: 122, fontSize: 14, background: GOLD, opacity: busy ? 0.6 : 1 }} onClick={pick}>{busy ? "Scanning..." : spots ? "Scan Again" : "Scan My Lot"}</button>
                </div>
              </div>
              <div role="status" style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.35, color: error ? "#FCA5A5" : "#FFFFFF" }}>
                {error || (busy ? "Finding Your Spots. This Can Take A Minute." : spots ? (n ? compareText(n, count) : "Check The Yellow Spots") : "Type It, Scan It, Or Do Both")}
              </div>
              {spots
                ? <button type="button" style={btn(GREEN)} onClick={() => (left ? openCheck() : toDone())}>{left ? `Check ${left} ${left === 1 ? "Spot" : "Spots"}` : "Next"}</button>
                : <button type="button" disabled={!n} style={btn(n ? GREEN : SLATE)} onClick={() => finish(n)}>Next</button>}
            </>)}
            {view === "check" && (<>
              {active >= 0 && spots[active] && !adding ? (
                <div style={{ background: "#FFFFFF", color: NAVY, borderRadius: 18, width: "100%", boxSizing: "border-box", padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ fontSize: 20, fontWeight: 900 }}>Is This A Parking Spot?</div>
                  <div style={{ fontSize: 14, fontWeight: 700 }}>Look at the biggest dot on the photo</div>
                  <div style={{ display: "flex", gap: 12 }}>
                    <button type="button" style={btn("#DC2626")} onClick={() => answer(false)}>No, Remove</button>
                    <button type="button" style={btn(GREEN)} onClick={() => answer(true)}>Yes, Keep</button>
                  </div>
                </div>
              ) : <div style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.35 }}>{adding ? "Tap The Photo Where The Spot Is" : left ? "Tap A Yellow Dot To Check It" : "All Checked. Tap Any Dot To Change It."}</div>}
              <button type="button" style={btn("transparent", { border: "2px solid #FFFFFF" })} onClick={() => setAdding(!adding)}>{adding ? "Cancel" : "+ Add A Spot It Missed"}</button>
              <button type="button" disabled={left > 0 || !count} style={btn(left || !count ? SLATE : GREEN)} onClick={toDone}>{left ? `${left} Left To Check` : "Next"}</button>
            </>)}
            {view === "done" && (<>
              <div style={{ background: "#FFFFFF", color: NAVY, borderRadius: 18, width: "100%", boxSizing: "border-box", padding: 24 }}>
                <div style={{ fontSize: 60, lineHeight: 1.1, fontWeight: 900, color: GREEN }}>{count}</div>
                <div style={{ fontSize: 20, fontWeight: 900 }}>{count === 1 ? "Spot In Your Lot" : "Spots In Your Lot"}</div>
                {n > 0 && n !== count && <div style={{ fontSize: 14, fontWeight: 700, marginTop: 8 }}>You typed {n}</div>}
              </div>
              <button type="button" style={btn(GREEN)} onClick={() => finish(count)}>Use {count} Spots</button>
              {n > 0 && n !== count && <button type="button" style={btn("transparent", { border: "2px solid #FFFFFF" })} onClick={() => finish(n)}>Use My {n} Instead</button>}
              {photo && <button type="button" style={btn("transparent", { border: "2px solid #FFFFFF" })} onClick={() => setView("trees")}>Add Or Remove Trees</button>}
            </>)}
            {view === "trees" && (<>
              <div style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.35 }}>Tap A Tree To Remove It<br />Tap An Empty Place To Add One</div>
              <button type="button" style={btn(GREEN)} onClick={() => { setTreesOk(true); setView("done"); }}>Done</button>
            </>)}
          </div>
        </div>
      </div>
    </div>
  );
}
