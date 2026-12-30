// The Park Aura demo account shows every feature, also while a camera is off: the last scan stands in for a live one, with its date on the screen.
// Every other account only gets these on a live camera. The website and the app use the same file.
import { useEffect, useState } from "react";
import { supabase } from "./supabaseClient";

export function useDemoAccount() {
  const [demo, setDemo] = useState(false);
  useEffect(() => {
    let alive = true;
    supabase.auth.getSession().then(({ data }) => { if (alive) setDemo(/^parkauraapp@/i.test(data?.session?.user?.email || "")); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return demo;
}
