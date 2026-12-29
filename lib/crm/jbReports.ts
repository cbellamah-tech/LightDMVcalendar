import { loadMany } from "./db";
import { addDays, daysBetween, startOfWeek, today as todayYmd, ymdIn } from "./dates";
import { lineCounts, lineTotal, money, r2, sum, totals } from "./money";
import { getSettings } from "./setup";
import { addressLine, clientName, invoiceMoney, invoiceStatus, jobBilling, jobStatus, quoteStatus, requestStatus } from "./status";
import type { Client, Invoice } from "./types";
import { isTableReport, OWNER_REPORTS, type RCol, type RResult } from "./reportList";
export { isTableReport };
export type { RResult };

/* The Reports page, laid out the way field-service owners expect: a list of reports by area, and each report a
   table with columns you can show or hide, filters, a date range and an export. Every report returns the same
   shape so one screen draws them all. */

const C = (key: string, label: string, type?: RCol["type"], extra: Partial<RCol> = {}): RCol => ({ key, label, type, ...extra });
const H = (key: string, label: string, type?: RCol["type"], extra: Partial<RCol> = {}): RCol => C(key, label, type, { hidden: true, ...extra });
/** Timestamps count on the business's local day, not the UTC day. */
const day = (d: string) => (d.length > 10 ? ymdIn(new Date(d)) : d);
const inRange = (d: string | undefined, from: string, to: string) => !!d && day(d) >= from && day(d) <= to;
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);

function weeks(from: string, to: string) {
  const out: { from: string; to: string; label: string }[] = [];
  let w = startOfWeek(from);
  const span = daysBetween(from, to);
  const step = span > 120 ? 28 : 7;
  while (w <= to && out.length < 60) { const end = addDays(w, step - 1); out.push({ from: w, to: end, label: new Date(w + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric" }) }); w = addDays(w, step); }
  return out;
}

export async function tableReport(id: string, q: Record<string, string>, owner: boolean): Promise<RResult> {
  if (OWNER_REPORTS.has(id) && !owner) throw new Error("Only an owner can see this report.");
  const s = await getSettings();
  const t = todayYmd();
  const from = q.from || addDays(t, -30);
  const to = q.to || t;
  const d = await loadMany(["clients", "requests", "quotes", "jobs", "visits", "invoices", "payments", "items", "members", "time", "activity", "payouts"]);
  const cs = new Map(d.clients.map((c) => [c.id, c]));
  const ms = new Map(d.members.map((m) => [m.id, m]));
  const cn = (id?: string) => clientName(cs.get(id || ""));
  const who = (ids: string[]) => ids.map((x) => ms.get(x)?.name).filter(Boolean).join(", ");
  const prop = (c: Client | undefined, pid?: string) => addressLine(c?.properties.find((p) => p.id === pid) || c?.properties[0]);
  const live = d.payments.filter((p) => p.status !== "failed");
  const money$ = (inv: Invoice) => invoiceMoney(inv, live, s);

  switch (id) {
    /* ---------- Referrals: lifetime value = everything a client has paid (all time). ---------- */
    case "referrals": {
      const paidBy = new Map<string, number>();
      for (const p of live) if (p.clientId) paidBy.set(p.clientId, r2((paidBy.get(p.clientId) ?? 0) + p.amount));
      const rows = d.clients.filter((c) => c.referredBy && inRange((c.referredAt || c.createdAt).slice(0, 10), from, to)).map((c) => ({
        _href: `/crm/clients/${c.id}`, _ref: `/crm/clients/${c.referredBy}`, date: (c.referredAt || c.createdAt).slice(0, 10), client: cn(c.id), referrer: cn(c.referredBy), via: c.referredVia === "link" ? "Referral link" : "Added by hand",
        value: paidBy.get(c.id) ?? 0, referrerValue: paidBy.get(c.referredBy!) ?? 0, referrerCount: d.clients.filter((x) => x.referredBy === c.referredBy).length,
      })).sort((a, b) => b.date.localeCompare(a.date));
      return { id, title: "Referrals", dateLabel: "Referred within", filters: [{ key: "via", label: "How" }, { key: "referrer", label: "Referred by" }],
        columns: [C("date", "Referred", "date"), C("client", "New client", undefined, { link: "_href" }), C("referrer", "Referred by", undefined, { link: "_ref" }), C("via", "How"), C("value", "New client's lifetime value", "money", { total: true }), C("referrerCount", "Referrer's referrals", "num"), C("referrerValue", "Referrer's own lifetime value", "money")], rows };
    }

    /* ---------- Payments ---------- */
    case "transactions": {
      const rows = live.filter((p) => inRange(p.date, from, to)).map((p) => {
        const inv = d.invoices.find((i) => i.id === p.invoiceId);
        const qu = d.quotes.find((x) => x.id === p.quoteId);
        return { _href: inv ? `/crm/invoices/${inv.id}` : qu ? `/crm/quotes/${qu.id}` : `/crm/clients/${p.clientId}`, date: p.date, client: cn(p.clientId), type: p.amount < 0 ? "Refund" : p.invoiceId ? "Payment" : "Deposit",
          method: p.reference || p.method, doc: inv ? `Invoice #${inv.num}` : qu ? `Quote #${qu.num}` : "", amount: p.amount, tip: p.tip || 0, fee: p.fee || 0, net: r2(p.amount + (p.tip || 0) - (p.fee || 0)),
          status: p.amount < 0 ? "Refund" : p.status === "pending" ? "Pending" : p.status === "refunded" ? "Refunded" : "Succeeded", online: p.stripe ? "Yes" : "No", payout: p.stripe?.payoutDate || "" };
      }).sort((a, b) => b.date.localeCompare(a.date));
      return { id, title: "Transactions", dateLabel: "Paid within", filters: [{ key: "type", label: "Type" }, { key: "status", label: "Status" }, { key: "online", label: "Online" }],
        columns: [C("date", "Date", "date"), C("client", "Client", undefined, { link: "_href" }), C("type", "Type"), C("method", "Method"), C("doc", "For"), C("amount", "Amount", "money", { total: true }), C("tip", "Tip", "money", { total: true }), C("fee", "Fee", "money", { total: true }), C("net", "Net", "money", { total: true }), C("status", "Status"), H("online", "Taken online"), C("payout", "Payout date", "date")], rows };
    }
    case "payouts": {
      const rows = d.payouts.filter((p) => inRange(p.arrival, from, to) || inRange(p.created, from, to)).map((p: any) => ({ created: p.created?.slice(0, 10), arrival: p.arrival, status: p.status === "paid" ? "Paid" : p.status === "in_transit" ? "In transit" : p.status, method: p.method === "instant" ? "Instant" : "Standard", count: (p.charges ?? []).length, amount: p.amount }))
        .sort((a, b) => b.arrival.localeCompare(a.arrival));
      return { id, title: "Payouts", dateLabel: "Arriving within", columns: [C("created", "Initiated", "date"), C("arrival", "Arrival date", "date"), C("status", "Status"), C("method", "Type"), C("count", "Payments", "num"), C("amount", "Amount", "money", { total: true })], rows, filters: [{ key: "status", label: "Status" }] };
    }

    /* ---------- Financial ---------- */
    case "projected_income":
    case "aged_receivables": {
      const open = d.invoices.filter((i) => i.status === "sent").map((i) => ({ i, m: money$(i) })).filter((x) => x.m.balance > 0.004);
      const rows = open.map(({ i, m }) => {
        const c = cs.get(i.clientId);
        const late = i.dueDate ? daysBetween(i.dueDate, t) : 0;
        return { _href: `/crm/invoices/${i.id}`, client: clientName(c), num: i.num, total: m.total, balance: m.balance, due: i.dueDate, issued: i.issueDate, late, lateBy: late > 0 ? (late >= 365 ? `about ${Math.round(late / 365)} year${late >= 730 ? "s" : ""}` : late >= 30 ? `${Math.round(late / 30)} month${late >= 60 ? "s" : ""}` : `${late} day${late === 1 ? "" : "s"}`) : "", phone: c?.phone, email: c?.email };
      }).sort((a, b) => (a.due || "").localeCompare(b.due || ""));
      const B = (label: string, f: (r: any) => boolean, color: string) => { const xs = rows.filter(f); return { label, count: xs.length, amount: sum(xs.map((x) => x.balance)), color }; };
      if (id === "projected_income") {
        const buckets = [B("late invoices", (r) => r.late > 0, "#C0392B"), B("invoices due today", (r) => r.late === 0, "#E67E22"), B("invoices due in less than 7 days", (r) => r.late < 0 && r.late > -7, "#D4AC0D"), B("invoices due in 7 to 30 days", (r) => r.late <= -7 && r.late >= -30, "#2E7D46"), B("invoices due in more than 30 days", (r) => r.late < -30, "#1F5FAD")];
        return { id, title: "Projected Income", noDates: true, overview: { buckets, total: { label: "outstanding invoices", count: rows.length, amount: sum(rows.map((r) => r.balance)) }, link: { label: "View Aged Receivables Report", href: "/crm/reports/aged_receivables" } },
          columns: [C("client", "Client name", undefined, { link: "_href" }), C("num", "Invoice number", "num"), C("total", "Total $", "money", { total: true }), C("balance", "Balance $", "money", { total: true }), C("due", "Due date", "date"), C("issued", "Issued date", "date"), C("phone", "Contact"), H("email", "Email")], rows, defaultSort: "due" };
      }
      const lateRows = rows.filter((r) => r.late > 0);
      const buckets = [B("overdue by less than 30 days", (r) => r.late > 0 && r.late < 30, "#2E7D46"), B("overdue by 30 to 60 days", (r) => r.late >= 30 && r.late < 60, "#D4AC0D"), B("overdue by 60 to 90 days", (r) => r.late >= 60 && r.late < 90, "#E67E22"), B("overdue by greater than 90 days", (r) => r.late >= 90, "#C0392B")];
      return { id, title: "Aged Receivables", noDates: true, overview: { buckets, total: { label: "late invoices", count: lateRows.length, amount: sum(lateRows.map((r) => r.balance)) }, link: { label: "View Projected Income Report", href: "/crm/reports/projected_income" } },
        columns: [C("client", "Client name", undefined, { link: "_href" }), C("total", "Total $", "money", { total: true }), C("balance", "Balance $", "money", { total: true }), C("due", "Due", "date"), C("issued", "Issued", "date"), C("num", "Invoice number", "num"), C("lateBy", "Late by"), C("email", "Email"), H("phone", "Phone")], rows: lateRows, defaultSort: "due" };
    }
    case "transaction_list": {
      const rows: any[] = [];
      for (const i of d.invoices.filter((i) => ["sent", "bad_debt"].includes(i.status) && inRange(i.issueDate, from, to))) rows.push({ _href: `/crm/invoices/${i.id}`, date: i.issueDate, client: cn(i.clientId), type: "Invoice", ref: `#${i.num}`, desc: i.subject, amount: money$(i).total });
      for (const p of live.filter((p) => inRange(p.date, from, to))) rows.push({ _href: p.invoiceId ? `/crm/invoices/${p.invoiceId}` : `/crm/clients/${p.clientId}`, date: p.date, client: cn(p.clientId), type: p.amount < 0 ? "Refund" : p.invoiceId ? "Payment" : "Deposit", ref: p.reference || p.method, desc: p.notes || "", amount: -p.amount });
      for (const i of d.invoices.filter((i) => i.status === "bad_debt" && inRange(i.updatedAt, from, to))) rows.push({ _href: `/crm/invoices/${i.id}`, date: i.updatedAt?.slice(0, 10), client: cn(i.clientId), type: "Bad debt", ref: `#${i.num}`, desc: "", amount: -money$(i).balance });
      rows.sort((a, b) => b.date.localeCompare(a.date));
      return { id, title: "Transaction list", dateLabel: "Dated within", filters: [{ key: "type", label: "Type" }], columns: [C("date", "Date", "date"), C("client", "Client", undefined, { link: "_href" }), C("type", "Type"), C("ref", "Reference"), H("desc", "Description"), C("amount", "Amount", "money", { total: true })], rows, note: "Invoices add to what clients owe; payments, deposits and bad debt take it away." };
    }
    case "invoices": {
      const rows = d.invoices.filter((i) => i.status !== "draft" ? inRange(i.issueDate, from, to) : inRange(i.createdAt, from, to)).map((i) => {
        const c = cs.get(i.clientId); const m = money$(i); const v = invoiceStatus(i, m.balance, t);
        const lastPay = live.filter((p) => p.invoiceId === i.id).map((p) => p.date).sort().pop();
        return { _href: `/crm/invoices/${i.id}`, num: i.num, client: clientName(c), subject: i.subject, status: v.label, issued: i.issueDate, due: i.dueDate, paidOn: m.balance <= 0.004 && m.total > 0 ? lastPay : "", subtotal: m.subtotal, discount: m.discount, tax: m.tax, total: m.total, paid: m.paid, balance: m.balance, sales: ms.get((i as any).salespersonId)?.name || "", jobs: (i.jobIds ?? []).map((j) => `#${d.jobs.find((x) => x.id === j)?.num ?? ""}`).join(", "), email: c?.email, phone: c?.phone, address: prop(c, i.propertyId), source: c?.source };
      }).sort((a, b) => b.num - a.num);
      return { id, title: "Invoices", dateLabel: "Issued within", filters: [{ key: "status", label: "Status" }, { key: "client", label: "Client" }, { key: "sales", label: "Salesperson" }],
        columns: [C("num", "Invoice #", "num", { link: "_href" }), C("client", "Client name"), C("subject", "Subject"), C("status", "Status"), C("issued", "Issued date", "date"), C("due", "Due date", "date"), H("paidOn", "Paid date", "date"), H("subtotal", "Subtotal ($)", "money", { total: true }), H("discount", "Discount ($)", "money", { total: true }), C("tax", "Tax ($)", "money", { total: true }), C("total", "Total ($)", "money", { total: true }), H("paid", "Paid ($)", "money", { total: true }), C("balance", "Balance ($)", "money", { total: true }), H("sales", "Salesperson"), H("jobs", "Job #s"), H("email", "Client email"), H("phone", "Client phone"), H("address", "Service address"), H("source", "Lead source")], rows };
    }
    case "taxation": {
      const cash = q.basis === "cash";
      const map = new Map<string, { name: string; rate: number; sales: number; taxable: number; tax: number; collected: number; awaiting: number }>();
      for (const i of d.invoices.filter((i) => ["sent", "bad_debt"].includes(i.status))) {
        const m = money$(i);
        const rate = s.taxRates.find((x) => x.id === i.taxRateId) || (i.taxRateId === undefined ? s.taxRates.find((x) => x.isDefault) : undefined);
        const k = rate?.id || "none";
        const r = map.get(k) ?? { name: rate?.name || "No tax", rate: rate?.rate || 0, sales: 0, taxable: 0, tax: 0, collected: 0, awaiting: 0 };
        if (cash) {
          const paid = live.filter((p) => p.invoiceId === i.id && inRange(p.date, from, to)).reduce((a, p) => a + p.amount, 0);
          if (!paid || !m.total) continue;
          const share = Math.min(1, paid / m.total);
          r.sales = r2(r.sales + m.total * share - m.tax * share); r.taxable = r2(r.taxable + m.taxable * share); r.tax = r2(r.tax + m.tax * share); r.collected = r.tax;
        } else {
          if (!inRange(i.issueDate, from, to)) continue;
          const share = m.total ? Math.max(0, Math.min(1, m.paid / m.total)) : 0;
          r.sales = r2(r.sales + m.total - m.tax); r.taxable = r2(r.taxable + m.taxable); r.tax = r2(r.tax + m.tax); r.collected = r2(r.collected + m.tax * share); r.awaiting = r2(r.awaiting + m.tax * (1 - share));
        }
        map.set(k, r);
      }
      const rows = [...map.values()].map((r) => ({ ...r, rateLabel: `${r.rate}%` }));
      return { id, title: "Taxation Report", dateLabel: cash ? "Collected within" : "Issued within", options: { basis: true },
        note: cash ? "Cash report: only payments and deposits collected in the period." : "Accrual report: expected revenue for all invoices marked as sent.",
        columns: [C("name", "Tax"), C("rateLabel", "Rate"), C("sales", "Sales before tax", "money", { total: true }), C("taxable", "Taxable sales", "money", { total: true }), C("tax", "Tax", "money", { total: true }), C("collected", "Collected", "money", { total: true }), ...(cash ? [] : [C("awaiting", "Awaiting collection", "money", { total: true })])], rows };
    }
    case "bad_debt": {
      const rows = d.invoices.filter((i) => i.status === "bad_debt").map((i) => { const m = money$(i); return { _href: `/crm/invoices/${i.id}`, num: i.num, client: cn(i.clientId), subject: i.subject, issued: i.issueDate, marked: i.updatedAt?.slice(0, 10), total: m.total, balance: m.balance }; });
      return { id, title: "Bad debt", noDates: true, columns: [C("num", "Invoice #", "num", { link: "_href" }), C("client", "Client"), C("subject", "Subject"), C("issued", "Issued", "date"), C("marked", "Marked bad debt", "date"), C("total", "Total", "money", { total: true }), C("balance", "Written off", "money", { total: true })], rows };
    }
    case "client_balance": {
      const rows = d.clients.map((c) => {
        const inv = d.invoices.filter((i) => i.clientId === c.id && i.status === "sent");
        const invoiced = sum(inv.map((i) => money$(i).total));
        const owed = sum(inv.map((i) => money$(i).balance));
        const credit = sum(live.filter((p) => p.clientId === c.id && !p.invoiceId).map((p) => p.amount));
        const paid = sum(live.filter((p) => p.clientId === c.id).map((p) => p.amount));
        return { _href: `/crm/clients/${c.id}`, client: clientName(c), invoiced, paid, credit, balance: r2(owed - credit), email: c.email, phone: c.phone };
      }).filter((r) => r.invoiced || r.paid || r.credit).sort((a, b) => b.balance - a.balance);
      return { id, title: "Client balance summary", noDates: true, filters: [], columns: [C("client", "Client", undefined, { link: "_href" }), C("invoiced", "Invoiced", "money", { total: true }), C("paid", "Paid", "money", { total: true }), C("credit", "Deposits and credit", "money", { total: true }), C("balance", "Balance", "money", { total: true }), H("email", "Email"), H("phone", "Phone")], rows };
    }

    /* ---------- Work ---------- */
    case "visits": {
      const rows = d.visits.filter((v) => inRange(v.date, from, to) && v.kind !== "event").map((v) => {
        const j = d.jobs.find((x) => x.id === v.jobId); const c = cs.get(v.clientId || j?.clientId || "");
        const mins = sum(d.time.filter((x) => x.visitId === v.id).map((x) => x.minutes));
        return { _href: j ? `/crm/jobs/${j.id}` : "/crm/schedule", date: v.date, client: clientName(c), title: v.title, job: j ? j.num : "", team: who(v.assignees) || "Unassigned", status: v.completedAt ? "Completed" : v.date < t ? "Late" : "Upcoming",
          start: v.startTime || "Anytime", end: v.endTime || "", address: prop(c, j?.propertyId), hours: r2(mins / 60), completedBy: v.completedBy || "", type: v.kind === "task" ? "Task" : "Visit", notes: v.instructions || "" };
      }).sort((a, b) => a.date.localeCompare(b.date));
      return { id, title: "Visits", dateLabel: "Scheduled within", filters: [{ key: "status", label: "Status" }, { key: "team", label: "Assigned to" }, { key: "type", label: "Type" }],
        columns: [C("date", "Date", "date"), C("client", "Client name", undefined, { link: "_href" }), C("title", "Title"), C("job", "Job #", "num"), C("team", "Assigned to"), C("status", "Status"), C("start", "Start time"), H("end", "End time"), C("address", "Address"), C("hours", "Time tracked", "hours", { total: true }), H("completedBy", "Completed by"), H("type", "Type"), H("notes", "Instructions")], rows };
    }
    case "one_off_jobs":
    case "recurring_jobs": {
      const kind = id === "one_off_jobs" ? "one_off" : "recurring";
      const rows = d.jobs.filter((j) => j.kind === kind && inRange(j.startDate || j.createdAt, from, to)).map((j) => {
        const c = cs.get(j.clientId); const b = jobBilling(j, d.invoices, d.visits, s); const v = jobStatus(j, d.visits, b.toInvoice > 0, t);
        const vs = d.visits.filter((x) => x.jobId === j.id);
        const r = j.recurrence;
        return { _href: `/crm/jobs/${j.id}`, num: j.num, client: clientName(c), title: j.title, status: v.label, start: j.startDate, end: j.endDate || j.closedAt?.slice(0, 10), total: b.total, invoiced: b.invoiced, toInvoice: b.toInvoice,
          visits: vs.length, done: vs.filter((x) => x.completedAt).length, remaining: vs.filter((x) => !x.completedAt).length, team: who(j.assignees), sales: ms.get(j.salespersonId || "")?.name || "", address: prop(c, j.propertyId), email: c?.email, phone: c?.phone, source: c?.source,
          frequency: r ? `Every ${r.interval > 1 ? `${r.interval} ` : ""}${{ daily: "day", weekly: "week", monthly: "month", yearly: "year" }[r.freq]}${r.interval > 1 ? "s" : ""}` : "", billing: { on_close: "When job closes", per_visit: "Per visit", none: "Not billed" }[j.billing] };
      }).sort((a, b) => b.num - a.num);
      return { id, title: kind === "one_off" ? "One-off jobs" : "Recurring jobs", dateLabel: "Starting within", filters: [{ key: "status", label: "Status" }, { key: "team", label: "Assigned to" }, { key: "sales", label: "Salesperson" }],
        columns: [C("num", "Job #", "num", { link: "_href" }), C("client", "Client name"), C("title", "Title"), C("status", "Status"), C("start", "Start date", "date"), C("end", kind === "one_off" ? "Completed date" : "End date", "date"),
          ...(kind === "recurring" ? [C("frequency", "Frequency"), C("done", "Visits completed", "num", { total: true }), C("remaining", "Visits remaining", "num", { total: true })] : [C("visits", "Visits", "num", { total: true })]),
          C("total", "Total ($)", "money", { total: true }), H("invoiced", "Invoiced ($)", "money", { total: true }), H("toInvoice", "Left to invoice ($)", "money", { total: true }), H("team", "Assigned to"), H("sales", "Salesperson"), H("billing", "Billing"), H("address", "Service address"), H("email", "Client email"), H("phone", "Client phone"), H("source", "Lead source")], rows };
    }
    case "requests": {
      const rows = d.requests.filter((r) => inRange(r.createdAt, from, to)).map((r) => {
        const c = cs.get(r.clientId); const v = requestStatus(r, t);
        return { _href: `/crm/requests/${r.id}`, num: r.num, client: clientName(c), title: r.title, status: v.label, created: r.createdAt.slice(0, 10), assessment: r.assessment?.start?.slice(0, 10) || "", assessedBy: who(r.assessment?.assignees ?? []), source: r.source || c?.source || "", phone: c?.phone, email: c?.email, address: prop(c, r.propertyId), quote: r.quoteId ? `#${d.quotes.find((x) => x.id === r.quoteId)?.num ?? ""}` : "", details: r.details || "" };
      }).sort((a, b) => b.num - a.num);
      return { id, title: "Requests", dateLabel: "Requested within", filters: [{ key: "status", label: "Status" }, { key: "source", label: "Lead source" }],
        columns: [C("num", "Request #", "num", { link: "_href" }), C("client", "Client name"), C("title", "Title"), C("status", "Status"), C("created", "Requested on", "date"), C("assessment", "Assessment date", "date"), H("assessedBy", "Assessment team"), C("source", "Lead source"), H("phone", "Phone"), H("email", "Email"), H("address", "Address"), H("quote", "Quote #"), H("details", "Details")], rows };
    }
    case "checklists": {
      const rows = d.jobs.filter((j) => (j.checklist ?? []).length && inRange(j.startDate || j.createdAt, from, to)).flatMap((j) => (j.checklist ?? []).map((x) => ({ _href: `/crm/jobs/${j.id}`, job: j.num, client: cn(j.clientId), title: j.title, item: x.text, done: x.done ? "Done" : "Not done", date: j.startDate })));
      return { id, title: "Checklists", dateLabel: "Jobs starting within", filters: [{ key: "done", label: "Status" }], columns: [C("job", "Job #", "num", { link: "_href" }), C("client", "Client"), C("title", "Job title"), C("date", "Date", "date"), C("item", "Checklist item"), C("done", "Status")], rows };
    }
    case "quotes": {
      const qs = d.quotes.filter((x) => inRange(x.createdAt, from, to));
      const rows = qs.map((x) => {
        const c = cs.get(x.clientId); const tt = totals(x, s); const v = quoteStatus(x, t);
        const dep = sum(live.filter((p) => p.quoteId === x.id).map((p) => p.amount));
        return { _href: `/crm/quotes/${x.id}`, num: x.num, client: clientName(c), status: v.label, lines: x.items.filter(lineCounts).map((l) => l.name).join(", "), source: c?.source, email: c?.email, phone: c?.phone, propName: c?.properties.find((p) => p.id === x.propertyId)?.label || "", address: prop(c, x.propertyId),
          sales: ms.get(x.salespersonId || "")?.name || "", title: x.title, subtotal: tt.subtotal, total: tt.total, discount: tt.discount, deposit: tt.deposit, collected: dep, jobs: x.jobId ? `#${d.jobs.find((j) => j.id === x.jobId)?.num ?? ""}` : "",
          drafted: x.createdAt.slice(0, 10), sent: x.sentAt?.slice(0, 10) || "", approved: x.approvedAt?.slice(0, 10) || "" };
      }).sort((a, b) => b.num - a.num);
      const W = weeks(from, to);
      const isSent = (x: any) => x.sentAt || ["sent", "changes", "approved", "converted"].includes(x.status);
      const isWon = (x: any) => ["approved", "converted"].includes(x.status);
      const wk = (f: (x: any) => boolean, val: boolean) => W.map((w) => { const xs = qs.filter((x) => inRange((x.sentAt || x.createdAt), w.from, w.to) && f(x)); return val ? sum(xs.map((x) => totals(x, s).total)) : xs.length; });
      const sentN = qs.filter(isSent), wonN = qs.filter(isWon);
      const conv = W.map((w, i) => { const a = wk(isSent, false)[i]; const b = wk(isWon, false)[i]; return pct(b, a); });
      return { id, title: "Quotes", dateLabel: "Drafted within", filters: [{ key: "client", label: "Client" }, { key: "sales", label: "Salesperson" }, { key: "status", label: "Status" }],
        charts: [
          { kind: "line", title: "Conversion rate", value: `${Math.round(pct(wonN.length, sentN.length))}%`, fmt: "pct", x: W.map((w) => w.label), series: [{ label: "Conversion", color: "#1D4380", values: conv }] },
          { kind: "bars", title: "", fmt: "money", x: W.map((w) => w.label), series: [
            { label: "Sent", color: "#8FA6CC", values: wk(isSent, true), total: `${money(sum(sentN.map((x) => totals(x, s).total)), false)}|${sentN.length}` },
            { label: "Converted", color: "#112E5B", values: wk(isWon, true), total: `${money(sum(wonN.map((x) => totals(x, s).total)), false)}|${wonN.length}` }] },
        ],
        columns: [C("num", "Quote #", "num", { link: "_href" }), C("client", "Client name"), H("source", "Lead source"), H("email", "Client email"), H("phone", "Client phone"), H("propName", "Service property name"), H("address", "Service address"), H("sales", "Salesperson"), H("title", "Title"), C("status", "Status"), C("lines", "Line items"),
          H("subtotal", "Subtotal ($)", "money", { total: true }), C("total", "Total ($)", "money", { total: true }), H("discount", "Discount ($)", "money", { total: true }), H("deposit", "Required deposit ($)", "money", { total: true }), H("collected", "Collected deposit ($)", "money", { total: true }), H("jobs", "Job #s"), C("drafted", "Drafted date", "date"), C("sent", "Sent date", "date"), H("approved", "Approved date", "date")], rows };
    }
    case "team_productivity": {
      const rows = d.members.map((m) => {
        const vs = d.visits.filter((v) => v.assignees.includes(m.id) && inRange(v.date, from, to) && v.jobId);
        let revenue = 0;
        for (const v of vs) { const j = d.jobs.find((x) => x.id === v.jobId); if (!j) continue; const n = d.visits.filter((x) => x.jobId === j.id).length || 1; revenue += (totals(j, s).subtotal - totals(j, s).discount) / n / (v.assignees.length || 1); }
        const te = d.time.filter((x) => x.memberId === m.id && inRange(x.date, from, to));
        const onJobs = sum(te.filter((x) => x.jobId).map((x) => x.minutes)) / 60;
        const general = sum(te.filter((x) => !x.jobId).map((x) => x.minutes)) / 60;
        return { name: m.name, visits: vs.length, revenue: r2(revenue), onJobs: r2(onJobs), general: r2(general), totalTime: r2(onJobs + general), perHour: onJobs ? r2(revenue / onJobs) : 0 };
      }).filter((r) => r.visits || r.totalTime);
      return { id, title: "Team productivity", columns: [C("name", "Name"), C("visits", "Visits", "num", { total: true }), C("revenue", "Job revenue ($)", "money", { total: true }), C("onJobs", "Time tracked on jobs", "hours", { total: true }), C("general", "General time tracked", "hours", { total: true }), C("totalTime", "Total time tracked", "hours", { total: true }), C("perHour", "Job revenue per hour ($)", "money")], rows };
    }
    case "salesperson_performance": {
      const qs = d.quotes.filter((x) => inRange(x.createdAt, from, to));
      const ids = [...new Set([...qs.map((x) => x.salespersonId || ""), ...d.invoices.map((i: any) => i.salespersonId || "")])];
      const rows = ids.map((sid) => {
        const mine = qs.filter((x) => (x.salespersonId || "") === sid);
        const val = (xs: typeof mine) => sum(xs.map((x) => totals(x, s).total));
        const sent = mine.filter((x) => x.sentAt || ["sent", "changes", "approved", "converted"].includes(x.status));
        const conv = mine.filter((x) => ["approved", "converted"].includes(x.status));
        const draft = mine.filter((x) => x.status === "draft");
        const arch = mine.filter((x) => x.status === "archived");
        const inv = d.invoices.filter((i: any) => (i.salespersonId || "") === sid && ["sent", "bad_debt"].includes(i.status) && inRange(i.issueDate, from, to));
        return { name: ms.get(sid)?.name || "No salesperson", sent: sent.length, sentV: val(sent), conv: conv.length, convV: val(conv), rate: pct(conv.length, sent.length), drafted: draft.length, draftedV: val(draft), archived: arch.length, archivedV: val(arch), issued: inv.length, issuedV: sum(inv.map((i) => money$(i).total)) };
      }).filter((r) => r.sent || r.drafted || r.issued || r.archived);
      return { id, title: "Salesperson performance", dateLabel: "Drafted within", columns: [C("name", "Salesperson"), C("sent", "Sent Quotes", "num", { total: true }), C("sentV", "Sent Quotes ($)", "money", { total: true }), C("conv", "Converted Quotes", "num", { total: true }), C("convV", "Converted Quotes ($)", "money", { total: true }), C("rate", "Conversion Rate", "pct"), C("drafted", "Drafted Quotes", "num", { total: true }), C("draftedV", "Drafted Quotes ($)", "money", { total: true }), C("archived", "Archived Quotes", "num", { total: true }), C("archivedV", "Archived Quotes ($)", "money", { total: true }), C("issued", "Issued Invoices", "num", { total: true }), C("issuedV", "Issued Invoices ($)", "money", { total: true })], rows };
    }
    case "products_services": {
      const map = new Map<string, any>();
      const add = (name: string, itemId: string | undefined, where: "q" | "j" | "i", qty: number, amt: number) => {
        const it = d.items.find((x) => x.id === itemId) || d.items.find((x) => x.name === name);
        const k = it?.id || `n:${name}`;
        const r = map.get(k) ?? { name: it?.name || name, type: it ? (it.kind === "product" ? "Product" : "Service") : "Custom", qQty: 0, qAmt: 0, jQty: 0, jAmt: 0, iQty: 0, iAmt: 0 };
        r[`${where}Qty`] = r2(r[`${where}Qty`] + qty); r[`${where}Amt`] = r2(r[`${where}Amt`] + amt); map.set(k, r);
      };
      for (const x of d.quotes.filter((x) => inRange(x.createdAt, from, to))) for (const l of x.items.filter(lineCounts)) add(l.name, l.itemId, "q", l.qty, lineTotal(l));
      for (const j of d.jobs.filter((j) => inRange(j.startDate || j.createdAt, from, to))) for (const l of j.items) add(l.name, l.itemId, "j", l.qty, lineTotal(l));
      for (const i of d.invoices.filter((i) => ["sent", "bad_debt"].includes(i.status) && inRange(i.issueDate, from, to))) for (const l of i.items) add(l.name, l.itemId, "i", l.qty, lineTotal(l));
      const rows = [...map.values()].sort((a, b) => b.iAmt - a.iAmt || b.qAmt - a.qAmt);
      return { id, title: "Products & Services", filters: [{ key: "type", label: "Type" }], columns: [C("name", "Name"), C("type", "Type"), C("qQty", "Quoted qty", "num", { total: true }), C("qAmt", "Quoted ($)", "money", { total: true }), C("jQty", "On jobs qty", "num", { total: true }), C("jAmt", "On jobs ($)", "money", { total: true }), C("iQty", "Invoiced qty", "num", { total: true }), C("iAmt", "Invoiced ($)", "money", { total: true })], rows };
    }
    case "timesheets": {
      const rows = d.time.filter((x) => inRange(x.date, from, to)).map((x) => {
        const m = ms.get(x.memberId); const j = d.jobs.find((y) => y.id === x.jobId);
        const tm = (iso?: string) => (iso ? new Date(iso).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }) : "");
        return { _href: j ? `/crm/jobs/${j.id}` : "/crm/timesheets", date: x.date, name: m?.name || "", job: j ? `#${j.num} ${j.title}` : "General", client: j ? cn(j.clientId) : "", start: tm(x.start), end: x.end ? tm(x.end) : x.start ? "Running" : "", hours: r2(x.minutes / 60), approved: x.approved ? "Approved" : "Not approved", notes: x.notes || "", ...(owner ? { cost: r2((x.minutes / 60) * (m?.costRate ?? 0)) } : {}) };
      }).sort((a, b) => b.date.localeCompare(a.date));
      return { id, title: "Timesheets", dateLabel: "Worked within", filters: [{ key: "name", label: "Team member" }, { key: "approved", label: "Approval" }],
        columns: [C("date", "Date", "date"), C("name", "Team member"), C("job", "Job", undefined, { link: "_href" }), H("client", "Client"), C("start", "Start"), C("end", "End"), C("hours", "Hours", "hours", { total: true }), C("approved", "Approval"), H("notes", "Notes"), ...(owner ? [C("cost", "Labor cost ($)", "money", { total: true })] : [])], rows };
    }
    case "job_profitability": {
      const { runReport } = await import("./reports");
      const r: any = await runReport("profit", { from, to }, owner);
      return { id, title: "Job profitability", dateLabel: "Jobs within", columns: [C("label", "Job", undefined, { link: "_href" }), C("client", "Client"), C("revenue", "Revenue ($)", "money", { total: true }), C("lineCost", "Item cost ($)", "money", { total: true }), C("labor", "Labor ($)", "money", { total: true }), C("expenses", "Expenses ($)", "money", { total: true }), C("profit", "Profit ($)", "money", { total: true }), C("margin", "Margin")], rows: r.rows.map((x: any) => ({ ...x, _href: `/crm/jobs/${x.id}` })) };
    }

    /* ---------- Expenses ---------- */
    case "expenses": {
      const b = await loadMany(["expenses", "accounts", "vendors"]);
      const acc = new Map(b.accounts.map((a) => [a.id, a.name]));
      const rows = b.expenses.filter((e) => !e.void && inRange(e.date, from, to)).flatMap((e) => e.lines.map((l) => {
        const j = d.jobs.find((x) => x.id === l.jobId);
        return { _href: `/crm/books/expenses`, date: e.date, payee: e.payee || b.vendors.find((v) => v.id === e.vendorId)?.name || "", category: acc.get(l.accountId) || "", desc: l.description || e.memo || "", job: j ? `#${j.num} ${j.title}` : "", paidFrom: acc.get(e.accountId) || "", by: ms.get(e.memberId || "")?.name || "", amount: l.amount, receipt: e.receiptUrl ? "Yes" : "No", reimburse: e.reimburse ? "Yes" : "No" };
      })).sort((a, b) => b.date.localeCompare(a.date));
      return { id, title: "Expenses", dateLabel: "Dated within", filters: [{ key: "category", label: "Category" }, { key: "paidFrom", label: "Paid from" }, { key: "by", label: "Team member" }],
        columns: [C("date", "Date", "date"), C("payee", "Payee", undefined, { link: "_href" }), C("category", "Category"), C("desc", "Description"), C("job", "Job"), C("paidFrom", "Paid from"), H("by", "Team member"), C("amount", "Total ($)", "money", { total: true }), H("receipt", "Receipt"), H("reimburse", "Reimburse")], rows };
    }

    /* ---------- Clients ---------- */
    case "clients": {
      const paidBy = new Map<string, number>();
      for (const p of live) paidBy.set(p.clientId, r2((paidBy.get(p.clientId) ?? 0) + p.amount));
      const hasWork = new Set([...d.jobs.map((j) => j.clientId), ...d.invoices.map((i) => i.clientId)]);
      const rows = d.clients.filter((c) => inRange(c.createdAt, from, to)).map((c) => ({ _href: `/crm/clients/${c.id}`, name: clientName(c), company: c.companyName || "", source: c.source || "", created: c.createdAt.slice(0, 10), status: c.archived ? "Archived" : hasWork.has(c.id) ? "Active" : "Lead", tags: c.tags.join(", "), email: c.email, phone: c.phone, address: addressLine(c.properties[0]), revenue: paidBy.get(c.id) ?? 0, bin: c.bin || "" }))
        .sort((a, b) => b.created.localeCompare(a.created));
      return { id, title: "Clients", dateLabel: "Created within", filters: [{ key: "source", label: "Lead source" }, { key: "status", label: "Status" }], columns: [C("name", "Name", undefined, { link: "_href" }), H("company", "Company"), C("source", "Lead source"), C("created", "Created", "date"), C("status", "Status"), H("tags", "Tags"), C("email", "Email"), C("phone", "Phone"), H("address", "Address"), H("bin", "Bin"), C("revenue", "Revenue ($)", "money", { total: true })], rows };
    }
    case "lead_source": {
      const paidBy = new Map<string, number>();
      for (const p of live.filter((p) => inRange(p.date, from, to))) paidBy.set(p.clientId, r2((paidBy.get(p.clientId) ?? 0) + p.amount));
      const hasWork = new Set([...d.jobs.map((j) => j.clientId), ...d.invoices.map((i) => i.clientId)]);
      const map = new Map<string, any>();
      for (const c of d.clients) {
        const k = c.source || "No lead source";
        const r = map.get(k) ?? { source: k, leads: 0, converted: 0, revenue: 0 };
        if (inRange(c.createdAt, from, to)) { r.leads++; if (hasWork.has(c.id)) r.converted++; }
        r.revenue = r2(r.revenue + (paidBy.get(c.id) ?? 0));
        map.set(k, r);
      }
      const rows = [...map.values()].filter((r) => r.leads || r.revenue).map((r) => ({ ...r, rate: pct(r.converted, r.leads) })).sort((a, b) => b.revenue - a.revenue);
      return { id, title: "Lead source", dateLabel: "Within", charts: [{ kind: "bars", title: "Revenue by lead source", fmt: "money", x: rows.slice(0, 10).map((r) => r.source), series: [{ label: "Revenue", color: "#112E5B", values: rows.slice(0, 10).map((r) => r.revenue) }] }],
        columns: [C("source", "Lead source"), C("leads", "New clients", "num", { total: true }), C("converted", "Became active", "num", { total: true }), C("rate", "Conversion rate", "pct"), C("revenue", "Revenue ($)", "money", { total: true })], rows };
    }
    case "client_communications": {
      const commHref = (a: any) => {
        if (!a.ref) return `/crm/clients/${a.clientId}`;
        if (a.ref.col === "payments") { const inv = d.payments.find((p: any) => p.id === a.ref.id)?.invoiceId; return inv ? `/crm/invoices/${inv}` : `/crm/clients/${a.clientId}`; }
        return ["quotes", "jobs", "invoices", "requests", "clients"].includes(a.ref.col) ? `/crm/${a.ref.col}/${a.ref.id}` : `/crm/clients/${a.clientId}`;
      };
      const KIND: Record<string, string> = { sent: "Sent", reminder: "Reminder", approved: "Client approved", changes: "Client asked for changes", payment: "Payment receipt", refund: "Refund", viewed: "Client viewed" };
      const rows = d.activity.filter((a) => KIND[a.kind] && inRange(a.at, from, to) && a.clientId).map((a) => ({ _href: commHref(a), at: a.at.slice(0, 10), client: cn(a.clientId), type: KIND[a.kind], text: a.text, who: a.who || "" }))
        .sort((a, b) => b.at.localeCompare(a.at));
      return { id, title: "Client communications", dateLabel: "Sent within", filters: [{ key: "type", label: "Type" }], columns: [C("at", "Date", "date"), C("client", "Client"), C("type", "Type"), C("text", "Message", undefined, { link: "_href" }), C("who", "By")], rows };
    }
    case "client_contact_info": {
      const rows = d.clients.filter((c) => !c.archived).map((c) => ({ _href: `/crm/clients/${c.id}`, name: clientName(c), company: c.companyName || "", email: c.email || "", phone: c.phone || "", email2: c.email2 || "", phone2: c.phone2 || "", billing: addressLine(c.billing?.street1 ? c.billing : c.properties[0]), contacts: (c.contacts ?? []).map((x) => `${x.name}${x.phone ? ` ${x.phone}` : ""}`).join("; ") }))
        .sort((a, b) => a.name.localeCompare(b.name));
      return { id, title: "Client contact info", noDates: true, columns: [C("name", "Name", undefined, { link: "_href" }), C("company", "Company"), C("email", "Email"), C("phone", "Phone"), H("email2", "Other email"), H("phone2", "Other phone"), C("billing", "Billing address"), H("contacts", "Other contacts")], rows };
    }
    case "property_list": {
      const rows = d.clients.filter((c) => !c.archived).flatMap((c) => c.properties.map((p) => ({ _href: `/crm/clients/${c.id}`, client: clientName(c), street: [p.street1, p.street2].filter(Boolean).join(", "), city: p.city || "", state: p.state || "", zip: p.zip || "", country: p.country || "", notes: p.notes || "", bin: c.bin || "" })))
        .sort((a, b) => a.client.localeCompare(b.client));
      return { id, title: "Property list", noDates: true, filters: [{ key: "city", label: "City" }, { key: "state", label: "State" }], columns: [C("client", "Client", undefined, { link: "_href" }), C("street", "Street"), C("city", "City"), C("state", "State"), C("zip", "ZIP"), H("country", "Country"), C("notes", "Property details"), H("bin", "Bin")], rows };
    }
    case "client_reengagement": {
      const cut = addDays(t, -365);
      const rows = d.clients.filter((c) => !c.archived).map((c) => {
        const jobs = d.jobs.filter((j) => j.clientId === c.id);
        if (!jobs.length) return null;
        const closed = jobs.filter((j) => j.closedAt).sort((a, b) => (b.closedAt || "").localeCompare(a.closedAt || ""));
        const last = closed[0];
        if (jobs.some((j) => j.status === "active") || (last && last.closedAt!.slice(0, 10) > cut)) return null;
        return { _href: `/crm/clients/${c.id}`, name: clientName(c), lastClosed: last?.closedAt?.slice(0, 10) || "", lastJob: last ? `#${last.num} ${last.title}` : "", lifetime: sum(live.filter((p) => p.clientId === c.id).map((p) => p.amount)), phone: c.phone, email: c.email, source: c.source || "" };
      }).filter(Boolean) as any[];
      return { id, title: "Client re-engagement", noDates: true, columns: [C("name", "Client", undefined, { link: "_href" }), C("lastClosed", "Last job closed", "date"), C("lastJob", "Last job"), C("lifetime", "Lifetime revenue ($)", "money", { total: true }), C("phone", "Phone"), C("email", "Email"), H("source", "Lead source")], rows };
    }

    /* ---------- Account ---------- */
    case "delete_log": {
      const { deleteLog } = await import("./accountLog");
      const rows = (await deleteLog()).filter((e) => inRange(e.at, from, to)).map((e) => ({ at: e.at.slice(0, 10), time: new Date(e.at).toLocaleTimeString("en-US", { timeZone: "America/New_York", hour: "numeric", minute: "2-digit" }), label: e.label, client: e.clientName || "", who: e.who, type: e.col }));
      return { id, title: "Delete log", dateLabel: "Deleted within", filters: [{ key: "type", label: "Type" }, { key: "who", label: "Deleted by" }], columns: [C("at", "Date", "date"), C("time", "Time"), C("label", "Item"), C("client", "Client"), C("who", "Deleted by"), H("type", "Kind")], rows };
    }
  }
  throw new Error("Unknown report");
}

