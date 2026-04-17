/**
 * run-chase-sequence
 *
 * Called daily by a cron trigger (or manually) to:
 * 1. Update days_past_due for all active invoices
 * 2. Send Day 7 friendly reminder → status: Follow-up
 * 3. Send Day 14 firm reminder   → status: Overdue
 * 4. At Day 21                   → status: Checkpoint (notify the user to approve formal notice)
 *
 * To schedule: enable pg_cron in Supabase, then:
 *   SELECT cron.schedule('daily-chase', '0 6 * * *',
 *     $$SELECT net.http_post(
 *       url := 'https://<project-ref>.functions.supabase.co/run-chase-sequence',
 *       headers := '{"Authorization": "Bearer <service-role-key>"}'::jsonb,
 *       body := '{}'::jsonb
 *     )$$
 *   );
 *
 * Or call it from cron-job.org pointing at this function's URL with
 * the Authorization header set to your service role key.
 */

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Jurisdiction-aware email templates
function reminder1(clientName: string, invoiceRef: string, amount: string, dueDate: string, sentFrom: string): { subject: string; body: string } {
  const firstName = clientName.split(" ")[0];
  return {
    subject: `A quick note about your invoice — ${clientName}`,
    body: `Hi ${firstName},

Just a friendly check-in — invoice ${invoiceRef} for ${amount} was due on ${dueDate}. I know things get busy, so I wanted to reach out in case it slipped through.

If payment is on its way, please ignore this message. If you have any questions about the invoice, I'm happy to help.

Thanks so much,
${sentFrom}`,
  };
}

function reminder2(clientName: string, invoiceRef: string, amount: string, dueDate: string, sentFrom: string): { subject: string; body: string } {
  const firstName = clientName.split(" ")[0];
  return {
    subject: `Invoice overdue — ${clientName}, ${amount}`,
    body: `Hi ${firstName},

I'm following up again regarding invoice ${invoiceRef} for ${amount}, which was due on ${dueDate} and remains outstanding.

Could you let me know when I can expect payment, or if there's anything preventing settlement? I'd appreciate a response within the next few days.

Best regards,
${sentFrom}`,
  };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  // Require service role key for security
  const authHeader = req.headers.get("Authorization");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  if (!authHeader || authHeader !== `Bearer ${serviceKey}`) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    serviceKey
  );

  const today = new Date();
  today.setHours(0, 0, 0, 0);

  // Fetch all active (non-paid, non-checkpoint) invoices
  const { data: invoices, error } = await supabase
    .from("invoices")
    .select("*, profiles:user_id(alias)")
    .not("status", "in", '("Paid","Checkpoint")')
    .order("due_date");

  if (error) {
    console.error("Failed to fetch invoices:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const results = { processed: 0, reminder1Sent: 0, reminder2Sent: 0, checkpoints: 0, errors: [] as string[] };

  for (const invoice of invoices ?? []) {
    try {
      const dueDate = new Date(invoice.due_date);
      dueDate.setHours(0, 0, 0, 0);
      const daysPastDue = Math.max(0, Math.floor((today.getTime() - dueDate.getTime()) / 86400000));

      // Update days_past_due
      await supabase.from("invoices").update({ days_past_due: daysPastDue }).eq("id", invoice.id);

      if (daysPastDue < 7) {
        results.processed++;
        continue;
      }

      // Check which events have already been sent for this invoice
      const { data: events } = await supabase
        .from("chase_events")
        .select("event_type")
        .eq("invoice_id", invoice.id);

      const sentEvents = new Set((events ?? []).map((e: any) => e.event_type));

      const alias = invoice.profiles?.alias || invoice.sent_from || "ChaseHQ";
      const amount = `$${Number(invoice.amount).toLocaleString("en-US", { minimumFractionDigits: 0 })}`;
      const dueDateStr = new Date(invoice.due_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

      // Day 21+: Move to Checkpoint (user must approve formal notice)
      if (daysPastDue >= 21 && !sentEvents.has("checkpoint_reached")) {
        await supabase.from("invoices").update({
          status: "Checkpoint",
          checkpoint_date: new Date().toISOString(),
        }).eq("id", invoice.id);

        await supabase.from("chase_events").insert({
          invoice_id: invoice.id,
          event_type: "checkpoint_reached",
          email_subject: "Checkpoint reached — your approval needed",
        });

        results.checkpoints++;

      // Day 14–20: Send firm reminder if not already sent
      } else if (daysPastDue >= 14 && !sentEvents.has("reminder_2")) {
        const { subject, body } = reminder2(invoice.client, invoice.invoice_number, amount, dueDateStr, alias);

        // Send via send-email function (requires Gmail connection per user)
        const sendRes = await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${serviceKey}`,
            "x-user-id": invoice.user_id,
          },
          body: JSON.stringify({ to: invoice.client_email, subject, message: body }),
        });

        await supabase.from("chase_events").insert({
          invoice_id: invoice.id,
          event_type: "reminder_2",
          email_subject: subject,
          email_body: body,
        });

        await supabase.from("invoices").update({ status: "Overdue" }).eq("id", invoice.id);
        results.reminder2Sent++;

      // Day 7–13: Send friendly reminder if not already sent
      } else if (daysPastDue >= 7 && !sentEvents.has("reminder_1")) {
        const { subject, body } = reminder1(invoice.client, invoice.invoice_number, amount, dueDateStr, alias);

        await fetch(`${Deno.env.get("SUPABASE_URL")}/functions/v1/send-email`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${serviceKey}`,
            "x-user-id": invoice.user_id,
          },
          body: JSON.stringify({ to: invoice.client_email, subject, message: body }),
        });

        await supabase.from("chase_events").insert({
          invoice_id: invoice.id,
          event_type: "reminder_1",
          email_subject: subject,
          email_body: body,
        });

        await supabase.from("invoices").update({ status: "Follow-up" }).eq("id", invoice.id);
        results.reminder1Sent++;
      }

      results.processed++;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error(`Error processing invoice ${invoice.id}:`, msg);
      results.errors.push(`${invoice.invoice_number}: ${msg}`);
    }
  }

  console.log("Chase sequence results:", results);

  return new Response(JSON.stringify({ ok: true, ...results }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
