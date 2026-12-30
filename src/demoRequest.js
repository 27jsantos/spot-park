import { supabase } from "./supabaseClient";

// The same limits as supabase/demo_requests.sql, so the form can't send something the database refuses.
export const LIMITS = { name: 100, company: 120, email: 200, lots: 100 };

// Saves one request. True only when the database said yes. It can't read anything back.
export async function saveDemo(f) {
  try {
    const row = Object.fromEntries(Object.keys(LIMITS).map((k) => [k, (f[k] || "").trim()]));
    const { error } = await supabase.from("demo_requests").insert(row).abortSignal(AbortSignal.timeout(15000));
    return !error;
  } catch { return false; }
}
