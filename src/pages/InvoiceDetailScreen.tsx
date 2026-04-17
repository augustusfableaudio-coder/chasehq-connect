import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useInvoices, updateInvoiceStatus, sendFollowupEmail } from "@/hooks/useSupabaseData";
import { getInvoiceById, ACTIVITY, formatUSD } from "@/lib/data";
import { StatusBadge } from "@/components/StatusBadge";
import { ArrowLeft, ChevronDown, ChevronUp, Mail, MessageSquare, AlertCircle, Clock } from "lucide-react";
import ChaseTimeline from "@/components/invoice/ChaseTimeline";
import AIDraftComposer from "@/components/invoice/AIDraftComposer";
import { getFormalNotice } from "@/components/invoice/DraftTemplates";
import { useApp } from "@/context/AppContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export default function InvoiceDetailScreen() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { invoices, refetch } = useInvoices();
  const { profile } = useApp();
  const invoice = getInvoiceById(id || "", invoices);
  const [detailsOpen, setDetailsOpen] = useState(true);
  const [sendingNotice, setSendingNotice] = useState(false);
  const [postponing, setPostponing] = useState(false);
  const [noticePreviewOpen, setNoticePreviewOpen] = useState(false);

  if (!invoice) {
    return (
      <div className="flex-1 flex flex-col items-center justify-center gap-3">
        <p className="text-lg font-semibold text-foreground">Invoice not found</p>
        <button onClick={() => navigate(-1)} className="text-sm font-medium text-primary">Go back</button>
      </div>
    );
  }

  const invoiceActivity = ACTIVITY.filter((a) => a.invoiceId === invoice.id);
  const isCheckpoint = invoice.status === "Checkpoint";
  const formalNotice = getFormalNotice(invoice, profile.alias || undefined);

  const detailRows = [
    { label: "Invoice ID", value: invoice.id },
    { label: "Client", value: invoice.client },
    { label: "Email", value: invoice.clientEmail },
    { label: "Amount", value: formatUSD(invoice.amount) },
    { label: "Due date", value: invoice.dueDate },
    ...(invoice.daysPastDue > 0 ? [{ label: "Overdue by", value: `${invoice.daysPastDue} days`, color: "hsl(var(--destructive))" }] : []),
    { label: "Jurisdiction", value: invoice.jurisdiction || "US" },
    { label: "Sent from", value: invoice.sentFrom },
    { label: "Payment", value: invoice.paymentDetails },
  ];

  async function handleSendNotice() {
    setSendingNotice(true);
    try {
      const sent = await sendFollowupEmail(invoice!.clientEmail, formalNotice.subject, formalNotice.message);
      if (!sent) { setSendingNotice(false); return; }

      // Find the DB row by invoice_number to get the real UUID
      const { data: dbRows } = await supabase
        .from("invoices")
        .select("id")
        .eq("invoice_number", invoice!.id)
        .single();

      if (dbRows) {
        await supabase.from("chase_events").insert({
          invoice_id: dbRows.id,
          event_type: "notice_sent",
          email_subject: formalNotice.subject,
          email_body: formalNotice.message,
        });
        await updateInvoiceStatus(dbRows.id, "Escalated");
      }

      toast.success("Formal notice sent");
      refetch();
    } finally {
      setSendingNotice(false);
    }
  }

  async function handleWait7Days() {
    setPostponing(true);
    try {
      const newCheckpointDate = new Date();
      newCheckpointDate.setDate(newCheckpointDate.getDate() + 7);

      const { data: dbRows } = await supabase
        .from("invoices")
        .select("id")
        .eq("invoice_number", invoice!.id)
        .single();

      if (dbRows) {
        await supabase.from("invoices").update({
          checkpoint_date: newCheckpointDate.toISOString(),
          // Keep status as Checkpoint but push the date forward
        }).eq("id", dbRows.id);
      }

      toast.success("Checkpoint postponed 7 days");
      navigate(-1);
    } finally {
      setPostponing(false);
    }
  }

  return (
    <div className="h-screen overflow-y-auto bg-background pb-24">
      <div className="px-5 pt-5 pb-2">
        <button onClick={() => navigate(-1)} className="flex items-center gap-1.5 text-muted-foreground">
          <ArrowLeft className="w-4 h-4" />
          <span className="text-sm">Back to Invoices</span>
        </button>
      </div>

      <div className="px-5">
        {/* Header */}
        <div className="flex items-start justify-between mt-3">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-bold text-foreground truncate">{invoice.client}</h1>
            <p className="text-sm text-muted-foreground truncate">{invoice.description}</p>
          </div>
          <div className="text-right shrink-0 ml-3">
            <p className="text-xl font-bold text-foreground">{formatUSD(invoice.amount)}</p>
            <div className="mt-1.5"><StatusBadge status={invoice.status} /></div>
          </div>
        </div>

        {/* Client reply */}
        {invoice.clientReply && (
          <div className="mt-4 bg-accent/30 border border-accent rounded-xl p-4">
            <div className="flex items-center gap-2 mb-2">
              <MessageSquare className="w-3.5 h-3.5 text-primary" />
              <span className="text-xs font-semibold text-primary">Client replied · {invoice.clientReply.receivedAt}</span>
            </div>
            <p className="text-sm text-foreground italic">"{invoice.clientReply.snippet}"</p>
            <p className="text-xs text-muted-foreground mt-1">From: {invoice.clientReply.senderEmail}</p>
          </div>
        )}

        {/* Checkpoint decision card */}
        {isCheckpoint && (
          <div className="mt-4 rounded-2xl border p-5" style={{ backgroundColor: "#FDF3E3", borderColor: "#F0C97A" }}>
            <div className="flex items-center gap-2.5 mb-3">
              <div className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0" style={{ backgroundColor: "#C9943A" }}>
                <AlertCircle className="w-4 h-4 text-white" />
              </div>
              <div>
                <p className="text-sm font-bold" style={{ color: "#8A6020" }}>Your decision needed</p>
                <p className="text-xs" style={{ color: "#8A6020", opacity: 0.75 }}>{invoice.daysPastDue} days overdue — ready to send formal notice</p>
              </div>
            </div>

            <p className="text-sm mb-3" style={{ color: "#8A6020" }}>
              ChaseHQ has sent two reminders with no response. You can now send a formal payment notice — this cites your legal rights for the <strong>{invoice.jurisdiction || "US"}</strong> jurisdiction and requests payment within 7 days.
            </p>

            <p className="text-xs mb-4 italic" style={{ color: "#8A6020", opacity: 0.7 }}>
              This is a formal payment notice, not legal advice. For disputed invoices, speak to a solicitor or attorney before sending.
            </p>

            {/* Notice preview toggle */}
            <button
              onClick={() => setNoticePreviewOpen((v) => !v)}
              className="w-full flex items-center justify-between px-3 py-2 mb-3 rounded-xl text-xs font-medium"
              style={{ backgroundColor: "rgba(201,148,58,0.12)", color: "#8A6020" }}
            >
              <span>Preview formal notice</span>
              {noticePreviewOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>

            {noticePreviewOpen && (
              <div className="mb-4 rounded-xl border bg-white p-4" style={{ borderColor: "#F0C97A" }}>
                <p className="text-xs font-semibold text-foreground mb-1">Subject: {formalNotice.subject}</p>
                <p className="text-xs text-muted-foreground mb-2">From: {profile.alias || invoice.sentFrom}</p>
                <pre className="text-xs text-foreground whitespace-pre-wrap font-sans leading-relaxed">{formalNotice.message}</pre>
              </div>
            )}

            <button
              onClick={handleSendNotice}
              disabled={sendingNotice}
              className="w-full py-3.5 rounded-xl font-semibold text-sm text-white mb-2 disabled:opacity-60"
              style={{ backgroundColor: "#C9943A" }}
            >
              {sendingNotice ? "Sending…" : "Send formal notice"}
            </button>
            <button
              onClick={handleWait7Days}
              disabled={postponing}
              className="w-full flex items-center justify-center gap-1.5 py-3 rounded-xl text-sm font-medium border disabled:opacity-50"
              style={{ borderColor: "#C9943A", color: "#8A6020" }}
            >
              <Clock className="w-3.5 h-3.5" />
              {postponing ? "Postponing…" : "Wait 7 more days"}
            </button>
          </div>
        )}

        {/* Timeline */}
        <ChaseTimeline invoice={invoice} />

        {/* Details */}
        <div className="mt-4 bg-card border border-border rounded-2xl overflow-hidden">
          <button onClick={() => setDetailsOpen(!detailsOpen)} className="w-full flex items-center justify-between px-4 py-3">
            <span className="text-sm font-semibold text-foreground">Invoice Details</span>
            {detailsOpen ? <ChevronUp className="w-4 h-4 text-muted-foreground" /> : <ChevronDown className="w-4 h-4 text-muted-foreground" />}
          </button>
          {detailsOpen && (
            <div className="border-t border-border">
              {detailRows.map((r, i) => (
                <div key={r.label} className={`flex items-start justify-between px-4 py-2.5 ${i < detailRows.length - 1 ? "border-b border-border" : ""}`}>
                  <span className="text-xs text-muted-foreground">{r.label}</span>
                  <span className="text-xs font-medium text-right max-w-[60%]" style={{ color: (r as any).color || "hsl(var(--foreground))" }}>{r.value}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* AI Draft Composer — hide when at checkpoint or paid */}
        {invoice.status !== "Paid" && !isCheckpoint && <AIDraftComposer invoice={invoice} />}

        {/* Activity */}
        {invoiceActivity.length > 0 && (
          <div className="mt-4 bg-card border border-border rounded-2xl p-4 mb-4">
            <h3 className="text-sm font-semibold text-foreground mb-3">Activity</h3>
            {invoiceActivity.map((item, i) => (
              <div key={item.id} className={`flex items-start gap-3 py-2.5 ${i < invoiceActivity.length - 1 ? "border-b border-border" : ""}`}>
                <Mail className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                <div>
                  <p className="text-sm text-foreground">{item.description}</p>
                  <p className="text-xs text-muted-foreground">{item.timeAgo}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
