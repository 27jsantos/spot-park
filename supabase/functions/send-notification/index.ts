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

// Ask Supabase who this login belongs to. A made-up or expired login is refused.
async function getUser(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  if (!token) return null;
  const res = await fetch(`${Deno.env.get("SUPABASE_URL")}/auth/v1/user`, {
    headers: { apikey: Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = await res.json();
  return user && user.id ? { id: user.id as string, email: (user.email || "") as string } : null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const sender = await getUser(req);
    if (!sender) return json({ error: "Please log in again" }, 401);

    // The app sends the person's account id. Only the server looks up their email.
    const { user_id, subject, message } = await req.json();
    if (!UUID.test(String(user_id || ""))) return json({ error: "Missing person" }, 400);
    if (!subject || !message) return json({ error: "Missing message" }, 400);

    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const headers = { apikey: key, Authorization: `Bearer ${key}` };

    // Only people who share a booking or a chat can email each other
    async function linked(table: string, a: string, b: string) {
      const pair = `or=(and(${a}.eq.${sender!.id},${b}.eq.${user_id}),and(${a}.eq.${user_id},${b}.eq.${sender!.id}))`;
      const r = await fetch(`${url}/rest/v1/${table}?${pair}&select=id&limit=1`, { headers });
      if (!r.ok) throw new Error("Lookup failed");
      return (await r.json()).length > 0;
    }
    if (!(await linked("reservations", "user_id", "owner_id")) && !(await linked("messages", "sender_id", "recipient_id"))) {
      return json({ error: "Not allowed" }, 403);
    }

    const personRes = await fetch(`${url}/auth/v1/admin/users/${user_id}`, { headers });
    const person = personRes.ok ? await personRes.json() : null;
    if (!person || !person.email) return json({ error: "Person not found" }, 404);

    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Park Aura <onboarding@resend.dev>",
        to: person.email,
        subject: String(subject).slice(0, 150),
        text: String(message).slice(0, 3000),
      }),
    });
    // Never send back details that could show the person's email
    if (!emailRes.ok) {
      console.error("Email failed:", await emailRes.text());
      return json({ error: "Email not sent" }, 502);
    }
    return json({ success: true });
  } catch (error) {
    console.error("Notification error:", error);
    return json({ error: "Email not sent" }, 400);
  }
});
