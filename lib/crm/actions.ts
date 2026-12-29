import { get, list, loadMany, newId, nowIso, put } from "./db";
import { addDays, today } from "./dates";
import { money, r2, sum, totals, termsDays } from "./money";
import { getSettings } from "./setup";
import { renderMessage } from "./messages";
import { ensureDocCode, shortUrl } from "./links";
import { logActivity, saveRecord } from "./save";
import { clientName, invoiceMoney, jobBilling } from "./status";
import type { Invoice, Job, LineItem, Payment, Quote, WorkRequest, Client, TimeEntry, Settings } from "./types";

/* The buttons: send, approve, convert, close, invoice, take a payment, clock in. Each one does every step a
   person would otherwise do by hand, and leaves a line in the activity feed. */

export type Draft = { to?: string; phone?: string; subject: string; body: string; sms?: string; link: string };

const copyItems = (items: LineItem[], keepUnselected = false): LineItem[] =>
  items.filter((l) => keepUnselected || !l.optional || l.selected).map((l) => ({ ...l, id: newId("li_"), optional: undefined, selected: undefined }));

/** Custom field values that carry over when a request becomes a quote, a quote a job, or a job an invoice:
    fields marked Transferable go to the field with the same name on the next record. */
export function carryCustom(s: Settings, from: string, to: string, vals?: Record<string, string>) {
  if (!vals) return undefined;
  const out: Record<string, string> = {};
  for (const f of s.customFields ?? []) {
    if (f.entity !== from || !f.transferable || !vals[f.id]) continue;
    const g = (s.customFields ?? []).find((x) => x.entity === to && !x.archived && x.label.trim().toLowerCase() === f.label.trim().toLowerCase());
    if (g) out[g.id] = vals[f.id];
  }
  return Object.keys(out).length ? out : undefined;
}

export const hubLink = (origin: string, c: Pick<Client, "hubToken">, path = "") => `${origin}/hub/${c.hubToken}${path}`;

function fill(tpl: string, vars: Record<string, string>) {
  return tpl.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
}

async function draftFor(kind: "quote" | "invoice", doc0: Quote | Invoice, c: Client, s: Settings, origin: string, amount: number, extra: Record<string, string> = {}, key?: string): Promise<Draft> {
  const doc = await ensureDocCode(kind, doc0);
  const link = shortUrl(origin, kind, doc.linkCode!);
  const msg = (kind === "quote" ? (doc as Quote).message || s.quoteMessage : (doc as Invoice).message || s.invoiceMessage) || "";
  const r = renderMessage(s, key || (kind === "quote" ? "quote_new" : "invoice_new"), {
    client_first_name: c.firstName || clientName(c), client_name: clientName(c), message: msg, link,
    ...(kind === "quote" ? { quote_number: String(doc.num), quote_total: money(amount) } : { invoice_number: String(doc.num), invoice_total: money(amount), due_date: (doc as Invoice).dueDate ?? "" }),
    ...extra,
  });
  return { to: c.email, phone: c.phone, subject: r.subject, body: r.body, sms: r.sms, link };
}

export async function act(action: string, p: any, ctx: { who: string; origin: string; owner: boolean; memberId?: string }): Promise<any> {
  const s = await getSettings();
  const t = today();
  switch (action) {
    /* ---------- Requests ---------- */
    case "request.toQuote": {
      const r = await need<WorkRequest>("requests", p.id);
      const q = await saveRecord("quotes", { clientId: r.clientId, propertyId: r.propertyId, requestId: r.id, title: r.title, items: copyItems(r.items ?? []), notes: [r.details, r.notes].filter(Boolean).join("\n\n") || undefined, salespersonId: r.salespersonId, status: "draft", deposit: s.defaultDepositPct ? { kind: "pct", value: s.defaultDepositPct } : undefined, message: s.quoteMessage, contract: s.defaultContract, custom: carryCustom(s, "request", "quote", r.custom) } as Partial<Quote>, ctx.who);
      await put("requests", { ...r, quoteId: q.id, status: "converted", updatedAt: nowIso() });
      await logActivity("converted", `Request #${r.num} turned into quote #${q.num}`, { col: "quotes", id: q.id }, r.clientId, ctx.who);
      return { id: q.id, col: "quotes" };
    }
    case "request.toJob": {
      const r = await need<WorkRequest>("requests", p.id);
      const j = await saveRecord("jobs", { clientId: r.clientId, propertyId: r.propertyId, requestId: r.id, title: r.title, instructions: r.details, items: copyItems(r.items ?? []), kind: "one_off", billing: "on_close", assignees: [], salespersonId: r.salespersonId, custom: carryCustom(s, "request", "job", r.custom) } as Partial<Job>, ctx.who);
      await put("requests", { ...r, jobId: j.id, status: "converted", updatedAt: nowIso() });
      await logActivity("converted", `Request #${r.num} turned into job #${j.num}`, { col: "jobs", id: j.id }, r.clientId, ctx.who);
      return { id: j.id, col: "jobs" };
    }
    case "request.completeAssessment": {
      const r = await need<WorkRequest>("requests", p.id);
      await put("requests", { ...r, status: "done", assessment: { ...(r.assessment ?? { start: `${t}T09:00`, assignees: [] }), completedAt: p.undo ? undefined : nowIso() }, updatedAt: nowIso() });
      return { ok: true };
    }

    /* ---------- Quotes ---------- */
    case "quote.send": {
      const q = await need<Quote>("quotes", p.id);
      const c = await need<Client>("clients", q.clientId);
      const tt = totals(q, s);
      if (p.markSent !== false) {
        await put("quotes", { ...q, status: q.status === "draft" || q.status === "changes" ? "sent" : q.status, sentAt: nowIso(), expiresAt: q.expiresAt || addDays(t, s.quoteExpiryDays || 30), updatedAt: nowIso() });
        await logActivity("sent", `Quote #${q.num} sent (${money(tt.total)})`, { col: "quotes", id: q.id }, q.clientId, ctx.who);
      }
      const qd = await draftFor("quote", q, c, s, ctx.origin, tt.total, {}, p.followup ? "quote_followup" : undefined);
      if (tt.deposit && !p.followup) qd.body = qd.body.replace(/(Quote #\d+: [^\n]+)/, `$1\nDeposit to book: ${money(tt.deposit)}`);
      return { draft: qd };
    }
    case "quote.approve": {
      const q = await need<Quote>("quotes", p.id);
      await put("quotes", { ...q, status: "approved", approvedAt: nowIso(), approvedBy: p.by || `${ctx.who} (for the client)`, updatedAt: nowIso() });
      await logActivity("approved", `Quote #${q.num} marked approved`, { col: "quotes", id: q.id }, q.clientId, ctx.who);
      return { ok: true };
    }
    case "quote.status": {
      const q = await need<Quote>("quotes", p.id);
      const allowed = ["draft", "sent", "changes", "approved", "archived"];
      if (!allowed.includes(p.status)) throw new Error("Unknown status");
      await put("quotes", { ...q, status: p.status, updatedAt: nowIso() });
      await logActivity("status", `Quote #${q.num} set to ${p.status}`, { col: "quotes", id: q.id }, q.clientId, ctx.who);
      return { ok: true };
    }
    case "quote.convert": {
      const q = await need<Quote>("quotes", p.id);
      if (q.jobId && (await get("jobs", q.jobId))) return { id: q.jobId, col: "jobs" };
      const j = await saveRecord("jobs", {
        clientId: q.clientId, propertyId: q.propertyId, quoteId: q.id, requestId: q.requestId, title: q.title, items: copyItems(q.items),
        discount: q.discount, taxRateId: q.taxRateId, kind: "one_off", billing: "on_close", assignees: [], notes: q.notes, salespersonId: q.salespersonId, custom: carryCustom(s, "quote", "job", q.custom),
      } as Partial<Job>, ctx.who);
      await put("quotes", { ...q, status: "converted", jobId: j.id, approvedAt: q.approvedAt || nowIso(), updatedAt: nowIso() });
      for (const pay of (await list("payments")).filter((x) => x.quoteId === q.id && !x.jobId)) await put("payments", { ...pay, jobId: j.id });
      await logActivity("converted", `Quote #${q.num} converted to job #${j.num}`, { col: "jobs", id: j.id }, q.clientId, ctx.who);
      return { id: j.id, col: "jobs" };
    }
    case "quote.duplicate": {
      const q = await need<Quote>("quotes", p.id);
      const n = await saveRecord("quotes", { clientId: p.clientId || q.clientId, propertyId: p.clientId ? undefined : q.propertyId, title: q.title, items: copyItems(q.items, true).map((l, i) => ({ ...l, optional: q.items[i]?.optional, selected: undefined })), discount: q.discount, taxRateId: q.taxRateId, deposit: q.deposit, message: q.message, notes: q.notes, intro: q.intro, introImage: q.introImage, contract: q.contract, salespersonId: q.salespersonId, status: "draft" } as Partial<Quote>, ctx.who);
      return { id: n.id, col: "quotes" };
    }
    case "quote.toTemplate": {
      const q = await need<Quote>("quotes", p.id);
      const tp = await saveRecord("templates", { name: String(p.name || q.title || "Template").slice(0, 200), title: q.title, intro: q.intro, introImage: q.introImage, items: copyItems(q.items, true).map((l, i) => ({ ...l, optional: q.items[i]?.optional, selected: undefined })), discount: q.discount, deposit: q.deposit, message: q.message, contract: q.contract } as any, ctx.who);
      return { id: tp.id, col: "templates" };
    }
    case "job.duplicate": {
      const j = await need<Job>("jobs", p.id);
      const n = await saveRecord("jobs", { clientId: j.clientId, propertyId: j.propertyId, title: j.title, instructions: j.instructions, items: copyItems(j.items), discount: j.discount, taxRateId: j.taxRateId, kind: j.kind, recurrence: j.recurrence, billing: j.billing, assignees: j.assignees, checklist: (j.checklist ?? []).map((c) => ({ ...c, id: newId("ck_"), done: false })), salespersonId: j.salespersonId, notes: j.notes } as Partial<Job>, ctx.who);
      return { id: n.id, col: "jobs" };
    }
    case "invoice.duplicate": {
      const inv = await need<Invoice>("invoices", p.id);
      const n = await saveRecord("invoices", { clientId: inv.clientId, propertyId: inv.propertyId, jobIds: [], subject: inv.subject, items: copyItems(inv.items), discount: inv.discount, taxRateId: inv.taxRateId, terms: inv.terms, message: inv.message, contract: inv.contract, status: "draft" } as Partial<Invoice>, ctx.who);
      return { id: n.id, col: "invoices" };
    }

    /* ---------- Jobs and visits ---------- */
    case "job.close": {
      const j = await need<Job>("jobs", p.id);
      const vs = (await list("visits")).filter((v) => v.jobId === j.id && !v.completedAt);
      for (const v of vs) if (p.completeVisits !== false && v.date <= t) await put("visits", { ...v, completedAt: nowIso(), completedBy: ctx.who });
      await put("jobs", { ...j, status: "closed", closedAt: nowIso(), updatedAt: nowIso() });
      await logActivity("closed", `Job #${j.num} closed`, { col: "jobs", id: j.id }, j.clientId, ctx.who);
      if (p.invoice) return act("invoice.fromJob", { jobId: j.id }, ctx);
      return { ok: true };
    }
    case "job.reopen": {
      const j = await need<Job>("jobs", p.id);
      await put("jobs", { ...j, status: "active", closedAt: undefined, updatedAt: nowIso() });
      return { ok: true };
    }
    case "job.archive": {
      const j = await need<Job>("jobs", p.id);
      await put("jobs", { ...j, status: p.undo ? "closed" : "archived", updatedAt: nowIso() });
      return { ok: true };
    }
    case "job.checklist": {
      const j = await need<Job>("jobs", p.id);
      await put("jobs", { ...j, checklist: (j.checklist ?? []).map((c) => (c.id === p.itemId ? { ...c, done: !!p.done } : c)), updatedAt: nowIso() });
      return { ok: true };
    }
    case "visit.complete": {
      const v = await need<any>("visits", p.id);
      if (!p.undo && v.jobId) {
        const job = await get<any>("jobs", v.jobId);
        const left = (job?.checklist ?? []).filter((c: any) => c.required && !c.done);
        if (left.length) throw new Error(`Finish the required checklist first: ${left.map((c: any) => c.text).slice(0, 3).join(", ")}${left.length > 3 ? ` and ${left.length - 3} more` : ""}.`);
      }
      await put("visits", { ...v, completedAt: p.undo ? undefined : nowIso(), completedBy: p.undo ? undefined : ctx.who, notes: p.notes ?? v.notes });
      if (v.jobId && !p.undo) {
        const j = await get("jobs", v.jobId);
        if (j) await logActivity("visit", `Visit on ${v.date} completed (job #${j.num})`, { col: "jobs", id: j.id }, j.clientId, ctx.who);
      }
      return { ok: true };
    }
    case "visit.move": {
      const v = await need<any>("visits", p.id);
      const next = { ...v, date: p.date ?? v.date, startTime: p.startTime ?? v.startTime, endTime: p.endTime ?? v.endTime, assignees: p.assignees ?? v.assignees };
      await put("visits", next);
      if (v.jobId) {
        const j = await get("jobs", v.jobId);
        // A one-off job's dates follow its only visit.
        if (j && j.kind === "one_off") await put("jobs", { ...j, startDate: next.date, startTime: next.startTime, endTime: next.endTime, assignees: next.assignees, updatedAt: nowIso() });
      }
      return { ok: true };
    }
    case "assessment.move": {
      const r = await need<WorkRequest>("requests", p.id);
      const a = r.assessment ?? { start: "", assignees: [] };
      const time = p.startTime ?? a.start.slice(11, 16) ?? "";
      await put("requests", { ...r, assessment: { ...a, start: `${p.date}${time ? `T${time}` : ""}`, end: p.endTime ? `${p.date}T${p.endTime}` : a.end, assignees: p.assignees ?? a.assignees }, updatedAt: nowIso() });
      return { ok: true };
    }

    /* ---------- Invoices ---------- */
    case "invoice.fromJob": {
      const j = await need<Job>("jobs", p.jobId);
      const d = await loadMany(["invoices", "visits", "payments"]);
      const b = jobBilling(j, d.invoices, d.visits, s);
      let items = copyItems(j.items);
      let visitIds: string[] | undefined;
      if (j.billing === "per_visit") {
        const vs = d.visits.filter((v) => v.jobId === j.id && v.completedAt && !v.invoiceId);
        if (vs.length) {
          visitIds = vs.map((v) => v.id);
          items = vs.flatMap((v) => copyItems(j.items).map((l) => ({ ...l, id: newId("li_"), description: [l.description, `Visit ${v.date}`].filter(Boolean).join("\n") })));
        }
      }
      if (!items.length) items = [{ id: newId("li_"), name: j.title, qty: 1, unitPrice: b.toInvoice || b.total, taxable: true }];
      const inv = await saveRecord("invoices", {
        clientId: j.clientId, propertyId: j.propertyId, jobIds: [j.id], visitIds, subject: s.work?.invoiceSubjectFromTitle === false ? s.work?.invoiceSubject || "For Services Rendered" : j.title, items, discount: j.discount, taxRateId: j.taxRateId, status: "draft", terms: s.defaultTerms,
        custom: carryCustom(s, "job", "invoice", j.custom), salespersonId: j.salespersonId,
      } as Partial<Invoice>, ctx.who);
      for (const id of visitIds ?? []) { const v = d.visits.find((x) => x.id === id)!; await put("visits", { ...v, invoiceId: inv.id }); }
      // Deposits taken on the quote or job come off this invoice.
      for (const pay of d.payments.filter((x) => !x.invoiceId && (x.jobId === j.id || (j.quoteId && x.quoteId === j.quoteId)))) {
        await put("payments", { ...pay, invoiceId: inv.id, appliedDate: t > pay.date ? t : pay.date });
      }
      return { id: inv.id, col: "invoices" };
    }
    case "invoice.batch": {
      const ids: string[] = Array.isArray(p.jobIds) ? p.jobIds : [];
      const made: string[] = [];
      for (const id of ids) made.push((await act("invoice.fromJob", { jobId: id }, ctx)).id);
      return { ids: made };
    }
    case "invoice.send": {
      const inv = await need<Invoice>("invoices", p.id);
      const c = await need<Client>("clients", inv.clientId);
      const issued = inv.issueDate || t;
      const next: Invoice = { ...inv, status: inv.status === "draft" ? "sent" : inv.status, issueDate: issued, dueDate: inv.terms === "custom" && inv.dueDate ? inv.dueDate : addDays(issued, termsDays(inv.terms)), sentAt: p.markSent === false ? inv.sentAt : nowIso(), updatedAt: nowIso() };
      await put("invoices", next);
      const m = invoiceMoney(next, await list("payments"), s);
      if (p.markSent !== false) await logActivity("sent", `Invoice #${inv.num} sent (${money(m.total)})`, { col: "invoices", id: inv.id }, inv.clientId, ctx.who);
      const draft = await draftFor("invoice", next, c, s, ctx.origin, m.total, { invoice_balance: money(m.balance) });
      if (m.paid) draft.body = draft.body.replace(/(Invoice #\d+: [^\n]+)/, `$1\nPaid so far: ${money(m.paid)}. Balance: ${money(m.balance)}`);
      return { draft };
    }
    case "invoice.remind": {
      const inv = await need<Invoice>("invoices", p.id);
      const c = await need<Client>("clients", inv.clientId);
      const m = invoiceMoney(inv, await list("payments"), s);
      const d = await draftFor("invoice", inv, c, s, ctx.origin, m.total, { invoice_balance: money(m.balance) }, "invoice_followup");
      await logActivity("reminder", `Reminder for invoice #${inv.num}`, { col: "invoices", id: inv.id }, inv.clientId, ctx.who);
      return { draft: d };
    }
    case "invoice.reviewAsked": {
      const inv = await need<Invoice>("invoices", p.id);
      await put("invoices", { ...inv, reviewAskedAt: p.undo ? undefined : nowIso(), updatedAt: nowIso() });
      if (!p.undo) await logActivity("review", `Review request sent for invoice #${inv.num}`, { col: "invoices", id: inv.id }, inv.clientId, ctx.who);
      return { ok: true };
    }
    case "invoice.status": {
      const inv = await need<Invoice>("invoices", p.id);
      if (!["draft", "sent", "bad_debt", "void"].includes(p.status)) throw new Error("Unknown status");
      const next: Invoice = { ...inv, status: p.status, updatedAt: nowIso() };
      if (p.status === "sent" && !next.issueDate) { next.issueDate = t; next.dueDate = addDays(t, termsDays(inv.terms)); }
      if (p.status === "bad_debt") next.badDebtDate = t;
      if (p.status === "void") {
        const pays = (await list("payments")).filter((x) => x.invoiceId === inv.id);
        if (pays.length) throw new Error("Remove or refund this invoice's payments before voiding it.");
        for (const v of (await list("visits")).filter((v) => v.invoiceId === inv.id)) await put("visits", { ...v, invoiceId: undefined });
      }
      await put("invoices", next);
      await logActivity("status", `Invoice #${inv.num} marked ${p.status.replace("_", " ")}`, { col: "invoices", id: inv.id }, inv.clientId, ctx.who);
      return { ok: true };
    }

    /* ---------- Payments ---------- */
    case "payment.record": {
      const amount = r2(Number(p.amount));
      if (!amount) throw new Error("Enter an amount.");
      let clientId = p.clientId;
      let inv: Invoice | null = null;
      if (p.invoiceId) { inv = await need<Invoice>("invoices", p.invoiceId); clientId = inv.clientId; }
      if (p.quoteId && !clientId) clientId = (await need<Quote>("quotes", p.quoteId)).clientId;
      if (!clientId) throw new Error("Pick a client.");
      const pay = await saveRecord("payments", {
        clientId, invoiceId: inv?.id, quoteId: p.quoteId, jobId: p.jobId, amount, tip: p.tip, method: p.method, date: p.date || t, reference: p.reference, notes: p.notes, depositTo: p.depositTo,
      } as Partial<Payment>, ctx.who);
      if (inv && inv.status === "draft") await put("invoices", { ...inv, status: "sent", issueDate: inv.issueDate || pay.date, dueDate: inv.dueDate || addDays(pay.date, termsDays(inv.terms)), updatedAt: nowIso() });
      await logActivity("payment", `${money(amount)} payment${inv ? ` on invoice #${inv.num}` : p.quoteId ? " (deposit)" : ""} by ${p.method || "other"}`, { col: inv ? "invoices" : "payments", id: inv?.id || pay.id }, clientId, ctx.who);
      return { id: pay.id, col: "payments" };
    }
    case "payment.refund": {
      const orig = await need<Payment>("payments", p.id);
      const amount = r2(Math.abs(Number(p.amount ?? orig.amount)));
      if (amount > orig.amount) throw new Error("A refund can't be more than the payment.");
      const ref = await saveRecord("payments", { clientId: orig.clientId, invoiceId: orig.invoiceId, quoteId: orig.quoteId, jobId: orig.jobId, amount: -amount, method: orig.method, date: p.date || t, reference: `Refund of payment #${orig.num}`, depositTo: orig.depositTo === "acc_undeposited" ? "acc_checking" : orig.depositTo } as Partial<Payment>, ctx.who);
      await logActivity("refund", `${money(amount)} refunded`, { col: "payments", id: ref.id }, orig.clientId, ctx.who);
      return { id: ref.id };
    }
    case "payment.apply": {
      const pay = await need<Payment>("payments", p.id);
      const inv = await need<Invoice>("invoices", p.invoiceId);
      if (inv.clientId !== pay.clientId) throw new Error("That invoice is for another client.");
      await put("payments", { ...pay, invoiceId: inv.id, appliedDate: t > pay.date ? t : pay.date });
      return { ok: true };
    }

    /* One payment, typed by hand, spread across a client's open invoices (the Collect Payment page). */
    case "payment.collect": {
      const lines: { invoiceId: string; amount: number }[] = (Array.isArray(p.lines) ? p.lines : []).map((l: any) => ({ invoiceId: String(l.invoiceId), amount: r2(Number(l.amount)) })).filter((l: any) => l.amount > 0);
      const extra = r2(Number(p.unapplied || 0));
      if (!lines.length && extra <= 0) throw new Error("Enter an amount.");
      const made: string[] = [];
      for (const l of lines) made.push((await act("payment.record", { invoiceId: l.invoiceId, amount: l.amount, method: p.method, date: p.date, reference: p.reference, notes: p.notes, depositTo: p.depositTo, tip: made.length ? undefined : p.tip }, ctx)).id);
      if (extra > 0) made.push((await act("payment.record", { clientId: p.clientId, amount: extra, method: p.method, date: p.date, reference: p.reference, notes: p.notes || "Payment on account", depositTo: p.depositTo, tip: made.length ? undefined : p.tip }, ctx)).id);
      return { ids: made };
    }

    /* ---------- Online payments (Stripe) ---------- */
    case "stripe.status": { const S = await import("./stripe"); return S.stripeStatus(); }
    case "stripe.sync": { const S = await import("./stripe"); return S.syncStripe(!!p.force); }
    case "stripe.confirm": { const S = await import("./stripe"); return S.confirmSession(String(p.session || ""), ctx.who); }
    case "stripe.refund": { const S = await import("./stripe"); return S.refundOnline(String(p.id), p.amount == null ? undefined : Number(p.amount), ctx.who); }
    case "stripe.checkout": {
      // The office charges a card or bank account on Stripe's own page (the client reads the card out, or it's sent as a link).
      const S = await import("./stripe");
      const c = await need<Client>("clients", p.clientId);
      const ids: string[] = Array.isArray(p.invoiceIds) ? p.invoiceIds : [];
      const label = ids.length ? `Invoice${ids.length > 1 ? "s" : ""} ${(await loadMany(["invoices"])).invoices.filter((i) => ids.includes(i.id)).map((i) => `#${i.num}`).join(", ")}` : p.quoteId ? `Deposit for quote #${(await need<Quote>("quotes", p.quoteId)).num}` : "Payment on account";
      const back = String(p.back || "/crm/payments").startsWith("/crm/") ? String(p.back) : "/crm/payments";
      const ses = await S.createCheckout({
        clientId: c.id, invoiceIds: ids, quoteId: p.quoteId, amount: Number(p.amount), tip: Number(p.tip) || 0, label, email: c.email, methods: p.method === "ach" ? ["ach"] : ["card"],
        successUrl: `${ctx.origin}/crm/payments/done?session={CHECKOUT_SESSION_ID}&back=${encodeURIComponent(back)}`, cancelUrl: `${ctx.origin}${back}`, by: ctx.who,
      });
      return { url: ses.url, session: ses.id };
    }

    /* ---------- Time ---------- */
    case "time.clockIn": {
      const memberId = p.memberId || ctx.memberId;
      if (!memberId) throw new Error("Pick who is clocking in.");
      const running = (await list("time")).find((x) => x.memberId === memberId && x.start && !x.end);
      if (running) throw new Error("Already clocked in. Clock out first.");
      const e: TimeEntry = { id: newId("ti_"), memberId, jobId: p.jobId, visitId: p.visitId, date: t, start: nowIso(), minutes: 0, notes: p.notes, createdAt: nowIso() };
      await put("time", e);
      return { id: e.id };
    }
    case "time.clockOut": {
      const all = await list("time");
      const e = p.id ? all.find((x) => x.id === p.id) : all.find((x) => x.memberId === (p.memberId || ctx.memberId) && x.start && !x.end);
      if (!e) throw new Error("Not clocked in.");
      const end = nowIso();
      await put("time", { ...e, end, minutes: Math.max(1, Math.round((Date.parse(end) - Date.parse(e.start!)) / 60000)) });
      return { ok: true };
    }

    /* ---------- Clients ---------- */
    case "client.archive": {
      const c = await need<Client>("clients", p.id);
      await put("clients", { ...c, archived: !p.undo, updatedAt: nowIso() });
      return { ok: true };
    }
    case "client.newHubLink": {
      const c = await need<Client>("clients", p.id);
      const { newToken } = await import("./db");
      await put("clients", { ...c, hubToken: newToken(), updatedAt: nowIso() });
      return { ok: true };
    }
    case "job.lineOwner": {
      // Takedowns: mark an installed line as ours (bring it back) or the client's (leave it at the house).
      const col = p.col === "quotes" ? "quotes" : "jobs";
      const doc = await need<any>(col, p.id);
      const owner = p.owner === "customer" ? "customer" : p.owner === "ours" ? "ours" : undefined;
      await put(col, { ...doc, items: doc.items.map((l: LineItem) => (l.id === p.lineId ? { ...l, owner } : l)), updatedAt: nowIso() });
      return { ok: true };
    }
    case "job.takedownList": {
      const j = await need<Job>("jobs", p.id);
      const { installedFor, isTakedown, jobLines } = await import("./takedown");
      return isTakedown(j.title) ? installedFor(j.clientId, j.id) : jobLines(j);
    }
    case "onsite.learn": return (await import("./onsite")).learnOnSite();
    case "renewal.list": return (await import("./renewals")).renewalCandidates();
    case "renewal.create": return (await import("./renewals")).createRenewals(Array.isArray(p.ids) ? p.ids.map(String) : undefined, Number(p.discountPct) || 0, ctx.who);
    case "client.serviceCall": {
      const c = await need<Client>("clients", p.id);
      const what = String(p.details || "").trim().slice(0, 3000);
      if (what.length < 3) throw new Error("Say what needs fixing.");
      return (await import("./hub")).bookServiceCall(c, { what, title: p.title, propertyId: p.propertyId }, ctx.who);
    }
    case "route.plan": return (await import("./routes")).planNow({ kind: p.kind, start: p.start, days: Number(p.days) || 30 });
    case "route.apply": {
      if (!p.plan?.days) throw new Error("Make a plan first.");
      return (await import("./routes")).applyPlan(p.plan, ctx.who);
    }
    case "route.importLedger": {
      if (!ctx.owner) throw new Error("Only an owner can import the ledger.");
      return (await import("./ledgerImport")).importLedger(Number(p.year) || new Date().getFullYear(), ctx.who);
    }
    case "payroll.week":
    case "payroll.post":
    case "payroll.unpost":
      if (!/^\d{4}-\d\d-\d\d$/.test(String(p.week))) throw new Error("Pick a week.");
      if (action === "payroll.week") return (await import("./payroll")).payWeek(String(p.week));
      if (action === "payroll.post") return (await import("./payroll")).postWeek(String(p.week), ctx.who, p.accountId);
      return (await import("./payroll")).unpostWeek(String(p.week));
    case "receipt.attach":
    case "receipt.skip": {
      const { isOurPhotoUrl } = await import("../photos");
      const url = action === "receipt.attach" ? String(p.url || "") : "";
      if (action === "receipt.attach" && !isOurPhotoUrl(url)) throw new Error("Upload the receipt first.");
      const set = (r: any) => (action === "receipt.attach" ? { ...r, receiptUrl: url, noReceipt: undefined } : { ...r, noReceipt: true });
      if (p.kind === "txn") {
        const x = await need<any>("banktxns", p.id);
        await put("banktxns", set(x));
        const ln = x.link ?? x.suggestion?.match;
        if (ln?.kind === "expense") { const e = await get<any>("expenses", ln.id); if (e) await put("expenses", set(e)); }
      } else await put("expenses", set(await need<any>("expenses", p.id)));
      return { ok: true };
    }
    case "job.addChecklist": {
      const j = await need<any>("jobs", p.id);
      const s = await getSettings();
      const list = (s.checklists ?? []).find((c) => c.id === p.checklistId);
      if (!list) throw new Error("That checklist no longer exists.");
      const { checklistFrom } = await import("./save");
      await put("jobs", { ...j, checklist: [...(j.checklist ?? []), ...checklistFrom(list)], checklistName: j.checklistName || list.name, updatedAt: nowIso() });
      return { ok: true };
    }
    case "client.star": {
      const c = await need<Client>("clients", p.id);
      await put("clients", { ...c, starred: !p.undo || undefined, updatedAt: nowIso() });
      return { ok: true };
    }
    case "doc.link": {
      const kind = p.kind === "invoice" ? "invoice" : "quote";
      const doc = await need<any>(kind === "quote" ? "quotes" : "invoices", p.id);
      const withCode = await ensureDocCode(kind, doc);
      return { link: shortUrl(ctx.origin, kind, withCode.linkCode!) };
    }
    case "client.hubLink": {
      const c = await need<Client>("clients", p.id);
      return { link: hubLink(ctx.origin, c) };
    }
    case "client.bins": {
      const { binsForClient } = await import("./bins");
      return binsForClient(await need<Client>("clients", p.id));
    }
    case "client.note": {
      await logActivity("note", String(p.text || "").slice(0, 2000), p.ref, p.clientId, ctx.who);
      return { ok: true };
    }
  }
  throw new Error(`Unknown action ${action}`);
}

async function need<T>(col: any, id: string): Promise<T> {
  const r = await get(col, id);
  if (!r) throw new Error("That record no longer exists.");
  return r as T;
}

export { sum };
