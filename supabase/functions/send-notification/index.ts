const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// The app sends the person's account id, and only the server looks up their email.
// The sender has to be logged in.
async function emailFor(userId: string, req: Request) {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const me = await fetch(`${url}/auth/v1/user`, {
    headers: { apikey: key, Authorization: req.headers.get("Authorization") || "" },
  });
  const sender = me.ok ? await me.json() : null;
  if (!sender || !sender.id) throw new Error("Please log in again");
  const res = await fetch(`${url}/auth/v1/admin/users/${encodeURIComponent(userId)}`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  });
  const person = res.ok ? await res.json() : null;
  if (!person || !person.email) throw new Error("Person not found");
  return person.email as string;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { email, user_id, subject, message } = await req.json();
    const to = user_id ? await emailFor(String(user_id), req) : email;

    const emailRes = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${Deno.env.get("RESEND_API_KEY")}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: "Park Aura <onboarding@resend.dev>",
        to,
        subject: subject,
        text: message,
      }),
    });

    const emailData = await emailRes.json();
    if (user_id) {
      // Never send back details that could show the person's email
      if (!emailRes.ok) console.error("Email failed:", JSON.stringify(emailData));
      return new Response(JSON.stringify({ success: emailRes.ok }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (!emailRes.ok) {
      throw new Error(JSON.stringify(emailData));
    }

    return new Response(
      JSON.stringify({ success: true, emailData }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
