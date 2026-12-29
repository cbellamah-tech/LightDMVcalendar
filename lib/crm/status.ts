import { totals, r2, sum, lineTotal, lineCounts } from "./money";
import { today as todayYmd } from "./dates";
import type { Client, Invoice, Job, Payment, Quote, Settings, Visit, WorkRequest, Bill, BillPayment } from "./types";

/* The status a person sees on each record, worked out from the record and what hangs off it, so it is never
   out of date (an invoice turns "Past due" on its own the day after it is due). */

export const clientName = (c?: Pick<Client, "firstName" | "lastName" | "companyName" | "useCompany" | "title"> | null) => {
  if (!c) return "Unknown client";
  const person = [c.firstName, c.lastName].filter(Boolean).join(" ").trim();
  if (c.useCompany && c.companyName) return c.companyName;
  return person || c.companyName || "Unnamed client";
};

export const addressLine = (a?: { street1?: string; street2?: string; city?: string; state?: string; zip?: string } | null) =>
  !a ? "" : [[a.street1, a.street2].filter(Boolean).join(" "), a.city, [a.state, a.zip].filter(Boolean).join(" ")].filter((x) => x && x.trim()).join(", ");

export type Tone = "gray" | "blue" | "amber" | "green" | "red" | "purple" | "teal";
export type StatusView = { key: string; label: string; tone: Tone };

export function invoiceMoney(inv: Invoice, payments: Payment[], settings: Pick<Settings, "taxRates">) {
  const t = totals(inv, settings);
  const mine = payments.filter((p) => p.invoiceId === inv.id && p.status !== "failed");
  const paid = sum(mine.map((p) => p.amount));
  const tips = sum(mine.map((p) => p.tip || 0));
  return { ...t, paid, tips, balance: r2(t.total - paid) };
}

export function invoiceStatus(inv: Invoice, balance: number, today = todayYmd()): StatusView {
  if (inv.status === "void") return { key: "void", label: "Void", tone: "gray" };
  if (inv.status === "draft") return { key: "draft", label: "Draft", tone: "gray" };
  if (inv.status === "bad_debt") return { key: "bad_debt", label: "Bad debt", tone: "red" };
  if (balance <= 0.004) return { key: "paid", label: "Paid", tone: "green" };
  if (inv.dueDate && inv.dueDate < today) return { key: "past_due", label: "Past due", tone: "red" };
  return { key: "awaiting", label: "Awaiting payment", tone: "amber" };
}

export function quoteStatus(q: Quote, today = todayYmd()): StatusView {
  switch (q.status) {
    case "draft": return { key: "draft", label: "Draft", tone: "gray" };
    case "sent":
      if (q.expiresAt && q.expiresAt < today) return { key: "expired", label: "Expired", tone: "red" };
      return { key: "sent", label: "Awaiting response", tone: "amber" };
    case "changes": return { key: "changes", label: "Changes requested", tone: "purple" };
    case "approved": return { key: "approved", label: "Approved", tone: "green" };
    case "converted": return { key: "converted", label: "Converted", tone: "teal" };
    default: return { key: "archived", label: "Archived", tone: "gray" };
  }
}

export function requestStatus(r: WorkRequest, today = todayYmd()): StatusView {
  if (r.status === "archived") return { key: "archived", label: "Archived", tone: "gray" };
  if (r.status === "converted" || r.quoteId || r.jobId) return { key: "converted", label: "Converted", tone: "teal" };
  if (r.assessment?.completedAt || r.status === "done") return { key: "done", label: "Assessment complete", tone: "green" };
  if (r.assessment?.start) {
    const d = r.assessment.start.slice(0, 10);
    if (d < today) return { key: "overdue", label: "Overdue", tone: "red" };
    if (d === today) return { key: "today", label: "Today", tone: "blue" };
    return { key: "upcoming", label: "Upcoming", tone: "blue" };
  }
  if (r.needsApproval) return { key: "approval", label: "Needs approval", tone: "amber" };
  return { key: "new", label: "New", tone: "amber" };
}

/** What's left to bill on a job: line items not yet on an invoice (on close), or completed visits not invoiced (per visit). */
export function jobBilling(job: Job, invoices: Invoice[], visits: Visit[], settings: Pick<Settings, "taxRates">) {
  const t = totals(job, settings);
  const invs = invoices.filter((i) => i.jobIds?.includes(job.id) && i.status !== "void");
  const invoiced = sum(invs.map((i) => totals(i, settings).total));
  const jv = visits.filter((v) => v.jobId === job.id);
  let toInvoice = 0;
  if (job.billing === "per_visit") {
    const per = jv.length ? t.total : 0;
    toInvoice = r2(jv.filter((v) => v.completedAt && !v.invoiceId).length * per);
  } else if (job.billing === "on_close") {
    toInvoice = invs.length ? 0 : t.total;
  }
  return { total: t.total, cost: t.cost, invoiced, toInvoice, invoices: invs.map((i) => i.id) };
}

export function jobStatus(job: Job, visits: Visit[], needsInvoice: boolean, today = todayYmd()): StatusView {
  if (job.status === "archived") return { key: "archived", label: "Archived", tone: "gray" };
  if (job.status === "closed") return needsInvoice ? { key: "requires_invoicing", label: "Requires invoicing", tone: "purple" } : { key: "completed", label: "Completed", tone: "green" };
  const jv = visits.filter((v) => v.jobId === job.id);
  if (!jv.length) return { key: "unscheduled", label: "Unscheduled", tone: "amber" };
  if (jv.some((v) => !v.completedAt && v.date < today)) return { key: "late", label: "Late", tone: "red" };
  if (jv.some((v) => !v.completedAt && v.date === today)) return { key: "today", label: "Today", tone: "blue" };
  const open = jv.filter((v) => !v.completedAt);
  if (!open.length) return { key: "action_required", label: "Action required", tone: "purple" };
  return { key: "upcoming", label: "Upcoming", tone: "teal" };
}

export function billMoney(b: Bill, pays: BillPayment[]) {
  const total = sum(b.lines.map((l) => l.amount));
  const paid = sum(pays.filter((p) => p.billId === b.id).map((p) => p.amount));
  return { total, paid, balance: r2(total - paid) };
}
export function billStatus(b: Bill, balance: number, today = todayYmd()): StatusView {
  if (b.void) return { key: "void", label: "Void", tone: "gray" };
  if (balance <= 0.004) return { key: "paid", label: "Paid", tone: "green" };
  if (b.dueDate < today) return { key: "overdue", label: "Overdue", tone: "red" };
  return { key: "open", label: "Open", tone: "amber" };
}

export { lineTotal, lineCounts };
