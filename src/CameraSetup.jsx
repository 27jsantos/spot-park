import React, { useState, useEffect, useRef } from "react";
import { page, col, backBtn, titleSt, subSt, bigBtn, NAVY } from "./LotMap";
import LotSpots from "./LotSpots";
import { saveRescan } from "./lotRescan";
import { CAMERA_PRICE, cameraSees, confirmedSpots, linkCode, linkStatus, showCode, stage } from "./lotBox";

// "Camera Counts For Me", for a lot that is already saved. Same as CameraSetup.js in the app.
// scan (the AI finds the spots, the host confirms them) -> ready -> code -> linked -> live
const STEPS = ["Open the Park Aura software on a computer at your lot", "Type this code", "Tick the cameras that see parking"];
const HELP = "mailto:parkauraapp@gmail.com?subject=Park%20Aura%20Camera%20Setup";
const full = { ...page, position: "fixed", inset: 0, zIndex: 3000, overflowY: "auto" };
const box = { background: "#FFFFFF", color: NAVY, borderRadius: 18, padding: 20, textAlign: "center", width: "100%", boxSizing: "border-box" };
const small = { fontSize: 15, fontWeight: 700, color: "#4B5563", marginTop: 8, lineHeight: 1.4 };

function Big({ label, outline, disabled, onPress }) {
  return <button type="button" disabled={disabled} onClick={onPress} style={{ ...bigBtn(outline ? "transparent" : "#16A34A"), border: outline ? "2px solid #FFFFFF" : "none", marginBottom: 0, opacity: disabled ? 0.6 : 1 }}>{label}</button>;
}
const Card = ({ big, title, children }) => (
  <div role="status" style={{ ...box, padding: "28px 20px" }}>
    {!!big && <div style={{ fontSize: 56, lineHeight: 1.1, fontWeight: 900, color: "#0E7A35" }}>{big}</div>}
    <div style={{ fontSize: 21, fontWeight: 900, marginTop: 8 }}>{title}</div>
    {!!children && <div style={small}>{children}</div>}
  </div>
);

export default function CameraSetup({ lot, onDone }) {
  const [at, setAt] = useState(""); // "" = still looking
  const [spots, setSpots] = useState(0); // the number the host confirmed
  const [sees, setSees] = useState(null);
  const [code, setCode] = useState("");
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const since = useRef(0), alive = useRef(true);

  async function look() {
    setError("");
    try {
      const [cam, n] = [await cameraSees(lot.id), await confirmedSpots(lot.id)];
      if (!alive.current) return;
      setSpots(n); setSees(cam); setAt(cam ? "live" : n ? "ready" : "scan");
    } catch (e) { if (alive.current) setError(e.message); }
  }
  useEffect(() => { alive.current = true; look(); return () => { alive.current = false; }; }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirm(r) {
    setScanning(false);
    if (!r.spots) { setError("The camera needs a scan. Press Scan My Lot there, then confirm the spots."); return; }
    setBusy(true); setError("");
    try {
      const saved = await saveRescan(lot, r);
      if (!saved.drawn) throw new Error("Couldn't save the spots. Check your internet and scan again.");
      if (alive.current) { setSpots(saved.total); setAt("ready"); }
    } catch (e) { if (alive.current) setError(e.message); }
    if (alive.current) setBusy(false);
  }

  async function getCode() {
    setBusy(true); setError("");
    try {
      const r = await linkCode(lot.id);
      if (alive.current) { since.current = Date.parse(r.until) - 60 * 60 * 1000; setCode(r.code); setAt("code"); }
    } catch (e) { if (alive.current) setError(e.message); }
    if (alive.current) setBusy(false);
  }

  useEffect(() => {
    if (at !== "code" && at !== "linked") return undefined;
    const t = setInterval(async () => {
      try {
        const now = stage(await linkStatus(lot.id), since.current);
        const cam = now === "live" ? await cameraSees(lot.id) : null;
        if (alive.current && now !== at) { setSees(cam); setAt(now); }
      } catch { /* one missed answer is fine, it asks again */ }
    }, 5000);
    return () => clearInterval(t);
  }, [at, code, lot.id]);

  if (scanning) return <LotSpots again onBack={() => setScanning(false)} onDone={confirm} />;
  return (
    <div style={full}>
      <div style={{ ...col, minHeight: "100vh", display: "flex", flexDirection: "column" }}>
        <button type="button" style={{ ...backBtn, alignSelf: "flex-start", marginBottom: 14 }} onClick={onDone}>← Back</button>
        <h1 style={titleSt}>Camera Counts For Me</h1>
        <div style={subSt}>{lot.name}</div>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-evenly", gap: 16 }}>
          {!at && (error ? <Big label="Try Again" onPress={look} /> : <div style={{ textAlign: "center", fontWeight: 700 }}>Loading...</div>)}
          {at === "scan" && (<>
            <Card title="First, Scan Your Lot">Use a photo from where your camera will be. The AI finds the spots, then you confirm the number.</Card>
            <Big label={busy ? "Saving..." : "Scan My Lot"} disabled={busy} onPress={() => { setError(""); setScanning(true); }} />
          </>)}
          {at === "ready" && (<>
            <Card big={spots} title={spots === 1 ? "Spot, Confirmed By You" : "Spots, Confirmed By You"}>{CAMERA_PRICE}</Card>
            <Big label={busy ? "One Moment..." : "Get My Camera Code"} disabled={busy} onPress={getCode} />
            <Big outline label="Scan Again" disabled={busy} onPress={() => { setError(""); setScanning(true); }} />
          </>)}
          {at === "code" && (<>
            <div style={{ ...box, textAlign: "left", display: "flex", flexDirection: "column", gap: 14 }}>
              {STEPS.map((t, i) => <div key={t} style={{ display: "flex", gap: 12, alignItems: "center", fontSize: 16, fontWeight: 800, lineHeight: 1.3 }}><span style={{ flex: "0 0 30px", height: 30, borderRadius: 15, background: NAVY, color: "#FFFFFF", display: "flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</span>{t}</div>)}
            </div>
            <div style={box}>
              <div style={{ ...small, marginTop: 0 }}>Your Code</div>
              <div aria-live="polite" style={{ fontSize: 38, fontWeight: 900, letterSpacing: 3, margin: "6px 0" }}>{showCode(code)}</div>
              <div style={{ ...small, marginTop: 0 }}>Works once, for 1 hour</div>
            </div>
            <Big outline label="Get A New Code" disabled={busy} onPress={getCode} />
          </>)}
          {at === "linked" && <Card big="🔗" title="Your Computer Is Linked">Finish on that computer: find your cameras and tick them.</Card>}
          {at === "live" && <Card big="✅" title="Your Camera Is Counting">{!sees || !sees.total ? "It will count when it can see the lot." : !spots ? `The camera sees ${sees.total} spots.` : sees.total === spots ? `It sees all ${spots} spots you confirmed.` : `It sees ${sees.total} spots and you confirmed ${spots}. Move the camera if it can't see the whole lot.`}</Card>}
          {error && <div role="alert" style={{ color: "#FCA5A5", fontWeight: 700, textAlign: "center" }}>{error}</div>}
          {at && <Big outline={at !== "live"} label={at === "live" ? "Done" : "I'll Finish Later"} onPress={onDone} />}
          {at && at !== "live" && <a href={HELP} style={{ color: "#FFFFFF", fontSize: 15, fontWeight: 700, textAlign: "center", padding: "10px 0" }}>No camera or software yet? Email us</a>}
        </div>
      </div>
    </div>
  );
}
