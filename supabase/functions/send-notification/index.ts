const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

const url = () => Deno.env.get("SUPABASE_URL")!;
const key = () => Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = () => ({ apikey: key(), Authorization: `Bearer ${key()}`, "Content-Type": "application/json" });

// Ask Supabase who this login belongs to. A made-up or expired login is refused.
async function getUser(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  if (!token) return null;
  const res = await fetch(`${url()}/auth/v1/user`, { headers: { apikey: key(), Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const user = await res.json();
  return user && user.id ? { id: user.id as string, email: (user.email || "") as string } : null;
}

async function rows(path: string, method = "GET", body?: unknown) {
  const r = await fetch(`${url()}/rest/v1/${path}`, {
    method,
    headers: { ...admin(), Prefer: "return=representation" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`Lookup failed: ${path.split("?")[0]} ${r.status}`);
  return await r.json();
}

async function emailOf(userId: string) {
  const r = await fetch(`${url()}/auth/v1/admin/users/${userId}`, { headers: admin() });
  const person = r.ok ? await r.json() : null;
  return (person && person.email) || "";
}

async function send(to: string, subject: string, text: string) {
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: "Park Aura <onboarding@resend.dev>", to, subject, text }),
  });
  // Never send back details that could show the person's email
  if (!r.ok) {
    console.error("Email failed:", await r.text());
    return json({ error: "Email not sent" }, 502);
  }
  return json({ success: true });
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const minutesAgo = (n: number) => encodeURIComponent(new Date(Date.now() - n * 60000).toISOString());
const oneLine = (v: unknown, max: number) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

// The words are always written here. The app only says which kind of email it is, so nobody can
// use Park Aura to send their own text, such as a fake "your account is locked" email.
async function wording(subject: string, from: string, to: string) {
  if (subject === "New message on Park Aura") {
    const recent = await rows(`messages?sender_id=eq.${from}&created_at=gt.${minutesAgo(60)}&select=recipient_id,body,created_at&order=id.desc&limit=31`);
    if (recent.length > 30) return null; // too many messages in an hour: no more emails
    const last = recent.find((m: { recipient_id: string }) => m.recipient_id === to);
    if (!last || Date.now() - new Date(last.created_at).getTime() > 5 * 60000) return null;
    return { subject, text: `You have a new message about a parking space: "${oneLine(last.body, 300)}"\n\nOpen Park Aura to reply. Park Aura never asks for your password or card number in a message.` };
  }
  if (subject === "New long-term request on Park Aura") {
    const r = (await rows(`reservations?user_id=eq.${from}&owner_id=eq.${to}&status=eq.pending&created_at=gt.${minutesAgo(5)}&select=space_name&order=id.desc&limit=1`))[0];
    if (!r) return null;
    return { subject, text: `Someone requested a long-term stay at "${oneLine(r.space_name, 100)}". Log in to Park Aura and open My Dashboard, switch to Host, and approve or decline.` };
  }
  const answer = subject.startsWith("Your request was approved") ? "confirmed" : subject === "Your Request Was Declined" ? "declined" : "";
  if (answer) {
    const r = (await rows(`reservations?owner_id=eq.${from}&user_id=eq.${to}&status=eq.${answer}&select=space_name,start_date,end_date&order=id.desc&limit=1`))[0];
    if (!r) return null;
    const what = `your request for "${oneLine(r.space_name, 100)}" (${r.start_date} to ${r.end_date})`;
    return answer === "confirmed"
      ? { subject: "Your request was approved — payment needed", text: `Good news — ${what} was approved. Open My Reservations in Park Aura and click Pay to lock it in.` }
      : { subject, text: `Sorry, ${what} was declined by the host.` };
  }
  return null;
}

// The database's camera check sends only the number of an alert it saved. Each alert is emailed once,
// to the lot's owner, so calling this again or making up a number does nothing.
async function cameraAlert(id: number) {
  const now = new Date().toISOString();
  const alert = (await rows(`lot_alerts?id=eq.${id}&emailed_at=is.null&at=gt.${minutesAgo(10)}`, "PATCH", { emailed_at: now }))[0];
  if (!alert) return json({ error: "Nothing to send" }, 400);
  const lot = (await rows(`parking_lots?id=eq.${alert.lot_id}&select=name,owner_id`))[0];
  const to = lot && lot.owner_id ? await emailOf(lot.owner_id) : "";
  if (!to) return json({ error: "Person not found" }, 404);
  const name = oneLine(lot.name, 100);
  return alert.kind === "camera_down"
    ? await send(to, `Park Aura: camera down at ${name}`, `The camera at ${name} stopped sending. Check that the Lot Box and camera are on and online. Drivers see "Offline" for this lot until it is back.`)
    : await send(to, `Park Aura: camera back online at ${name}`, `The camera at ${name} is sending again. Live counts are back on in the app.`);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const body = await req.json();
    if (body.alert_id !== undefined) {
      const id = Number(body.alert_id);
      if (!Number.isSafeInteger(id) || id < 1) return json({ error: "Nothing to send" }, 400);
      return await cameraAlert(id);
    }

    const sender = await getUser(req);
    if (!sender) return json({ error: "Please log in again" }, 401);
    const to = String(body.user_id || "").toLowerCase();
    if (!UUID.test(to)) return json({ error: "Missing person" }, 400);

    const blocked = await rows(`blocked_users?blocker_id=eq.${to}&blocked_id=eq.${sender.id}&select=blocker_id&limit=1`);
    const words = blocked.length ? null : await wording(String(body.subject || ""), sender.id, to);
    if (!words) return json({ error: "Not allowed" }, 403);

    const email = await emailOf(to);
    if (!email) return json({ error: "Person not found" }, 404);
    return await send(email, words.subject, words.text);
  } catch (error) {
    console.error("Notification error:", error);
    return json({ error: "Email not sent" }, 400);
  }
});
