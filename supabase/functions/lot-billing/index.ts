// Lot owner billing: monthly price per live lot, paid through Stripe (test mode until Stripe goes live).
// Actions: "status" (sync + return plan), "checkout" (start the plan), "card" (change card / see invoices).
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const SITE = "https://spot-park-eight.vercel.app";
const PRICE_PER_LOT = 149; // dollars per lot, per month

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}

// Checks the sign-in token with Supabase itself, so nobody can fake another owner's account.
async function getUser(req: Request) {
  const token = (req.headers.get("Authorization") || "").replace("Bearer ", "");
  if (!token) return null;
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const res = await fetch(Deno.env.get("SUPABASE_URL") + "/auth/v1/user", { headers: { apikey: key, Authorization: `Bearer ${token}` } });
  if (!res.ok) return null;
  const u = await res.json();
  return u && u.id ? { id: u.id as string, email: (u.email || "") as string } : null;
}

async function stripe(path: string, method = "GET", params?: URLSearchParams) {
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method,
    headers: { Authorization: `Bearer ${Deno.env.get("STRIPE_SECRET_KEY")}`, "Content-Type": "application/x-www-form-urlencoded" },
    body: params,
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error?.message || "Stripe request failed");
  return data;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const user = await getUser(req);
    if (!user) throw new Error("Please log in again");
    const { action } = await req.json();
    const base = Deno.env.get("SUPABASE_URL") + "/rest/v1";
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const db = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

    const lotsRes = await fetch(`${base}/parking_lots?owner_id=eq.${user.id}&select=id`, { headers: db });
    const lotCount = ((await lotsRes.json()) || []).length;
    const rowRes = await fetch(`${base}/lot_billing?owner_id=eq.${user.id}&select=*`, { headers: db });
    let row = ((await rowRes.json()) || [])[0] || null;

    async function save(patch: Record<string, unknown>) {
      const body = { owner_id: user!.id, price_per_lot: PRICE_PER_LOT, ...(row || {}), ...patch, updated_at: new Date().toISOString() };
      await fetch(`${base}/lot_billing`, { method: "POST", headers: { ...db, Prefer: "resolution=merge-duplicates" }, body: JSON.stringify(body) });
      row = body;
    }

    async function customerId() {
      if (row?.stripe_customer) return row.stripe_customer as string;
      const c = await stripe("customers", "POST", new URLSearchParams({ email: user!.email, "metadata[owner_id]": user!.id }));
      await save({ stripe_customer: c.id });
      return c.id as string;
    }

    if (action === "checkout") {
      if (lotCount < 1) throw new Error("Add a live lot first");
      const p = new URLSearchParams({
        mode: "subscription",
        customer: await customerId(),
        "line_items[0][quantity]": String(lotCount),
        "line_items[0][price_data][currency]": "usd",
        "line_items[0][price_data][unit_amount]": String(PRICE_PER_LOT * 100),
        "line_items[0][price_data][recurring][interval]": "month",
        "line_items[0][price_data][product_data][name]": "Park Aura Live Lot",
        "subscription_data[metadata][owner_id]": user.id,
        success_url: SITE + "/#billing-done",
        cancel_url: SITE + "/#billing",
      });
      const s = await stripe("checkout/sessions", "POST", p);
      return json({ url: s.url });
    }

    if (action === "card") {
      if (!row?.stripe_customer) throw new Error("Start the plan first");
      const s = await stripe("billing_portal/sessions", "POST", new URLSearchParams({ customer: row.stripe_customer, return_url: SITE + "/#billing" }));
      return json({ url: s.url });
    }

    // "status": read the plan from Stripe, keep the number of lots on the plan matching the live lots.
    if (row?.stripe_customer) {
      const subs = await stripe(`subscriptions?customer=${row.stripe_customer}&status=all&limit=5&expand[]=data.default_payment_method`);
      const sub = (subs.data || []).find((s: any) => ["active", "trialing", "past_due"].includes(s.status)) || null;
      if (sub) {
        const item = sub.items.data[0];
        if (item && item.quantity !== lotCount && lotCount > 0) {
          await stripe(`subscription_items/${item.id}`, "POST", new URLSearchParams({ quantity: String(lotCount), proration_behavior: "create_prorations" }));
        }
        const card = sub.default_payment_method?.card;
        const end = sub.current_period_end || item?.current_period_end;
        await save({
          status: sub.status === "past_due" ? "past_due" : "active",
          stripe_subscription: sub.id,
          lots_on_plan: lotCount,
          next_bill: end ? new Date(end * 1000).toISOString() : null,
          card_brand: card?.brand || null,
          card_last4: card?.last4 || null,
        });
      } else if (row.status !== "none") {
        await save({ status: "canceled" });
      }
    }
    return json({ price: PRICE_PER_LOT, lots: lotCount, plan: row, testMode: (Deno.env.get("STRIPE_SECRET_KEY") || "").startsWith("sk_test") });
  } catch (e) {
    return json({ error: (e as Error).message }, 400);
  }
});
