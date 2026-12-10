import { useState, useEffect } from "react";
import { supabase } from "./supabaseClient";

// First names people chose, so hosts and drivers know who they're talking to.
const cache = {};

export function cleanName(name) {
  const n = String(name || "").trim().replace(/\s+/g, " ").slice(0, 30);
  return n ? n.charAt(0).toUpperCase() + n.slice(1) : "";
}

export async function getNames(ids) {
  const want = [...new Set((ids || []).filter(Boolean))];
  const need = want.filter((id) => !(id in cache));
  if (need.length) {
    need.forEach((id) => { cache[id] = null; });
    try {
      const { data, error } = await supabase.from("profiles").select("id, first_name").in("id", need);
      if (!error) (data || []).forEach((r) => { cache[r.id] = r.first_name || null; });
    } catch (e) {}
  }
  const out = {};
  want.forEach((id) => { out[id] = cache[id] || null; });
  return out;
}

export function useNames(ids) {
  const [names, setNames] = useState({});
  const key = [...new Set((ids || []).filter(Boolean))].sort().join(",");
  useEffect(() => {
    let alive = true;
    if (key) getNames(key.split(",")).then((m) => { if (alive) setNames(m); });
    return () => { alive = false; };
  }, [key]);
  return names;
}

export async function saveMyName(name) {
  const n = cleanName(name);
  if (!n) return "Please type your first name.";
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return "Please log in again.";
  const { error } = await supabase.from("profiles").upsert({ id: user.id, first_name: n, updated_at: new Date().toISOString() });
  await supabase.auth.updateUser({ data: { first_name: n } });
  cache[user.id] = n;
  return error ? error.message : null;
}

// After logging in, copy the name typed at sign up into the shared table.
export async function ensureMyProfile(user) {
  const n = cleanName(user && user.user_metadata && user.user_metadata.first_name);
  if (!user || !n) return;
  const have = (await getNames([user.id]))[user.id];
  if (!have) {
    try { await supabase.from("profiles").upsert({ id: user.id, first_name: n }); } catch (e) {}
  }
  cache[user.id] = n;
}
