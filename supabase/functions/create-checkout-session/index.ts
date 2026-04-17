/**
 * create-checkout-session
 *
 * Creates a Stripe Checkout session for a ChaseHQ subscription.
 *
 * Required env vars (set in Supabase dashboard → Settings → Edge Functions):
 *   STRIPE_SECRET_KEY      — sk_live_... or sk_test_...
 *   STRIPE_STARTER_PRICE_ID — price_... for the $29/mo Starter plan
 *   STRIPE_PRO_PRICE_ID     — price_... for the $79/mo Pro plan
 *   APP_URL                 — e.g. https://your-app.vercel.app (for redirect URLs)
 *
 * Called from the frontend with:
 *   supabase.functions.invoke("create-checkout-session", { body: { plan: "starter" | "pro" } })
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import Stripe from "https://esm.sh/stripe@14?target=deno";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const { plan } = await req.json() as { plan: "starter" | "pro" };

    if (!plan || !["starter", "pro"].includes(plan)) {
      return new Response(JSON.stringify({ error: "Invalid plan. Must be 'starter' or 'pro'" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Authenticate user
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Not authenticated" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "Invalid session" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseAdmin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
    );

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
      apiVersion: "2023-10-16",
    });

    // Get or create Stripe customer
    const { data: profile } = await supabaseAdmin
      .from("profiles")
      .select("stripe_customer_id, plan")
      .eq("id", user.id)
      .single();

    let customerId = profile?.stripe_customer_id;

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email,
        metadata: { supabase_user_id: user.id },
      });
      customerId = customer.id;

      await supabaseAdmin.from("profiles").upsert({
        id: user.id,
        stripe_customer_id: customerId,
      });
    }

    const priceId = plan === "pro"
      ? Deno.env.get("STRIPE_PRO_PRICE_ID")!
      : Deno.env.get("STRIPE_STARTER_PRICE_ID")!;

    const appUrl = Deno.env.get("APP_URL") || "https://app.chasehq.co";

    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      mode: "subscription",
      success_url: `${appUrl}/settings?checkout=success&plan=${plan}`,
      cancel_url: `${appUrl}/settings?checkout=cancelled`,
      subscription_data: {
        metadata: { supabase_user_id: user.id, plan },
        trial_period_days: 3, // 3-day free trial
      },
      metadata: { supabase_user_id: user.id, plan },
    });

    return new Response(JSON.stringify({ url: session.url }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("create-checkout-session error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
