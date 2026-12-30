// Public front page (website): what Park Aura is, for businesses and drivers.
// Shown to visitors who aren't signed in. "Log In" opens the normal sign-in screen.
import React, { useEffect, useState } from "react";
import Pricing from "./Pricing";
import { LIMITS, saveDemo } from "./demoRequest";

const G = "#22C55E";
const NAVY = "#0d2c64";
const DEEP = "#0B2350";
const CARD = "#1A4286";
const LINE = "#5577B5";
const MUTED = "#E6ECF8";
const EMAIL = "parkauraapp@gmail.com";

const BIZ = [
  ["Live Occupancy", "Cameras count open and taken spots every few seconds, across every lot you run."],
  ["Reports Your Team Uses", "Fullest times, average stay, cars in and passing traffic, by day, week and month."],
  ["Fill More Spaces", "Drivers see your open spots in the Park Aura app and go straight to them."],
];
// The two sides of Park Aura. Hosts see their camera; drivers only ever get the counts and the drawing.
const HOST = [
  ["Live Cameras", "Your own lot, with open spots in green."],
  ["All Your Numbers", "How full, cars in and average stay."],
  ["Easy Reports", "Save them as a PDF or for Excel."],
];
const DRV = [
  ["One Live Map", "See how many spots are open now."],
  ["Spot By Spot", "Open spots are green on the drawing."],
  ["Take Me To A Spot", "One tap picks the closest open spot."],
];
const STEPS = [
  ["Camera", "A camera that can see the lot. Have one already? We check it first."],
  ["Lot Box", "A small computer on site finds every car and open spot."],
  ["Dashboard + App", "Owners see the numbers. Drivers see the open spots."],
];

const css = `
.lp{font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Inter,Roboto,sans-serif;color:#fff;background:${NAVY}}
.lp *{box-sizing:border-box}
.lp-wrap{max-width:1180px;margin:0 auto;padding:0 28px}
.lp-nav{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:18px 0;gap:16px}
.lp-nav>b{text-align:left;white-space:nowrap}
.lp-nav>.lp-btn{justify-self:end;white-space:nowrap}
.lp-nav-price{display:none}
.lp-links{display:flex;gap:26px;font-size:15px;font-weight:600}
.lp-links a{color:#fff;text-decoration:none}
.lp-btn{display:inline-flex;align-items:center;justify-content:center;min-height:46px;padding:0 20px;border-radius:10px;font-weight:800;font-size:15px;border:none;cursor:pointer;text-decoration:none;box-shadow:none!important}
.lp-hero{position:relative;min-height:640px;overflow:hidden;background:${NAVY}}
.lp-hero img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.lp-shade{position:absolute;inset:0;background:linear-gradient(90deg,rgba(9,30,72,.94) 0%,rgba(9,30,72,.72) 50%,rgba(9,30,72,.25) 100%)}
.lp-h1{font-size:clamp(36px,5.2vw,58px);font-weight:800;line-height:1.06;margin:16px 0}
.lp-h2{font-size:clamp(26px,3vw,34px);font-weight:800;line-height:1.15;margin:8px 0 22px}
.lp-p{color:${MUTED};font-size:18px;line-height:1.55}
.lp-grid3{display:grid;grid-template-columns:repeat(3,1fr);gap:18px}
.lp-card{background:${CARD};border:1.5px solid ${LINE};border-radius:14px;padding:22px}
.lp-two{max-width:1376px;margin:0 auto;padding:0 28px;display:grid;grid-template-columns:1.32fr 1fr;gap:24px}
.lp-side{min-width:0;display:flex;flex-direction:column;align-items:center;text-align:center;border-radius:24px;padding:34px 26px 30px;scroll-margin-top:16px}
.lp-side h3{font-size:clamp(28px,3vw,36px);font-weight:800;line-height:1.1;margin:0}
.lp-side>p{margin:10px 0 26px;font-size:17px;line-height:1.45;color:${MUTED}}
.lp-host{background:radial-gradient(90% 60% at 50% 34%,#123B78 0%,#081A3E 62%,#061430 100%);border:2px solid #DCE9FF}
.lp-host h3{color:#5CE1FF}
.lp-drive{background:radial-gradient(90% 60% at 50% 34%,#123B78 0%,#081A3E 62%,#061430 100%);border:2px solid #DCE9FF}
.lp-drive h3{color:#FFD60A}
.lp-show{width:100%;flex:1;display:flex;align-items:center;justify-content:center}
.lp-show img{display:block;width:100%;height:auto}
.lp-screen{flex:1;min-width:0;margin-right:-12px;border:9px solid #02091A;border-radius:14px;overflow:hidden;box-shadow:0 0 0 1.5px #8FB4F5,0 0 40px rgba(76,130,242,.4),0 24px 50px rgba(0,0,0,.5)}
.lp-phone{position:relative;flex:none;border:7px solid #02091A;border-radius:32px;overflow:hidden;background:${NAVY};box-shadow:0 0 0 1.5px #8FB4F5,0 0 40px rgba(76,130,242,.4),0 24px 50px rgba(0,0,0,.5)}
.lp-host .lp-phone{width:32%}
.lp-drive .lp-show{gap:18px}
.lp-drive .lp-phone{width:calc(50% - 9px);max-width:270px}
.lp-eg{font-size:13px;color:#D5E1F7;margin:16px 0 0}
.lp-points{width:100%;display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:22px}
.lp-points b{display:block;font-size:clamp(14px,1.15vw,16px);margin-bottom:4px}
.lp-points span{display:block;color:${MUTED};font-size:14px;line-height:1.45;text-wrap:balance}
.lp-cta{display:flex;flex-wrap:wrap;justify-content:center;gap:12px;margin-top:24px}
.lp-sec{padding:64px 0}
.lp-input{width:100%;background:#fff;color:#000;border:none;border-radius:10px;padding:14px;font-size:16px}
@media (max-width: 1080px){
  .lp-two{grid-template-columns:1fr;max-width:760px}
}
@media (max-width: 820px){
  .lp-links{display:none}
  .lp-nav{gap:10px;margin:0 -8px}
  .lp-nav>.lp-btn{padding:0 12px;font-size:14px}
  .lp-nav-price{display:inline-flex;white-space:nowrap;align-items:center;min-height:46px;color:#fff;font-size:15px;font-weight:700;text-decoration:none}
  .lp-grid3{grid-template-columns:1fr}
  .lp-two{padding:0 14px;gap:18px}
  .lp-side{padding:28px 16px 26px;border-radius:20px}
  .lp-drive .lp-show{gap:12px}
  .lp-drive .lp-phone{width:calc(50% - 6px)}
  .lp-points{grid-template-columns:1fr;gap:14px}
  .lp-points b{font-size:17px}
  .lp-points span{font-size:15px}
  .lp-hero{min-height:600px}
  .lp-shade{background:linear-gradient(180deg,rgba(9,30,72,.75) 0%,rgba(9,30,72,.92) 70%)}
  .lp-badge{display:none}
  .lp-foot{justify-content:center!important;text-align:center}
}
@media (max-width: 560px){
  .lp-host .lp-show{flex-direction:column}
  .lp-screen{flex:none;width:100%;margin:0;border-width:6px}
  .lp-host .lp-phone{width:62%;margin-top:18px}
  .lp-phone{border-width:5px;border-radius:24px}
}
@media (max-width: 359px){
  .lp-nav>b{font-size:18px!important}
  .lp-nav{gap:8px}
  .lp-nav-price{font-size:13px}
  .lp-nav>.lp-btn{padding:0 9px;font-size:13px}
}`;

function Points({ list }) {
  return <div className="lp-points">{list.map(([t, d]) => <div key={t}><b>{t}</b><span>{d}</span></div>)}</div>;
}

export default function Landing({ onLogIn }) {
  const [f, setF] = useState({ name: "", company: "", email: "", lots: "" });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const [sent, setSent] = useState(""); // "" | "busy" | "yes" | "no" (not saved)

  async function sendDemo(e) {
    e.preventDefault();
    if (sent === "busy") return;
    setSent("busy");
    setSent((await saveDemo(f)) ? "yes" : "no");
  }

  // "#pricing" opens the pricing page. Any other menu link goes back to the front page, at that section.
  const [hash, setHash] = useState(() => window.location.hash);
  useEffect(() => {
    const onHash = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const onPricing = hash === "#pricing";
  useEffect(() => {
    if (onPricing) { window.scrollTo(0, 0); return; }
    const spot = hash.length > 1 && document.getElementById(hash.slice(1));
    if (spot) spot.scrollIntoView();
  }, [hash, onPricing]);

  const priceColor = onPricing ? "#6EE7A0" : "#fff";
  const nav = (
    <nav className="lp-nav">
      <b style={{ fontSize: 22, fontFamily: "Georgia, serif", fontStyle: "italic" }}><a href="#" style={{ color: "#fff", textDecoration: "none" }}>Park Aura</a></b>
      <div className="lp-links">
        <a href="#business">For Businesses</a>
        <a href="#drivers">For Drivers</a>
        <a href="#how">How It Works</a>
        <a href="#pricing" style={{ color: priceColor }}>Pricing</a>
        <a href="#login" onClick={(e) => { e.preventDefault(); onLogIn("owner"); }}>Log In</a>
      </div>
      <a className="lp-nav-price" href="#pricing" style={{ color: priceColor }}>Pricing</a>
      <a className="lp-btn" href="#demo" style={{ background: G, color: "#06213F" }}>Request A Demo</a>
    </nav>
  );
  const footer = (
    <footer style={{ background: "#071735", padding: "26px 0", color: MUTED, fontSize: 14 }}>
      <div className="lp-wrap lp-foot" style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <span>© {new Date().getFullYear()} Park Aura</span>
        <span><a href="/privacy.html" style={{ color: MUTED }}>Privacy</a> · <a href="/terms.html" style={{ color: MUTED }}>Terms</a> · <a href="/support.html" style={{ color: MUTED }}>Support</a> · <a href="/security.html" style={{ color: MUTED }}>Security</a> · {EMAIL}</span>
      </div>
    </footer>
  );

  if (onPricing) return <div className="lp" style={{ minHeight: "100vh", background: "#071735" }}><style>{css}</style><Pricing nav={nav} />{footer}</div>;

  return (
    <div className="lp">
      <style>{css}</style>

      {/* Top: the live camera photo */}
      <section className="lp-hero">
        <img src="/landing/hero.jpg" alt="Parking lot camera view with open spots in green and taken spots in red" />
        <div className="lp-shade" />
        <div className="lp-wrap" style={{ position: "relative" }}>
          {nav}
          <div style={{ maxWidth: 620, padding: "90px 0 80px" }}>
            <span style={{ background: "rgba(34,197,94,.18)", color: "#6EE7A0", borderRadius: 20, padding: "6px 12px", fontWeight: 800, fontSize: 13 }}>● LIVE CAMERA</span>
            <h1 className="lp-h1">Your lot, counted<br />every few seconds.</h1>
            <p className="lp-p">Green spots are open. Red spots are taken. Your team sees it in the dashboard. Drivers see the open spots in the app.</p>
            <div style={{ display: "flex", gap: 12, marginTop: 26, flexWrap: "wrap" }}>
              <a className="lp-btn" href="#demo" style={{ background: G, color: "#06213F" }}>Request A Demo</a>
              <a className="lp-btn" href="#how" style={{ border: "1.5px solid #fff", color: "#fff" }}>See How It Works</a>
              <button type="button" className="lp-btn" onClick={() => onLogIn("owner")} style={{ background: "transparent", color: "#fff", textDecoration: "underline" }}>Log In</button>
            </div>
          </div>
        </div>
      </section>

      {/* For Businesses */}
      <section id="business" className="lp-sec" style={{ background: DEEP, textAlign: "center" }}>
        <div className="lp-wrap">
          <div style={{ color: "#6EE7A0", fontWeight: 800, fontSize: 13, letterSpacing: 1 }}>FOR BUSINESSES</div>
          <h2 className="lp-h2">Everything your lots are doing, live.</h2>
          <div className="lp-grid3">
            {BIZ.map(([t, d]) => (
              <div key={t} className="lp-card">
                <div style={{ color: "#6EE7A0", fontWeight: 800, fontSize: 17, marginBottom: 6 }}>{t}</div>
                <div style={{ color: MUTED, fontSize: 15, lineHeight: 1.45 }}>{d}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* The two sides: hosts and drivers */}
      <section className="lp-sec">
        <h2 className="lp-h2" style={{ textAlign: "center", margin: "0 0 30px", padding: "0 20px" }}>One lot. Two easy views.</h2>
        <div className="lp-two">
          <div id="hosts" className="lp-side lp-host">
            <h3>Host Dashboard</h3>
            <p>Every lot and camera on one screen.</p>
            <div className="lp-show">
              <div className="lp-screen"><img src="/landing/host-dashboard.webp" width="1500" height="1327" loading="lazy" alt="Host dashboard on a computer: live camera, the lot from above, today's numbers and a gauge for each lot" /></div>
              <div className="lp-phone"><img src="/landing/host-4-views.webp" width="720" height="1482" loading="lazy" alt="A host's phone with 4 views of one lot: three cameras and the drawing" /></div>
            </div>
            <div className="lp-eg">Example lots and numbers</div>
            <Points list={HOST} />
            <div className="lp-cta"><a className="lp-btn" href="#demo" style={{ background: G, color: "#06213F" }}>Request A Demo</a></div>
          </div>
          <div id="drivers" className="lp-side lp-drive">
            <h3>Drivers</h3>
            <p>Find an open spot before you pull in.</p>
            <div className="lp-show">
              <div className="lp-phone"><img src="/landing/driver-map.webp" width="710" height="1463" loading="lazy" alt="Map of live lots with the number of open spots at each one" /></div>
              <div className="lp-phone"><img src="/landing/driver-spots.webp" width="720" height="1483" loading="lazy" alt="Drawing of a lot with open spots in green and the driver's spot in yellow" /></div>
            </div>
            <div className="lp-eg">Example screens. Map © OpenStreetMap contributors</div>
            <Points list={DRV} />
            <div className="lp-cta">
              <span className="lp-btn" style={{ background: "#000", color: "#fff" }}>App Store · Coming Soon</span>
              <button type="button" className="lp-btn" onClick={() => onLogIn("driver")} style={{ background: "#fff", color: "#0B2350" }}>Use It On The Web</button>
            </div>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="lp-sec" style={{ background: DEEP }}>
        <div className="lp-wrap">
          <h2 className="lp-h2" style={{ textAlign: "center", marginBottom: 34 }}>How It Works</h2>
          <div className="lp-grid3">
            {STEPS.map(([t, d], i) => (
              <div key={t} style={{ textAlign: "center" }}>
                <div style={{ width: 54, height: 54, borderRadius: 27, background: G, color: "#06213F", fontWeight: 900, fontSize: 22, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px" }}>{i + 1}</div>
                <div style={{ fontWeight: 800, fontSize: 18 }}>{t}</div>
                <div style={{ color: MUTED, fontSize: 15, marginTop: 6, lineHeight: 1.45 }}>{d}</div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Request a demo */}
      <section id="demo" className="lp-sec">
        <div className="lp-wrap" style={{ textAlign: "center" }}>
          <div>
            <h2 className="lp-h2">Request A Demo</h2>
            <p className="lp-p">Tell us about your lots and we'll show you Park Aura on your own cameras.</p>
            <p className="lp-p" style={{ fontSize: 15 }}>Or email us: <a href={"mailto:" + EMAIL} style={{ color: "#6EE7A0" }}>{EMAIL}</a></p>
          </div>
          {sent === "yes" ? (
            <div role="status" tabIndex={-1} ref={(el) => el && el.focus({ preventScroll: true })} style={{ background: CARD, border: "1.5px solid " + LINE, borderRadius: 14, padding: "28px 22px", width: "100%", maxWidth: 560, margin: "26px auto 0", boxSizing: "border-box", outline: "none" }}>
              <div style={{ fontSize: 24, fontWeight: 800, color: "#6EE7A0" }}>Thanks, we got it.</div>
              <p className="lp-p" style={{ margin: "8px 0 0", overflowWrap: "anywhere" }}>We'll use {f.email.trim()} to get back to you.</p>
            </div>
          ) : <form onSubmit={sendDemo} style={{ display: "grid", gap: 10, width: "100%", maxWidth: 560, margin: "26px auto 0" }}>
            <input className="lp-input" required placeholder="Your Name" aria-label="Your Name" maxLength={LIMITS.name} value={f.name} onChange={set("name")} />
            <input className="lp-input" placeholder="Company" aria-label="Company" maxLength={LIMITS.company} value={f.company} onChange={set("company")} />
            <input className="lp-input" required type="email" placeholder="Work Email" aria-label="Work Email" maxLength={LIMITS.email} value={f.email} onChange={set("email")} />
            <input className="lp-input" placeholder="How Many Lots Or Spaces?" aria-label="How Many Lots Or Spaces" maxLength={LIMITS.lots} value={f.lots} onChange={set("lots")} />
            <button type="submit" className="lp-btn" disabled={sent === "busy"} style={{ background: G, color: "#06213F", opacity: sent === "busy" ? 0.7 : 1 }}>{sent === "busy" ? "Sending…" : "Send Request"}</button>
            {sent === "no" && <div role="alert" style={{ background: "#FFFFFF", color: "#8A1C1C", borderRadius: 10, padding: "12px 14px", fontSize: 15, fontWeight: 700, lineHeight: 1.45 }}>Your request was not saved. Please try again, or email us at <a href={"mailto:" + EMAIL} style={{ color: "#8A1C1C" }}>{EMAIL}</a>.</div>}
          </form>}
        </div>
      </section>

      {footer}
    </div>
  );
}
