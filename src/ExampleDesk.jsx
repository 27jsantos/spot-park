// Shown to an owner with no lots yet, or from "See Example Lots": the same pages filled with example lots, so they can see what they will get.
// It is the demo page (see the demo folder) in a frame, so example lots never mix with real ones or reach the database.
import React, { useEffect, useRef, useState } from "react";

export default function ExampleDesk({ page, name, email, onAddLot, onBack, onPage, onSpaces, onDriverSide, onLogOut, newsCount, onNews }) {
  const frame = useRef(null);
  const [start] = useState(page); // the frame changes pages by itself after this
  const act = useRef(null);
  useEffect(() => { act.current = { add: onAddLot, driver: onDriverSide, logout: onLogOut, page: onPage }; });
  useEffect(() => {
    const hear = (e) => {
      if (e.origin !== window.location.origin || e.source !== frame.current?.contentWindow) return;
      act.current[e.data?.parkAura]?.(e.data.page);
    };
    window.addEventListener("message", hear);
    return () => window.removeEventListener("message", hear);
  }, []);
  return (
    <div className="ow ow-example">
      <div className="ow-examplebar">
        <p><b>Example Lots</b> {onBack ? "These lots and numbers are made up, to show how it looks with cameras running." : `You don't have any lots yet, so these are made up. Yours will show here once you add one. On a team? Ask the lot owner to invite ${email}.`}</p>
        {newsCount > 0 && <button type="button" className="ow-btn" onClick={onNews}>{newsCount} New {newsCount === 1 ? "Notification" : "Notifications"}</button>}
        {!onBack && onSpaces && <button type="button" className="ow-btn" onClick={onSpaces}>My Driveways</button>}
        {onBack ? <button type="button" className="ow-btn" onClick={onBack}>Back To My Lots</button> : <button type="button" className="ow-btn" onClick={onAddLot}>Add A New Lot</button>}
      </div>
      <iframe ref={frame} title="Example lots" src={`/demo.html#owner/${start}`} data-owner={name || email} allow="fullscreen" />
    </div>
  );
}
