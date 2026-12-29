// Public front page (website): what Park Aura is, for businesses and drivers.
// Shown to visitors who aren't signed in. "Log In" opens the normal sign-in screen.
import React, { useEffect, useState } from "react";
import Pricing from "./Pricing";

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
const DRV = [
  ["Every Lot On One Map", "Each lot shows how many spots are open right now, updated every few seconds."],
  ["The Lot, Drawn Live", "Drivers see every spot on a drawing of your lot, open ones in green, before they even pull in."],
  ["Take Me To A Spot", "One tap picks the closest open spot and gives directions to the lot."],
];
const STEPS = [
  ["Camera", "Any standard security camera that can see the lot."],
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
.lp-split{display:flex;gap:48px;align-items:center}
.lp-card{background:${CARD};border:1.5px solid ${LINE};border-radius:14px;padding:22px}
.lp-shots{flex:1.9;min-width:0;text-align:center}
.lp-phones{display:flex;align-items:flex-start;justify-content:center}
.lp-phones img{display:block;min-width:0;height:auto}
.lp-phones img:first-child{width:66.44%}
.lp-phones img:last-child{width:33.56%}
.lp-sec{padding:64px 0}
.lp-input{width:100%;background:#fff;color:#000;border:none;border-radius:10px;padding:14px;font-size:16px}
@media (max-width: 820px){
  .lp-links{display:none}
  .lp-nav{gap:10px;margin:0 -8px}
  .lp-nav>.lp-btn{padding:0 12px;font-size:14px}
  .lp-nav-price{display:inline-flex;white-space:nowrap;align-items:center;min-height:46px;color:#fff;font-size:15px;font-weight:700;text-decoration:none}
  .lp-grid3{grid-template-columns:1fr}
  .lp-split{flex-direction:column;gap:28px;align-items:stretch}
  .lp-phones{flex-direction:column;align-items:center;gap:14px}
  .lp-phones img:first-child{width:100%;max-width:600px}
  .lp-phones img:last-child{width:50.5%;max-width:303px}
  .lp-hero{min-height:600px}
  .lp-shade{background:linear-gradient(180deg,rgba(9,30,72,.75) 0%,rgba(9,30,72,.92) 70%)}
  .lp-badge{display:none}
  .lp-foot{justify-content:center!important;text-align:center}
}
@media (max-width: 359px){
  .lp-nav>b{font-size:18px!important}
  .lp-nav{gap:8px}
  .lp-nav-price{font-size:13px}
  .lp-nav>.lp-btn{padding:0 9px;font-size:13px}
}`;

export default function Landing({ onLogIn }) {
  const [f, setF] = useState({ name: "", company: "", email: "", lots: "" });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  function sendDemo(e) {
    e.preventDefault();
    const body = `Name: ${f.name}\nCompany: ${f.company}\nWork Email: ${f.email}\nLots Or Spaces: ${f.lots}\n`;
    window.location.href = `mailto:${EMAIL}?subject=${encodeURIComponent("Park Aura Demo Request - " + (f.company || f.name))}&body=${encodeURIComponent(body)}`;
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
      <section id="business" className="lp-sec" style={{ background: DEEP }}>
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

      {/* Owner Dashboard */}
      <section className="lp-sec">
        <div className="lp-wrap lp-split">
          <div style={{ flex: 1 }}>
            <h2 className="lp-h2">An Owner Dashboard your whole team can use.</h2>
            <p className="lp-p">Occupancy by hour, fullest times, average stay and weekly reports for every location, on phone or computer.</p>
          </div>
          <div style={{ flex: 1.2, width: "100%", maxWidth: 620, textAlign: "center" }}>
            <img src="/landing/dashboard.webp" alt="Park Aura owner website with the live camera, the lot from above and a gauge for each lot" style={{ display: "block", width: "100%", borderRadius: 6, boxShadow: "0 20px 50px rgba(0,0,0,.4)" }} />
            <p style={{ margin: "12px 0 0", fontSize: 14, color: "#C7D5F0" }}>Example lots and numbers</p>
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

      {/* For Drivers: the live lots */}
      <section id="drivers" className="lp-sec">
        <div className="lp-wrap lp-split">
          <div className="lp-shots">
            <div className="lp-phones">
              <img src="/landing/phones-map-and-lot.png" alt="Two phones: the Live Parking Spots map, and Live Lot View with four parts of one lot drawn spot by spot" />
              <img src="/landing/phone-booking.png" alt="Phone booking screen with vehicle fit, open hours, directions and price" />
            </div>
            <div style={{ color: MUTED, fontSize: 12, marginTop: 6 }}>Example screens</div>
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ color: "#F5B800", fontWeight: 800, fontSize: 13, letterSpacing: 1 }}>FOR DRIVERS</div>
            <h2 className="lp-h2">Drivers see your open spots, live.</h2>
            {DRV.map(([t, d]) => (
              <div key={t} style={{ padding: "12px 0", borderTop: "1px solid " + LINE }}>
                <b style={{ fontSize: 17 }}>{t}</b>
                <div style={{ color: MUTED, fontSize: 15, marginTop: 2 }}>{d}</div>
              </div>
            ))}
            <div style={{ display: "flex", gap: 12, marginTop: 18, flexWrap: "wrap" }}>
              <span className="lp-btn" style={{ background: "#000", color: "#fff" }}>App Store · Coming Soon</span>
              <button type="button" className="lp-btn" onClick={() => onLogIn("driver")} style={{ background: "#3B6FE0", color: "#fff" }}>Use It On The Web</button>
            </div>
          </div>
        </div>
      </section>

      {/* Request a demo */}
      <section id="demo" className="lp-sec" style={{ background: DEEP }}>
        <div className="lp-wrap lp-split" style={{ alignItems: "flex-start" }}>
          <div style={{ flex: 1 }}>
            <h2 className="lp-h2">Request A Demo</h2>
            <p className="lp-p">Tell us about your lots and we'll show you Park Aura on your own cameras.</p>
            <p className="lp-p" style={{ fontSize: 15 }}>Or email us: <a href={"mailto:" + EMAIL} style={{ color: "#6EE7A0" }}>{EMAIL}</a></p>
          </div>
          <form onSubmit={sendDemo} style={{ flex: 1, display: "grid", gap: 10, width: "100%" }}>
            <input className="lp-input" required placeholder="Your Name" aria-label="Your Name" value={f.name} onChange={set("name")} />
            <input className="lp-input" placeholder="Company" aria-label="Company" value={f.company} onChange={set("company")} />
            <input className="lp-input" required type="email" placeholder="Work Email" aria-label="Work Email" value={f.email} onChange={set("email")} />
            <input className="lp-input" placeholder="How Many Lots Or Spaces?" aria-label="How Many Lots Or Spaces" value={f.lots} onChange={set("lots")} />
            <button type="submit" className="lp-btn" style={{ background: G, color: "#06213F" }}>Send Request</button>
          </form>
        </div>
      </section>

      {footer}
    </div>
  );
}
