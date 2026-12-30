// Pop-ups from the computer itself (like the ones from Mail). They work while the website is open in a tab, also behind other windows.
import { useState } from "react";

const KEY = "park_aura_popups";
// Phone browsers do not allow this kind of pop-up, so the switch stays hidden there.
const can = () => typeof window !== "undefined" && "Notification" in window && !/Android|iPhone|iPad/.test(navigator.userAgent);
const wanted = () => { try { return localStorage.getItem(KEY) === "on"; } catch { return false; } };
const isOn = () => can() && Notification.permission === "granted" && wanted();
const stateNow = () => (!can() ? "none" : Notification.permission === "denied" ? "blocked" : isOn() ? "on" : "off");

export function popUp(title, body, tag) {
  if (!isOn() || (!document.hidden && document.hasFocus())) return; // looking at the page already: the bell is enough
  try {
    const n = new Notification(title, { body, tag }); // same tag in two tabs = one pop-up
    n.onclick = () => { window.focus(); n.close(); };
  } catch { /* phones don't allow this kind */ }
}

// ["on" | "off" | "blocked" | "none", switch it]
export function usePopups() {
  const [state, setState] = useState(stateNow);
  const flip = async () => {
    const turnOn = state !== "on";
    if (turnOn) await Notification.requestPermission();
    try { localStorage.setItem(KEY, turnOn ? "on" : "off"); } catch { /* private window */ }
    setState(stateNow());
  };
  return [state, flip];
}
