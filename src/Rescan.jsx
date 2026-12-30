// The Rescan button: counts the lot again and fixes the saved numbers (see lotRescan.js).
import React, { useEffect, useRef, useState } from "react";
import LotSpots from "./LotSpots";
import { lastSeenText } from "./liveLot";
import { rescanLot, rescanText, saveRescan } from "./lotRescan";

// className and style are for the button. onDone runs after the numbers changed.
export default function Rescan({ lot, onDone, className, style, noteStyle }) {
  const [busy, setBusy] = useState(false), [note, setNote] = useState(null), [photo, setPhoto] = useState(false);
  const here = useRef(true), lotId = useRef(lot.id);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  useEffect(() => { lotId.current = lot.id; setNote(null); setBusy(false); setPhoto(false); }, [lot.id]);

  async function run(job) {
    const mine = lot.id, stopped = () => !here.current || lotId.current !== mine;
    setBusy(true); setNote(null);
    let next = null;
    try {
      const r = await job(stopped);
      if (stopped()) return;
      if (r.kind !== "photo") next = rescanText(r, lastSeenText);
      else if (lot.team) next = { ok: false, text: "This lot has no camera, so only its owner can rescan it, with a photo." };
      else setPhoto(true);
      if (r.kind === "done") await onDone?.();
    } catch (e) { next = { ok: false, text: e.message }; }
    if (stopped()) return;
    setNote(next); setBusy(false);
  }

  return (
    <>
      <button type="button" className={className} style={style} disabled={busy} onClick={() => run((stopped) => rescanLot(lot, { stopped }))}>{busy ? "Rescanning…" : "Rescan"}</button>
      {(busy || note) && <p className={"ow-rescan" + (note && !note.ok ? " bad" : "")} style={noteStyle} role="status">{busy ? "Counting the spots again. This can take up to a minute." : note.text}</p>}
      {photo && <div className={className ? "ow-embed" : undefined} style={{ padding: 0 }}><div><div>
        <LotSpots again onBack={() => setPhoto(false)} onDone={(r) => { setPhoto(false); run(() => saveRescan(lot, r)); }} />
      </div></div></div>}
    </>
  );
}
