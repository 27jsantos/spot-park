// The pricing page (yoursite/#pricing): one camera, one lot, one price.
// The menu and footer come from Landing.jsx so every public page matches.
import React from "react";
import lotScene from "./assets/pricing-lot.svg?raw";

const INCLUDED = ["Live Open-Spot Counts", "Owner Dashboard", "Reports", "Excel Download", "Team Access", "Seen By Drivers"];

const css = `
.pr-hero{position:relative;height:858px;overflow:hidden;background:#0d2c64;text-align:center}
.pr-hero .lp-scene{position:absolute;bottom:0;left:50%;width:3840px;height:800px;transform:translateX(-50%);max-width:none}
.pr-hero>.lp-wrap{position:relative;z-index:1}
.pr-h1{font-size:clamp(34px,5.2vw,56px);font-weight:800;line-height:1.08;margin:34px 0 0;color:#fff;letter-spacing:0;text-wrap:balance}
.pr-more{background:#0B2350;padding:64px 0;text-align:center}
.pr-list{display:grid;grid-template-columns:repeat(6,1fr);list-style:none;margin:0 0 32px;padding:0}
.pr-list li{display:flex;align-items:center;justify-content:center;min-height:54px;padding:6px 10px;border-left:1px solid #5577B5;font-weight:700;font-size:16px;line-height:1.3}
.pr-list li:first-child{border-left:0}
.pr-cam{margin:0 0 32px;color:#fff;font-size:20px;line-height:1.45}
.pr-cam span{display:block;text-wrap:balance}
.pr-cam span+span{margin-top:8px}
@media (max-width: 820px){
  .pr-hero{height:740px}
  .pr-h1{font-size:min(8.7vw,40px)}
  .pr-hero .lp-scene{width:3072px;height:640px}
  .pr-more{padding:44px 0}
  .pr-list{grid-template-columns:1fr 1fr;gap:14px 0}
  .pr-list li:nth-child(odd){border-left:0}
}`;

export default function Pricing({ nav }) {
  return (
    <main>
      <style>{css}</style>
      <section className="pr-hero">
        <div className="lp-wrap">
          {nav}
          <h1 className="pr-h1">One camera. Every open spot.</h1>
        </div>
        <div dangerouslySetInnerHTML={{ __html: lotScene }} />
      </section>
      <section className="pr-more">
        <div className="lp-wrap">
          <ul className="pr-list">{INCLUDED.map((t) => <li key={t}>{t}</li>)}</ul>
          <p className="pr-cam"><span><strong>Need a camera?</strong> Pay once for the camera and setup.</span> <span><strong>Already have one?</strong> We'll check if it works.</span></p>
          <a className="lp-btn" href="#demo" style={{ background: "#22C55E", color: "#06213F", minHeight: 54, padding: "0 34px", fontSize: 17 }}>Request A Demo</a>
        </div>
      </section>
    </main>
  );
}
