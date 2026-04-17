import { useState, useEffect, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useApp } from "@/context/AppContext";
import type { Tables, TablesInsert } from "@/integrations/supabase/types";
import { type Invoice as MockInvoice } from "@/lib/data";
import { toast } from "sonner";

export type DbInvoice = Tables<"invoices">;
export type DbFollowup = Tables<"followups">;

function dbToFrontend(db: DbInvoice): MockInvoice {
  return {
    id: db.invoice_number,
    client: db.client,
    clientEmail: db.client_email,
    description: db.description,
    amount: Number(db.amount),
    dueDate: new Date(db.due_date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    dueDateISO: db.due_date,
    status: db.status as MockInvoice["status"],
    daysPastDue: db.days_past_due,
    sentFrom: db.sent_from,
    paymentDetails: db.payment_details,
    jurisdiction: db.jurisdiction,
    clientReply: db.client_reply_snippet ? {
      snippet: db.client_reply_snippet,
      receivedAt: db.client_reply_received_at ? new Date(db.client_reply_received_at).toLocaleString() : "Recently",
      channel: "email",
      senderEmail: db.client_reply_sender_email || db.client_email,
    } : undefined,
  };
}

export function useInvoices() {
  const { user } = useApp();
  const [invoices, setInvoices] = useState<MockInvoice[]>([]);
  const [loading, setLoading] = useState(false);

  const fetchInvoices = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    const { data, error } = await supabase
      .from("invoices")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      console.error("Error fetching invoices:", error);
    } else {
      setInvoices((data ?? []).map(dbToFrontend));
    }
    setLoading(false);
  }, [user]);

  useEffect(() => {
    fetchInvoices();
  }, [fetchInvoices]);

  return { invoices, loading, refetch: fetchInvoices };
}

export async function createInvoice(userId: string, data: {
  client: string;
  clientEmail: string;
  description: string;
  amount: number;
  dueDate: string;
  paymentDetails: string;
  jurisdiction: string;
  sentFrom: string;
}) {
  // Generate invoice number scoped to this user
  const { count } = await supabase
    .from("invoices")
    .select("*", { count: "exact", head: true })
    .eq("user_id", userId);
  const num = (count || 0) + 1;
  const invoiceNumber = `INV-${String(num).padStart(3, "0")}`;

  const { data: invoice, error } = await supabase.from("invoices").insert({
    user_id: userId,
    invoice_number: invoiceNumber,
    client: data.client,
    client_email: data.clientEmail,
    description: data.description,
    amount: data.amount,
    due_date: data.dueDate,
    status: "Upcoming",
    days_past_due: 0,
    sent_from: data.sentFrom,
    payment_details: data.paymentDetails,
    jurisdiction: data.jurisdiction,
  }).select().single();

  if (error) {
    toast.error("Failed to create invoice: " + error.message);
    return null;
  }

  // Log invoice_sent event
  await supabase.from("chase_events").insert({
    invoice_id: invoice.id,
    event_type: "invoice_sent",
    email_subject: `Invoice ${invoiceNumber} from ${data.sentFrom}`,
  });

  toast.success(`Invoice ${invoiceNumber} created!`);
  return invoice;
}

export async function updateInvoiceStatus(
  invoiceId: string,
  status: DbInvoice["status"],
  extra?: { checkpoint_date?: string | null; paid_at?: string | null }
) {
  const { error } = await supabase
    .from("invoices")
    .update({ status, ...extra })
    .eq("id", invoiceId);

  if (error) {
    toast.error("Failed to update invoice: " + error.message);
    return false;
  }
  return true;
}

export async function generateFollowup(invoice: MockInvoice, tone: string): Promise<{ subject: string; message: string } | null> {
  try {
    const { data, error } = await supabase.functions.invoke("generate-followup", {
      body: { invoice, tone },
    });

    if (error) {
      toast.error("AI generation failed: " + error.message);
      return null;
    }

    if (data.error) {
      toast.error(data.error);
      return null;
    }

    return data;
  } catch (e) {
    toast.error("Failed to generate follow-up");
    return null;
  }
}

export async function sendFollowupEmail(
  to: string,
  subject: string,
  message: string
): Promise<boolean> {
  try {
    const { data, error } = await supabase.functions.invoke("send-email", {
      body: { to, subject, message },
    });

    if (error) {
      toast.error("Send failed: " + error.message);
      return false;
    }

    if (data.error) {
      if (data.error.includes("Gmail access token") || data.error.includes("Gmail token")) {
        toast.error("Gmail not connected. Connect Gmail in Settings to send emails.");
      } else {
        toast.error(data.error);
      }
      return false;
    }

    toast.success("Follow-up sent!");
    return true;
  } catch (e) {
    toast.error("Failed to send email");
    return false;
  }
}
