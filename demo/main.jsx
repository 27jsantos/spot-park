// A demo of the owner website with example lots. No login, nothing is saved.
// Opened by itself it is the demo. Inside the owner website (src/ExampleDesk.jsx) its buttons do the real thing.
import "./clock"; // first, before anything looks at the time
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "../src/index.css";
import OwnerDesk from "../src/OwnerDesk";
import { demoUser } from "./client";

window.confirm = () => true;

// The name of the signed-in owner when this runs inside our own site, otherwise null.
let owner = null;
try { owner = window.frameElement?.dataset.owner ?? null; } catch { /* another site's frame */ }
const tell = (parkAura, page) => window.parent.postMessage({ parkAura, page }, window.location.origin);
const REAL = { "Add A New Lot": ["add"], "Driver Side": ["driver"], "Log Out": ["logout"] };

// Buttons that need the real site just say so here.
const SKIP = {
  "Add A New Lot": "On the real site, this is where you add a lot: address, spots, price and camera.",
  "Set Up Lot Map": "With your own lots, this is where you mark the parking spots.",
  "Save As PDF": "With your own lots, this saves the report as a PDF.",
  "Download For Excel": "With your own lots, this downloads the report for Excel.",
  "Driver Side": "On the real site, this opens the map drivers use.",
  "Log Out": "This is a demo, so there is nothing to log out of.",
};

// The blue "Demo" line has its own row at the top, so it never covers anything.
const BAR = `.demo-bar{position:sticky;top:0;z-index:1100;height:30px;display:flex;align-items:center;justify-content:center;background:#5CE1FF;color:#06152F;font:600 14px/1 "Chakra Petch",sans-serif}
.ow{min-height:calc(100dvh - 30px)}
@media (min-width:821px) and (min-height:561px){.ow-wall{height:calc(100dvh - 30px)}}
@media (min-width:821px){.ow-side{top:30px;height:calc(100dvh - 30px)}}`;

// The example photos show every car, so the labels sit under the picture instead of on top of it.
const LABELS = `.ow-duo .ow-view:has(.ow-cam){display:grid;grid-template:minmax(0,1fr) auto/1fr auto;aspect-ratio:auto;align-items:center}
.ow-duo .ow-view:has(.ow-cam) .ow-cam{position:relative;grid-area:1/1/2/3;height:auto;aspect-ratio:2/1}
.ow-duo .ow-view .ow-scan{grid-area:1/1/2/3}
.ow-duo .ow-view:has(.ow-cam) .ow-tag,.ow-duo .ow-view .ow-keys{position:static;background:none;padding:9px 14px}
.ow-wall .ow-view:has(.ow-cam) .ow-cam{height:100%;aspect-ratio:auto}
@media (max-width:600px){.ow-duo .ow-view:has(.ow-cam) .ow-tag,.ow-duo .ow-view .ow-keys{padding:9px 10px;font-size:12px;gap:10px;white-space:nowrap}}`;

// The photos of the example lots need this credit wherever they are shown.
const CREDIT = `.demo-credit{margin:0;padding:14px 16px;background:#070F24;color:#A9BCDD;font:500 13px/1.6 "Chakra Petch",sans-serif;text-align:center}
.demo-credit a{color:#5CE1FF;text-decoration:underline}
@media (min-width:821px){.demo-credit{padding-left:236px}}`;

function Demo() {
  const [note, setNote] = useState("");
  useEffect(() => {
    const click = (e) => {
      const label = e.target.closest?.("button")?.textContent.trim();
      if (owner && REAL[label]) { e.preventDefault(); e.stopPropagation(); tell(...REAL[label]); return; }
      const text = SKIP[label];
      if (text) { e.preventDefault(); e.stopPropagation(); }
      setNote(text || "");
    };
    document.addEventListener("click", click, true);
    return () => document.removeEventListener("click", click, true);
  }, []);
  // Keep the address bar of the real page in step, so refresh stays on the same page.
  useEffect(() => {
    if (!owner) return;
    const moved = () => tell("page", window.location.hash.replace("#owner/", "") || "overview");
    window.addEventListener("hashchange", moved);
    return () => window.removeEventListener("hashchange", moved);
  }, []);
  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(""), 5000); return () => clearTimeout(t); }, [note]);
  const box = { position: "fixed", zIndex: 50, background: "#5CE1FF", color: "#06152F", font: '600 14px/1.4 "Chakra Petch",sans-serif', borderRadius: 3, pointerEvents: "none" };
  return (
    <>
      {!owner && <><style>{BAR}</style><div className="demo-bar">Demo: Example Lots And Numbers</div></>}
      <OwnerDesk inExample user={demoUser} name={owner || "Demo Owner"} adding={null} onAddLot={() => {}} onStopAdding={() => {}} onDriverSide={() => {}} onLogOut={() => {}} />
      <style>{LABELS + CREDIT}</style>
      <p className="demo-credit">Example lot photos: <a href="https://web.inf.ufpr.br/vri/databases/parking-lot-database/" target="_blank" rel="noopener noreferrer">PKLot dataset</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>, edited</p>
      <div role="status" style={note ? { ...box, left: "50%", bottom: 56, transform: "translateX(-50%)", width: "max-content", maxWidth: "calc(100vw - 32px)", padding: "12px 18px", fontSize: 16, textAlign: "center" } : undefined}>{note}</div>
    </>
  );
}
createRoot(document.getElementById("root")).render(<Demo />);
