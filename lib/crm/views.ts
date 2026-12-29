import { get, list, loadMany, meta, nowIso, put } from "./db";
import { logActivity } from "./save";
import { arrivalText, messageFor, renderMessage } from "./messages";
import { today as todayYmd, addDays, daysBetween, niceDate } from "./dates";
import { r2, sum, totals } from "./money";
import { getSettings } from "./setup";
import {
  addressLine, billMoney, billStatus, clientName, invoiceMoney, invoiceStatus, jobBilling, jobStatus, quoteStatus, requestStatus,
} from "./status";
import type { Client, Quote, Settings, WorkRequest } from "./types";

/* What each list and detail page shows: the records plus the figures a person would otherwise add up by hand. */

export async function clientsView() {
  const s = await getSettings();
  const d = await loadMany(["clients", "invoices", "payments", "jobs", "quotes", "requests"]);
  const bal = new Map<string, number>();
  for (const inv of d.invoices) {
    if (inv.status !== "sent") continue;
    const m = invoiceMoney(inv, d.payments, s);
    bal.set(inv.clientId, r2((bal.get(inv.clientId) ?? 0) + m.balance));
  }
  // Money paid with no invoice yet (deposits) is a credit on the account.
  for (const p of d.payments) if (!p.invoiceId) bal.set(p.clientId, r2((bal.get(p.clientId) ?? 0) - p.amount));
  const hasWork = new Set([...d.jobs.map((j) => j.clientId), ...d.invoices.map((i) => i.clientId)]);
  const last = new Map<string, string>();
  for (const r of [...d.jobs, ...d.quotes, ...d.requests, ...d.invoices]) {
    const at = r.updatedAt || r.createdAt;
    if (at > (last.get(r.clientId) ?? "")) last.set(r.clientId, at);
  }
  const { binsForClients } = await import("./bins");
  const bins = await binsForClients(d.clients);
  return d.clients.map((c) => ({
    ...c, name: clientName(c), address: addressLine(c.properties[0] || c.billing), balance: bal.get(c.id) ?? 0,
    lead: !hasWork.has(c.id), lastActivity: last.get(c.id) || c.updatedAt || c.createdAt, binNo: bins.get(c.id),
    propertyCount: c.properties.length,
  })).sort((a, b) => (b.lastActivity || "").localeCompare(a.lastActivity || ""));
}

export async function requestsView() {
  const d = await loadMany(["requests", "clients"]);
  const cs = new Map(d.clients.map((c) => [c.id, c]));
  const t = todayYmd();
  return d.requests.map((r) => {
    const c = cs.get(r.clientId);
    const prop = c?.properties.find((p) => p.id === r.propertyId) || c?.properties[0];
    return { ...r, clientName: clientName(c), clientPhone: c?.phone, clientEmail: c?.email, address: addressLine(prop), view: requestStatus(r, t) };
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function quotesView() {
  const s = await getSettings();
  const d = await loadMany(["quotes", "clients"]);
  const cs = new Map(d.clients.map((c) => [c.id, c]));
  const t = todayYmd();
  return d.quotes.map((q) => {
    const c = cs.get(q.clientId);
    const prop = c?.properties.find((p) => p.id === q.propertyId) || c?.properties[0];
    return { ...q, clientName: clientName(c), address: addressLine(prop), total: totals(q, s).total, view: quoteStatus(q, t) };
  }).sort((a, b) => b.num - a.num);
}

export async function jobsView() {
  const s = await getSettings();
  const d = await loadMany(["jobs", "clients", "visits", "invoices"]);
  const cs = new Map(d.clients.map((c) => [c.id, c]));
  const t = todayYmd();
  return d.jobs.map((j) => {
    const c = cs.get(j.clientId);
    const prop = c?.properties.find((p) => p.id === j.propertyId) || c?.properties[0];
    const b = jobBilling(j, d.invoices, d.visits, s);
    const jv = d.visits.filter((v) => v.jobId === j.id);
    const next = jv.filter((v) => !v.completedAt).sort((a, b) => a.date.localeCompare(b.date))[0];
    return {
      ...j, clientName: clientName(c), address: addressLine(prop), total: b.total, toInvoice: b.toInvoice,
      view: jobStatus(j, d.visits, b.toInvoice > 0, t), nextVisit: next?.date, visitCount: jv.length, doneCount: jv.filter((v) => v.completedAt).length,
    };
  }).sort((a, b) => b.num - a.num);
}

export async function invoicesView() {
  const s = await getSettings();
  const d = await loadMany(["invoices", "clients", "payments"]);
  const cs = new Map(d.clients.map((c) => [c.id, c]));
  const t = todayYmd();
  return d.invoices.map((i) => {
    const m = invoiceMoney(i, d.payments, s);
    return { ...i, clientName: clientName(cs.get(i.clientId)), total: m.total, paid: m.paid, balance: m.balance, view: invoiceStatus(i, m.balance, t) };
  }).sort((a, b) => b.num - a.num);
}

export async function paymentsView() {
  const s = await getSettings();
  const d = await loadMany(["payments", "clients", "invoices", "accounts", "quotes", "payouts"]);
  const cs = new Map(d.clients.map((c) => [c.id, c]));
  const inv = new Map(d.invoices.map((i) => [i.id, i]));
  const qs = new Map(d.quotes.map((q) => [q.id, q]));
  const acc = new Map(d.accounts.map((a) => [a.id, a.name]));
  const rows = d.payments.map((p) => ({ ...p, clientName: clientName(cs.get(p.clientId)), invoiceNum: p.invoiceId ? inv.get(p.invoiceId)?.num : undefined, quoteNum: p.quoteId ? qs.get(p.quoteId)?.num : undefined, depositName: p.depositTo ? acc.get(p.depositTo) : undefined }))
    .sort((a, b) => b.date.localeCompare(a.date) || b.num - a.num);
  // How fast invoices get paid, and how many on time (last 12 months).
  const t = todayYmd();
  const yearAgo = addDays(t, -365);
  const paidInvs = d.invoices.filter((i) => i.issueDate && i.issueDate >= yearAgo && i.status === "sent").map((i) => {
    const m = invoiceMoney(i, d.payments, s);
    if (m.balance > 0.004 || !m.total) return null;
    const last = d.payments.filter((p) => p.invoiceId === i.id && p.status !== "failed").map((p) => p.date).sort().pop() || i.issueDate!;
    const days = Math.max(0, Math.round((Date.parse(last) - Date.parse(i.issueDate!)) / 86400000));
    return { days, onTime: !i.dueDate || last <= i.dueDate };
  }).filter(Boolean) as { days: number; onTime: boolean }[];
  const online = d.payments.filter((p) => p.stripe && p.status !== "failed" && p.amount > 0);
  const notPaidOut = online.filter((p) => !p.stripe?.payout);
  const payouts = d.payouts.sort((a, b) => b.arrival.localeCompare(a.arrival));
  const weekStart = addDays(t, -((new Date(t + "T12:00:00Z").getUTCDay() + 6) % 7));
  return {
    rows,
    payouts,
    overview: {
      avgDays: paidInvs.length ? Math.round((paidInvs.reduce((a, x) => a + x.days, 0) / paidInvs.length) * 10) / 10 : null,
      onTimePct: paidInvs.length ? Math.round((paidInvs.filter((x) => x.onTime).length / paidInvs.length) * 100) : null,
      paidCount: paidInvs.length,
      upcoming: r2(sum(notPaidOut.map((p) => p.amount + (p.tip || 0) - (p.fee || 0)))),
      upcomingCount: notPaidOut.length,
      depositedWeek: sum(payouts.filter((x) => x.status === "paid" && x.arrival >= weekStart && x.arrival <= t).map((x) => x.amount)),
      depositedMonth: sum(payouts.filter((x) => x.status === "paid" && x.arrival >= t.slice(0, 8) + "01" && x.arrival <= t).map((x) => x.amount)),
      feesMonth: sum(online.filter((p) => p.date >= t.slice(0, 8) + "01").map((p) => p.fee || 0)),
    },
  };
}

export async function templatesView() {
  const s = await getSettings();
  return (await list("templates")).map((tp) => ({ ...tp, total: totals({ items: tp.items, discount: tp.discount }, s).total })).sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
}

/** Everything on the calendar between two dates: visits, tasks, and request assessments. */
export async function scheduleView(from: string, to: string) {
  const d = await loadMany(["visits", "jobs", "clients", "requests", "members"]);
  const cs = new Map(d.clients.map((c) => [c.id, c]));
  const js = new Map(d.jobs.map((j) => [j.id, j]));
  const t = todayYmd();
  const items = d.visits.filter((v) => v.date >= from && v.date <= to).map((v) => {
    const j = v.jobId ? js.get(v.jobId) : undefined;
    const c = cs.get(v.clientId || j?.clientId || "");
    const prop = c?.properties.find((p) => p.id === j?.propertyId) || c?.properties[0];
    return {
      type: "visit" as const, id: v.id, jobId: v.jobId, jobNum: j?.num, clientId: c?.id, clientName: c ? clientName(c) : "", title: v.title, date: v.date,
      startTime: v.startTime, endTime: v.endTime, assignees: v.assignees, done: !!v.completedAt, late: !v.completedAt && v.date < t, address: addressLine(prop), kind: v.kind || "visit",
      instructions: v.instructions, notes: v.notes,
    };
  });
  for (const r of d.requests) {
    const a = r.assessment;
    if (!a?.start || r.status === "archived") continue;
    const date = a.start.slice(0, 10);
    if (date < from || date > to) continue;
    const c = cs.get(r.clientId);
    items.push({
      type: "assessment" as any, id: r.id, jobId: undefined, jobNum: undefined, clientId: c?.id, clientName: clientName(c), title: `Assessment: ${r.title}`, date,
      startTime: a.start.slice(11, 16) || undefined, endTime: a.end?.slice(11, 16) || undefined, assignees: a.assignees, done: !!a.completedAt, late: !a.completedAt && date < t,
      address: addressLine(c?.properties.find((p) => p.id === r.propertyId) || c?.properties[0]), kind: "assessment" as any, instructions: r.details, notes: a.notes,
    });
  }
  const unscheduled = d.jobs.filter((j) => j.status === "active" && !d.visits.some((v) => v.jobId === j.id)).map((j) => ({ id: j.id, num: j.num, title: j.title, clientName: clientName(cs.get(j.clientId)) }));
  return { items: items.sort((a, b) => a.date.localeCompare(b.date) || (a.startTime || "99").localeCompare(b.startTime || "99")), unscheduled, members: d.members };
}

export async function clientDetail(id: string) {
  const s = await getSettings();
  const c = await get("clients", id);
  if (!c) return null;
  const d = await loadMany(["requests", "quotes", "jobs", "visits", "invoices", "payments", "activity"]);
  const mine = <T extends { clientId?: string }>(xs: T[]) => xs.filter((x) => x.clientId === id);
  const t = todayYmd();
  const invoices = mine(d.invoices).map((i) => { const m = invoiceMoney(i, d.payments, s); return { ...i, total: m.total, balance: m.balance, view: invoiceStatus(i, m.balance, t) }; });
  const payments = mine(d.payments);
  const balance = r2(sum(invoices.filter((i) => i.status === "sent").map((i) => i.balance)) - sum(payments.filter((p) => !p.invoiceId).map((p) => p.amount)));
  const { binsForClient } = await import("./bins");
  const allClients = await list("clients");
  const paid = (cid: string) => r2(sum(d.payments.filter((p) => p.clientId === cid && p.status !== "failed").map((p) => p.amount)));
  const refd = allClients.filter((x) => x.referredBy === c.id);
  const by = c.referredBy ? allClients.find((x) => x.id === c.referredBy) : undefined;
  return {
    client: { ...c, name: clientName(c) },
    referrals: { by: by ? { id: by.id, name: clientName(by) } : null, via: c.referredVia, count: refd.length, value: r2(sum(refd.map((x) => paid(x.id)))), lifetime: paid(c.id) },
    bins: await binsForClient(c),
    household: await (await import("./appLinks")).householdForClient(c),
    drivePhotos: await (async () => {
      // Last seasons' takedown photos in the company Drive ("418-Doe.heic"), matched by bin or last name (Light DMV app only).
      try { const { loadDriveIndex, driveFor } = await import("../drive"); const b = await binsForClient(c); return driveFor(await loadDriveIndex(), clientName(c), b.bins).photos; } catch { return []; }
    })(),
    requests: mine(d.requests).map((r) => ({ ...r, view: requestStatus(r, t) })),
    quotes: mine(d.quotes).map((q) => ({ ...q, total: totals(q, s).total, view: quoteStatus(q, t) })),
    jobs: mine(d.jobs).map((j) => { const b = jobBilling(j, d.invoices, d.visits, s); return { ...j, total: b.total, view: jobStatus(j, d.visits, b.toInvoice > 0, t) }; }),
    visits: d.visits.filter((v) => v.clientId === id).sort((a, b) => b.date.localeCompare(a.date)),
    invoices, payments, balance,
    lifetime: r2(sum(invoices.filter((i) => i.status === "sent").map((i) => i.total))),
    paid: r2(sum(payments.filter((p) => p.status !== "failed").map((p) => p.amount))),
    lead: !mine(d.jobs).length && !invoices.length,
    activity: d.activity.filter((a) => a.clientId === id).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 50),
  };
}

/** A job with its visits, invoices, time and costs (job costing). */
export async function jobDetail(id: string, withCosts: boolean) {
  const s = await getSettings();
  const job = await get("jobs", id);
  if (!job) return null;
  const d = await loadMany(["visits", "invoices", "payments", "time", "members", "expenses", "bills", "clients", "quotes", "activity"]);
  const c = d.clients.find((x) => x.id === job.clientId);
  const t = todayYmd();
  const visits = d.visits.filter((v) => v.jobId === id).sort((a, b) => a.date.localeCompare(b.date));
  const b = jobBilling(job, d.invoices, d.visits, s);
  const invoices = d.invoices.filter((i) => i.jobIds?.includes(id)).map((i) => { const m = invoiceMoney(i, d.payments, s); return { ...i, total: m.total, balance: m.balance, view: invoiceStatus(i, m.balance, t) }; });
  const time = d.time.filter((x) => x.jobId === id);
  const rate = new Map(d.members.map((m) => [m.id, m.costRate ?? 0]));
  const labor = r2(sum(time.map((x) => (x.minutes / 60) * (rate.get(x.memberId) ?? 0))));
  const expLines = [
    ...d.expenses.filter((e) => !e.void).flatMap((e) => e.lines.filter((l) => l.jobId === id).map((l) => ({ id: e.id, kind: "expense", date: e.date, description: l.description || e.memo || e.payee || "Expense", amount: l.amount }))),
    ...d.bills.filter((x) => !x.void).flatMap((x) => x.lines.filter((l) => l.jobId === id).map((l) => ({ id: x.id, kind: "bill", date: x.date, description: l.description || x.memo || "Bill", amount: l.amount }))),
  ];
  // The crew's checklists for this job in the app (Jobber visits), and the receipts they turned in there.
  const crew = await (await import("./appLinks")).crewVisitsForJob(job);
  if (crew.some((v) => v.receipts)) {
    const { getAllExpenses } = await import("../expenses");
    const ex = await getAllExpenses();
    for (const v of crew) for (const x of ex[v.id]?.items ?? []) expLines.push({ id: x.id, kind: "crew receipt", date: new Date(x.at).toISOString().slice(0, 10), description: `${x.note || "Crew receipt"} (${x.byName})`, amount: x.amount } as any);
  }
  const expenses = sum(expLines.map((e) => e.amount));
  const lineCost = totals(job, s).cost;
  const revenue = invoices.length ? sum(invoices.filter((i) => i.status !== "void" && i.status !== "draft").map((i) => totals(i, s).subtotal - totals(i, s).discount)) : r2(totals(job, s).subtotal - totals(job, s).discount);
  const cost = r2(lineCost + labor + expenses);
  const deposits = d.payments.filter((p) => !p.invoiceId && (p.jobId === id || (job.quoteId && p.quoteId === job.quoteId)));
  return {
    job, client: c ? { ...c, name: clientName(c) } : null, visits, invoices, time, billing: b,
    bin: c ? (await (await import("./bins")).binsForClient(c)).bin : undefined,
    view: jobStatus(job, d.visits, b.toInvoice > 0, t),
    quote: job.quoteId ? d.quotes.find((q) => q.id === job.quoteId) : undefined,
    costing: withCosts ? { revenue, lineCost, labor, expenses, cost, profit: r2(revenue - cost), margin: revenue ? Math.round(((revenue - cost) / revenue) * 1000) / 10 : 0, expLines, hours: r2(sum(time.map((x) => x.minutes)) / 60) } : null,
    deposits, crew,
    activity: d.activity.filter((a) => a.ref?.id === id || (a.ref?.col === "jobs" && a.ref.id === id)).sort((a, b) => b.at.localeCompare(a.at)),
  };
}

export async function docWithClient(col: "quotes" | "invoices" | "requests", id: string) {
  const s = await getSettings();
  const rec: any = await get(col, id);
  if (!rec) return null;
  const c = await get("clients", rec.clientId);
  const out: any = { rec, client: c ? { ...c, name: clientName(c) } : null, settings: pickPublicSettings(s) };
  const t = todayYmd();
  if (col === "quotes") {
    out.totals = totals(rec, s);
    out.view = quoteStatus(rec, t);
    const pays = (await list("payments")).filter((p) => p.quoteId === id);
    out.deposits = pays;
  }
  if (col === "invoices") {
    const pays = (await list("payments")).filter((p) => p.invoiceId === id);
    const m = invoiceMoney(rec, pays, s);
    out.totals = m;
    out.view = invoiceStatus(rec, m.balance, t);
    out.payments = pays;
    const jobs = (await list("jobs")).filter((j) => rec.jobIds?.includes(j.id));
    out.jobs = jobs.map((j) => ({ id: j.id, num: j.num, title: j.title }));
  }
  if (col === "requests") out.view = requestStatus(rec, t);
  out.activity = (await list("activity")).filter((a) => a.ref?.id === id).sort((a, b) => b.at.localeCompare(a.at));
  return out;
}

export const pickPublicSettings = (s: Settings) => ({ company: s.company, taxRates: s.taxRates, paymentInstructions: s.paymentInstructions, hub: s.hub });

/** The home page: today's work and everything waiting on someone. */
export async function homeView(origin = "") {
  const s = await getSettings();
  const t = todayYmd();
  const d = await loadMany(["requests", "quotes", "jobs", "visits", "invoices", "payments", "clients", "members", "activity"]);
  const cs = new Map<string, Client>(d.clients.map((c) => [c.id, c]));
  const todays = d.visits.filter((v) => v.date === t).map((v) => ({ ...v, clientName: clientName(cs.get(v.clientId || "")) }));
  const inv = d.invoices.map((i) => { const m = invoiceMoney(i, d.payments, s); return { i, m, v: invoiceStatus(i, m.balance, t) }; });
  const jobs = d.jobs.map((j) => { const b = jobBilling(j, d.invoices, d.visits, s); return { j, b, v: jobStatus(j, d.visits, b.toInvoice > 0, t) }; });
  const qs = d.quotes.map((q) => ({ q, v: quoteStatus(q, t), total: totals(q, s).total }));
  const rs = d.requests.map((r) => ({ r, v: requestStatus(r, t) }));
  const monthStart = t.slice(0, 8) + "01";
  // Settings > Automations: follow-up steps by days; the auto-archive rules run here, the first time the home page opens each day.
  const autos = (s.automations ?? []).filter((a) => a.active);
  const qSteps = s.work?.quoteReminder === false ? [] : autos.filter((a) => a.kind === "quote_followup").map((a) => a.days).sort((a, b) => a - b);
  const iSteps = autos.filter((a) => a.kind === "invoice_followup").map((a) => a.days).sort((a, b) => a - b);
  const stepOf = (steps: number[], age: number) => steps.filter((d) => age >= d).length;
  const followQuotes = qSteps.length ? qs.filter((x) => x.v.key === "sent" && x.q.sentAt && stepOf(qSteps, daysBetween(x.q.sentAt.slice(0, 10), t)) > 0)
    .map((x) => ({ id: x.q.id, num: x.q.num, title: x.q.title, clientName: clientName(cs.get(x.q.clientId)), sentAt: x.q.sentAt, total: x.total, step: stepOf(qSteps, daysBetween(x.q.sentAt!.slice(0, 10), t)), steps: qSteps.length })) : [];
  const chaseInvoices = inv.filter((x) => x.v.key === "past_due" && (!iSteps.length || (x.i.dueDate && daysBetween(x.i.dueDate, t) >= iSteps[0])))
    .map((x) => ({ id: x.i.id, num: x.i.num, clientName: clientName(cs.get(x.i.clientId)), dueDate: x.i.dueDate, balance: x.m.balance, step: x.i.dueDate ? stepOf(iSteps, daysBetween(x.i.dueDate, t)) : 0, steps: iSteps.length }));
  // Review requests: an invoice paid in full {days} ago (and not more than 30 days back), not asked yet.
  const rvAuto = autos.find((a) => a.kind === "review_request");
  const reviewAsks = !rvAuto ? [] : inv.filter((x) => x.v.key === "paid" && x.m.total > 0 && !x.i.reviewAskedAt && x.i.askReview !== false && cs.get(x.i.clientId)?.askReview !== false && !cs.get(x.i.clientId)?.remindersOff).flatMap((x) => {
    const paidOn = d.payments.filter((p) => p.invoiceId === x.i.id && p.status !== "failed" && p.amount > 0).map((p) => p.date).sort().pop();
    if (!paidOn) return [];
    const age = daysBetween(paidOn, t);
    if (age < rvAuto.days || age > rvAuto.days + 30) return [];
    const c = cs.get(x.i.clientId)!;
    const r = renderMessage(s, "review_request", { client_first_name: c.firstName || clientName(c), client_name: clientName(c) });
    return [{ id: x.i.id, num: x.i.num, clientName: clientName(c), paidOn, phone: c.phone, email: c.email, ...r, channel: messageFor(s, "review_request").channel || "text", noLink: !s.reviewUrl }];
  });
  await runArchiveRules(s, d.quotes, d.requests, t);
  await (await import("./routes")).rollForward().catch(() => 0);
  const reminders = reminderList(s, d, cs, t, origin);
  return {
    today: t,
    company: s.company.name,
    visitsToday: todays.sort((a, b) => (a.startTime || "99").localeCompare(b.startTime || "99")),
    workflow: {
      requests: { new: rs.filter((x) => ["new", "approval"].includes(x.v.key)).length, assessments: rs.filter((x) => ["today", "upcoming", "overdue"].includes(x.v.key)).length, overdue: rs.filter((x) => x.v.key === "overdue").length },
      quotes: { draft: qs.filter((x) => x.v.key === "draft").length, sent: qs.filter((x) => x.v.key === "sent").length, changes: qs.filter((x) => x.v.key === "changes").length, approved: qs.filter((x) => x.v.key === "approved").length, approvedValue: sum(qs.filter((x) => x.v.key === "approved").map((x) => x.total)), sentValue: sum(qs.filter((x) => x.v.key === "sent").map((x) => x.total)), draftValue: sum(qs.filter((x) => x.v.key === "draft").map((x) => x.total)), changesValue: sum(qs.filter((x) => x.v.key === "changes").map((x) => x.total)) },
      jobs: { today: jobs.filter((x) => x.v.key === "today").length, late: jobs.filter((x) => x.v.key === "late").length, action: jobs.filter((x) => x.v.key === "action_required").length, unscheduled: jobs.filter((x) => x.v.key === "unscheduled").length, toInvoice: jobs.filter((x) => x.v.key === "requires_invoicing").length, toInvoiceValue: sum(jobs.map((x) => x.b.toInvoice)), active: jobs.filter((x) => ["today", "upcoming", "late"].includes(x.v.key)).length, activeValue: sum(jobs.filter((x) => ["today", "upcoming", "late"].includes(x.v.key)).map((x) => totals(x.j, s).total)), actionValue: sum(jobs.filter((x) => x.v.key === "action_required").map((x) => totals(x.j, s).total)) },
      invoices: { draft: inv.filter((x) => x.v.key === "draft").length, awaiting: inv.filter((x) => x.v.key === "awaiting").length, pastDue: inv.filter((x) => x.v.key === "past_due").length, owed: sum(inv.filter((x) => ["awaiting", "past_due"].includes(x.v.key)).map((x) => x.m.balance)), pastDueValue: sum(inv.filter((x) => x.v.key === "past_due").map((x) => x.m.balance)), draftValue: sum(inv.filter((x) => x.v.key === "draft").map((x) => x.m.total ?? 0)) },
    },
    money: {
      collectedMonth: sum(d.payments.filter((p) => p.date >= monthStart && p.date <= t).map((p) => p.amount)),
      invoicedMonth: sum(inv.filter((x) => x.i.issueDate && x.i.issueDate >= monthStart && x.i.issueDate <= t && ["sent", "bad_debt"].includes(x.i.status)).map((x) => x.m.total)),
      // Booked: approved quotes plus active jobs not yet invoiced.
      upcoming: sum(jobs.filter((x) => x.j.status === "active").map((x) => Math.max(0, x.b.total - x.b.invoiced))),
    },
    followQuotes, chaseInvoices, reminders, reviewAsks,
    appointments: (() => {
      const js = new Map(d.jobs.map((j) => [j.id, j]));
      const rows = todays.map((v) => {
        const j = v.jobId ? js.get(v.jobId) : undefined;
        const c = cs.get(v.clientId || j?.clientId || "");
        const per = j ? (j.billing === "per_visit" ? totals(j, s).total : r2(totals(j, s).total / Math.max(1, d.visits.filter((x) => x.jobId === j.id).length))) : 0;
        const now = new Date().toTimeString().slice(0, 5);
        const group = v.completedAt ? "completed" : v.endTime && v.endTime < now ? "overdue" : v.startTime && v.startTime <= now ? "active" : "remaining";
        return { id: v.id, jobId: v.jobId, jobNum: j?.num, title: v.title, clientName: clientName(c), address: addressLine(c?.properties.find((p) => p.id === j?.propertyId) || c?.properties[0]), startTime: v.startTime, endTime: v.endTime, assignees: v.assignees, completedAt: v.completedAt, value: per, group };
      });
      const overdueOld = d.visits.filter((v) => !v.completedAt && v.date < t && v.date >= addDays(t, -14)).length;
      return { rows, total: rows.length, active: rows.filter((r) => r.group === "active").length, completed: rows.filter((r) => r.group === "completed").length, overdue: rows.filter((r) => r.group === "overdue").length + overdueOld, remainingValue: sum(rows.filter((r) => r.group !== "completed").map((r) => r.value)), totalValue: sum(rows.map((r) => r.value)) };
    })(),
    performance: (() => {
      const open = inv.filter((x) => ["awaiting", "past_due"].includes(x.v.key));
      const byClient = new Map<string, { balance: number; late: number }>();
      for (const x of open) { const b = byClient.get(x.i.clientId) ?? { balance: 0, late: 0 }; b.balance = r2(b.balance + x.m.balance); if (x.v.key === "past_due") b.late = r2(b.late + x.m.balance); byClient.set(x.i.clientId, b); }
      const top = [...byClient.entries()].sort((a, b) => b[1].balance - a[1].balance).slice(0, 3).map(([id, b]) => ({ id, name: clientName(cs.get(id)), ...b }));
      const weekEnd = addDays(t, 6 - new Date(t + "T12:00:00Z").getUTCDay());
      const wk = d.visits.filter((v) => !v.completedAt && v.date >= t && v.date <= weekEnd && v.jobId);
      const wkJobs = [...new Set(wk.map((v) => v.jobId!))];
      const lastMonthStart = addDays(monthStart, -1).slice(0, 8) + "01";
      const sameDayLastMonth = addDays(monthStart, -1).slice(0, 8) + t.slice(8);
      const paidIn = (a: string, b: string) => sum(d.payments.filter((p) => p.status !== "failed" && p.date >= a && p.date <= b).map((p) => p.amount));
      const online = d.payments.filter((p) => p.stripe && p.status !== "failed" && p.amount > 0 && !p.stripe.payout);
      return {
        receivables: sum(open.map((x) => x.m.balance)), clientsOwing: byClient.size, top,
        weekJobs: wkJobs.length, weekValue: sum(wkJobs.map((id) => { const j = jobs.find((x) => x.j.id === id); return j ? Math.max(0, j.b.total - j.b.invoiced) : 0; })),
        revenueMonth: paidIn(monthStart, t), revenueLastMonth: paidIn(lastMonthStart, sameDayLastMonth < lastMonthStart ? lastMonthStart : sameDayLastMonth),
        payouts: r2(sum(online.map((p) => p.amount + (p.tip || 0) - (p.fee || 0)))),
      };
    })(),
    activity: d.activity.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 15),
    counts: { clients: d.clients.length, members: d.members.length },
    onboarded: !!s.onboarded,
  };
}

export async function billsView() {
  const d = await loadMany(["bills", "billpays", "vendors"]);
  const vs = new Map(d.vendors.map((v) => [v.id, v.name]));
  const t = todayYmd();
  return d.bills.map((b) => { const m = billMoney(b, d.billpays); return { ...b, vendorName: vs.get(b.vendorId) || "Vendor", ...m, view: billStatus(b, m.balance, t) }; })
    .sort((a, b) => b.date.localeCompare(a.date));
}

/** The auto-archive automations: quotes sent and never answered, and requests nobody acted on, after N days. */
async function runArchiveRules(s: Settings, quotes: Quote[], requests: WorkRequest[], t: string) {
  const autos = (s.automations ?? []).filter((a) => a.active);
  const aq = autos.find((a) => a.kind === "archive_quotes");
  const ar = autos.find((a) => a.kind === "archive_requests");
  if (!aq && !ar) return;
  if ((await meta.get<string>("auto:archived")) === t) return;
  await meta.set("auto:archived", t);
  if (aq) for (const q of quotes.filter((q) => q.status === "sent" && q.sentAt && daysBetween(q.sentAt.slice(0, 10), t) >= aq.days)) {
    await put("quotes", { ...q, status: "archived", updatedAt: nowIso() });
    await logActivity("archived", `Quote #${q.num} archived automatically after ${aq.days} days without an answer`, { col: "quotes", id: q.id }, q.clientId, "Automations");
  }
  if (ar) for (const r of requests.filter((r) => r.status === "new" && !r.quoteId && !r.jobId && daysBetween(r.createdAt.slice(0, 10), t) >= ar.days)) {
    await put("requests", { ...r, status: "archived", updatedAt: nowIso() });
    await logActivity("archived", `Request #${r.num} archived automatically after ${ar.days} days`, { col: "requests", id: r.id }, r.clientId, "Automations");
  }
}

/** Settings > Emails & text messages > assessment and visit reminders: the ones due now, written and ready to send. */
function reminderList(s: Settings, d: { visits: any[]; jobs: any[]; requests: WorkRequest[] }, cs: Map<string, Client>, t: string, origin: string) {
  const ahead = (when?: string) => (when === "2 hours before" ? 0 : when === "2 days before" ? 2 : when === "1 week before" ? 7 : 1);
  const out: { key: string; kind: string; id: string; href: string; clientName: string; date: string; phone?: string; email?: string; subject: string; body: string; sms?: string; channel: string }[] = [];
  const add = (key: "visit_reminder" | "assessment_reminder", id: string, href: string, c: Client | undefined, date: string, start?: string, end?: string, propertyId?: string) => {
    if (!c) return;
    const m = messageFor(s, key);
    const r = renderMessage(s, key, { client_first_name: c.firstName || clientName(c), client_name: clientName(c), visit_date: niceDate(date), visit_time: arrivalText(s, start, end), property_address: addressLine(c.properties.find((p) => p.id === propertyId) || c.properties[0]), link: origin ? `${origin}/hub/${c.hubToken}` : "" });
    out.push({ key, kind: key === "visit_reminder" ? "Visit" : "Assessment", id, href, clientName: clientName(c), date, phone: c.phone, email: c.email, ...r, channel: m.channel || "email" });
  };
  const vr = messageFor(s, "visit_reminder");
  if (vr.on !== false) {
    const day = addDays(t, ahead(vr.when));
    for (const v of d.visits.filter((v) => v.date === day && !v.completedAt && v.kind !== "task" && v.kind !== "event")) {
      const j = d.jobs.find((x) => x.id === v.jobId);
      if (c(cs, v.clientId || j?.clientId)?.remindersOff) continue;
      add("visit_reminder", v.id, j ? `/crm/jobs/${j.id}` : "/crm/schedule", c(cs, v.clientId || j?.clientId), v.date, v.startTime, v.endTime, j?.propertyId);
    }
  }
  const ar = messageFor(s, "assessment_reminder");
  if (ar.on !== false) {
    const day = addDays(t, ahead(ar.when));
    for (const r of d.requests.filter((r) => r.assessment?.start?.slice(0, 10) === day && !r.assessment.completedAt && r.status !== "archived")) {
      if (c(cs, r.clientId)?.remindersOff) continue;
      add("assessment_reminder", r.id, `/crm/requests/${r.id}`, c(cs, r.clientId), day, r.assessment!.start.slice(11, 16) || undefined, undefined, r.propertyId);
    }
  }
  return out;
}
const c = (cs: Map<string, Client>, id?: string) => (id ? cs.get(id) : undefined);
