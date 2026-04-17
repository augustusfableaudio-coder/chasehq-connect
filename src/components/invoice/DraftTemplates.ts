import type { Invoice } from "@/lib/data";

type Tone = "Polite" | "Friendly" | "Firm" | "Urgent";

export function getDefaultDraft(invoice: Invoice, tone: Tone): { subject: string; message: string } {
  const { client, id, amount, dueDate, daysPastDue, sentFrom } = invoice;
  const amountStr = `$${amount.toLocaleString()}`;
  const senderName = sentFrom.split("@")[0].replace(/\./g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  const templates: Record<Tone, { subject: string; message: string }> = {
    Polite: {
      subject: `Gentle reminder: Invoice ${id} for ${client}`,
      message: `Dear ${client} team,\n\nI hope this message finds you well. I wanted to kindly follow up regarding invoice ${id} for ${amountStr}, which was due on ${dueDate}${daysPastDue > 0 ? ` (${daysPastDue} days ago)` : ""}.\n\nIf the payment has already been sent, please disregard this note. Otherwise, I'd be grateful if you could let me know the expected timeline.\n\nThank you for your time.\n\nBest regards,\n${senderName}`,
    },
    Friendly: {
      subject: `Friendly reminder: Invoice ${id} for ${client}`,
      message: `Hi ${client} team,\n\nI hope you're having a great week!\n\nI'm just sending a quick note to check in on the status of invoice ${id} (${amountStr}) for the ${invoice.description.toLowerCase()}, which was due ${dueDate}${daysPastDue > 0 ? ` — ${daysPastDue} days ago` : ""}.\n\nIf you've already sent the payment, please disregard this message. Otherwise, feel free to reach out if you have any questions or need me to resend the payment details.\n\nThanks so much!\n${senderName}`,
    },
    Firm: {
      subject: `Action required: Overdue invoice ${id}`,
      message: `Dear ${client} team,\n\nI am writing to follow up on invoice ${id} for ${amountStr}, which was due on ${dueDate}${daysPastDue > 0 ? ` and is now ${daysPastDue} days overdue` : ""}.\n\nDespite previous reminders, I have not yet received payment or a response regarding this invoice. I would appreciate your prompt attention to this matter.\n\nPlease arrange payment at your earliest convenience or contact me to discuss any issues.\n\nRegards,\n${senderName}`,
    },
    Urgent: {
      subject: `URGENT: Immediate payment required – Invoice ${id}`,
      message: `Dear ${client} team,\n\nThis is an urgent follow-up regarding invoice ${id} for ${amountStr}, which was due on ${dueDate}${daysPastDue > 0 ? ` and is now ${daysPastDue} days past due` : ""}.\n\nMultiple reminders have been sent without response. If payment is not received within the next 48 hours, I may need to escalate this matter further.\n\nPlease treat this as a priority and confirm payment arrangements immediately.\n\nRegards,\n${senderName}`,
    },
  };

  return templates[tone];
}

// Jurisdiction-aware formal notice templates (Day 21 checkpoint)
export function getFormalNotice(invoice: Invoice, senderAlias?: string): { subject: string; message: string } {
  const { client, clientEmail, id, amount, dueDate, daysPastDue, sentFrom, jurisdiction, paymentDetails } = invoice;
  const amountStr = `$${amount.toLocaleString()}`;
  const from = senderAlias || sentFrom;
  const senderName = from.split("@")[0].replace(/\./g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const today = new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  const subject = `Formal payment notice — invoice ${id}, ${amountStr}`;

  const jurisdictionClauses: Record<string, string> = {
    UK: `Pursuant to the Late Payment of Commercial Debts (Interest) Act 1998, statutory interest is now accruing on the outstanding balance at a rate of 8% per annum above the Bank of England base rate from the date payment fell due.`,
    US: `Under applicable state law, including freelance protection statutes where applicable (including the NY Freelance Isn't Free Act and CA Freelance Worker Protection Act), payment of invoices within agreed terms is a legal obligation.`,
    EU: `Pursuant to EU Directive 2011/7/EU on combating late payment in commercial transactions, statutory interest is accruing on the outstanding balance from the date payment fell due.`,
    India: `This notice is issued pursuant to the terms agreed in our contract. The outstanding balance is subject to late payment charges as stipulated in our agreed payment terms.`,
    AU: `This notice is issued pursuant to our agreed contract terms. Under Australian Consumer Law and applicable commercial law, the outstanding amount remains legally enforceable.`,
  };

  const clause = jurisdictionClauses[jurisdiction] || jurisdictionClauses["US"];

  const message = `${today}

To: ${client}
Re: Invoice ${id} — Formal Payment Notice

Dear ${client},

This is a formal payment notice regarding invoice ${id} for ${amountStr}, which was due on ${dueDate} and is now ${daysPastDue} days overdue. Multiple reminders have been sent without resolution.

${clause}

You are hereby formally requested to settle the outstanding balance of ${amountStr} in full within 7 days of this notice.

Payment details:
${paymentDetails || "Please contact us for payment instructions."}

If payment is not received by the due date stated above, we reserve the right to pursue recovery through appropriate legal channels without further notice.

This is a formal payment notice, not legal advice. For disputed invoices, please seek independent legal counsel before responding.

Yours sincerely,
${senderName}
${from}`;

  return { subject, message };
}
