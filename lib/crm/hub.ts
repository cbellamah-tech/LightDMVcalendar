import { list, loadMany, nowIso, put } from "./db";
import { today } from "./dates";
import { r2, totals } from "./money";
import { getSettings } from "./setup";
import { logActivity, saveRecord } from "./save";
import { clientName, invoiceMoney, invoiceStatus, quoteStatus, addressLine } from "./status";
import type { Client, Quote, WorkRequest, Payment } from "./types";

/* The client hub: a private page per client (no password, a long random link) where they approve quotes,
   pick optional extras, ask for changes, see visits, pay invoices and ask for new work. */

export async function clientByToken(token: string): Promise<Client | null> {
  if (!token || token.length < 16) return null;
  return (await list("clients")).find((c) => c.hubToken === token && !c.archived) ?? null;
}

export async function hubView(token: string) {
  const c = await clientByToken(token);
  if (!c) return null;
  const s = await getSettings();
  const d = await loadMany(["quotes", "invoices", "payments", "visits", "requests", "jobs"]);
  const t = today();
  const quotes = d.quotes.filter((q) => q.clientId === c.id && !["draft", "archived"].includes(q.status)).map((q) => ({
    id: q.id, num: q.num, title: q.title, status: q.status, view: quoteStatus(q, t), items: q.items, discount: q.discount, taxRateId: q.taxRateId, deposit: q.deposit,
    message: q.message, sentAt: q.sentAt, approvedAt: q.approvedAt, approvedBy: q.approvedBy, expiresAt: q.expiresAt, totals: totals(q, s), changesNote: q.changesNote,
    depositPaid: r2(d.payments.filter((p) => p.quoteId === q.id).reduce((a, p) => a + p.amount, 0)),
  })).sort((a, b) => b.num - a.num);
  const invoices = d.invoices.filter((i) => i.clientId === c.id && ["sent", "bad_debt"].includes(i.status)).map((i) => {
    const m = invoiceMoney(i, d.payments, s);
    return { id: i.id, num: i.num, subject: i.subject, items: i.items, discount: i.discount, taxRateId: i.taxRateId, issueDate: i.issueDate, dueDate: i.dueDate, message: i.message, totals: m, view: invoiceStatus(i, m.balance, t), payments: d.payments.filter((p) => p.invoiceId === i.id).map((p) => ({ date: p.date, amount: p.amount, method: p.method })) };
  }).sort((a, b) => b.num - a.num);
  const visits = s.hub.showVisits ? d.visits.filter((v) => v.clientId === c.id && v.date >= t && !v.completedAt).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 20).map((v) => ({ id: v.id, title: v.title, date: v.date, startTime: v.startTime, endTime: v.endTime })) : [];
  const done = d.visits.filter((v) => v.clientId === c.id && v.completedAt).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map((v) => ({ id: v.id, title: v.title, date: v.date }));
  const requests = d.requests.filter((r) => r.clientId === c.id && r.status !== "archived").map((r) => ({ id: r.id, num: r.num, title: r.title, createdAt: r.createdAt, status: r.status })).slice(0, 10);
  return {
    company: s.company, hub: s.hub, paymentInstructions: s.paymentInstructions, taxRates: s.taxRates, online: !!process.env.STRIPE_SECRET_KEY && s.hub.payOnline,
    client: { name: clientName(c), firstName: c.firstName, email: c.email, phone: c.phone, address: addressLine(c.properties[0] || c.billing), properties: c.properties.map((p) => ({ id: p.id, label: addressLine(p) })) },
    quotes, invoices, visits, done, requests,
    balance: r2(invoices.reduce((a, i) => a + (i.view.key === "paid" ? 0 : i.totals.balance), 0)),
  };
}

export async function hubAct(token: string, action: string, p: any, origin: string) {
  const c = await clientByToken(token);
  if (!c) throw new Error("This link is no longer active. Ask us for a new one.");
  const s = await getSettings();
  const who = `${clientName(c)} (client hub)`;
  switch (action) {
    case "viewed": {
      const col = p.kind === "invoice" ? "invoices" : "quotes";
      const rec: any = (await list(col)).find((r: any) => r.id === p.id && r.clientId === c.id);
      if (rec && !rec.viewedAt) { await put(col, { ...rec, viewedAt: nowIso() }); await logActivity("viewed", `${p.kind === "invoice" ? "Invoice" : "Quote"} #${rec.num} viewed by the client`, { col, id: rec.id }, c.id, who); }
      return { ok: true };
    }
    case "approve": {
      if (!s.hub.approveQuotes) throw new Error("Please call us to approve this quote.");
      const q = (await list("quotes")).find((x) => x.id === p.id && x.clientId === c.id) as Quote | undefined;
      if (!q || !["sent", "changes"].includes(q.status)) throw new Error("This quote can't be approved online any more.");
      const sig = String(p.signature || "").trim().slice(0, 120);
      if (sig.length < 2) throw new Error("Type your name to approve.");
      const picked = new Set<string>(Array.isArray(p.selected) ? p.selected : []);
      const items = q.items.map((l) => (l.optional ? { ...l, selected: picked.has(l.id) } : l));
      const next: Quote = { ...q, items, status: "approved", approvedAt: nowIso(), approvedBy: sig, updatedAt: nowIso() };
      await put("quotes", next);
      await logActivity("approved", `Quote #${q.num} approved by ${sig} in the client hub`, { col: "quotes", id: q.id }, c.id, who);
      return { ok: true, deposit: totals(next, s).deposit };
    }
    case "changes": {
      if (!s.hub.requestChanges) throw new Error("Please call us to change this quote.");
      const q = (await list("quotes")).find((x) => x.id === p.id && x.clientId === c.id);
      if (!q || !["sent", "changes"].includes(q.status)) throw new Error("This quote can't be changed online any more.");
      const note = String(p.note || "").trim().slice(0, 3000);
      if (!note) throw new Error("Tell us what to change.");
      await put("quotes", { ...q, status: "changes", changesNote: note, updatedAt: nowIso() });
      await logActivity("changes", `Changes requested on quote #${q.num}: ${note}`, { col: "quotes", id: q.id }, c.id, who);
      return { ok: true };
    }
    case "request": {
      if (!s.hub.requestWork) throw new Error("Please call us to book work.");
      const title = String(p.title || "").trim().slice(0, 200) || "New request";
      const r = await saveRecord("requests", { clientId: c.id, propertyId: c.properties.find((x) => x.id === p.propertyId)?.id || c.properties[0]?.id, title, details: String(p.details || "").slice(0, 4000), preferredDate: p.preferredDate, preferredTimes: p.times, status: "new", fromHub: true, source: "Client hub" } as Partial<WorkRequest>, who);
      return { ok: true, id: r.id };
    }
    case "pay": return startCheckout(c, p, origin);
    case "confirm": return confirmCheckout(c, String(p.session || ""));
  }
  throw new Error("Unknown action");
}

/* Online card payments through Stripe, only when the business has put a Stripe key in. Without one the hub shows
   the business's own payment instructions instead. */
async function stripe(path: string, body?: Record<string, string>) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("Online payment isn't turned on.");
  const res = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    body: body ? new URLSearchParams(body).toString() : undefined,
  });
  const j = await res.json();
  if (!res.ok) throw new Error(j?.error?.message || "Payment service error");
  return j;
}

async function startCheckout(c: Client, p: any, origin: string) {
  const s = await getSettings();
  let amount = 0;
  let label = "";
  const meta: Record<string, string> = { client: c.id };
  if (p.kind === "invoice") {
    const inv = (await list("invoices")).find((i) => i.id === p.id && i.clientId === c.id && i.status === "sent");
    if (!inv) throw new Error("This invoice can't be paid online.");
    amount = invoiceMoney(inv, await list("payments"), s).balance;
    label = `Invoice #${inv.num}`;
    meta.invoice = inv.id;
  } else {
    const q = (await list("quotes")).find((x) => x.id === p.id && x.clientId === c.id && x.status === "approved");
    if (!q) throw new Error("This deposit can't be paid online.");
    const paid = (await list("payments")).filter((x) => x.quoteId === q.id).reduce((a, x) => a + x.amount, 0);
    amount = r2(totals(q, s).deposit - paid);
    label = `Deposit for quote #${q.num}`;
    meta.quote = q.id;
  }
  if (amount <= 0) throw new Error("Nothing to pay.");
  const back = `${origin}/hub/${c.hubToken}`;
  const body: Record<string, string> = {
    mode: "payment",
    success_url: `${back}?paid={CHECKOUT_SESSION_ID}`,
    cancel_url: back,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(Math.round(amount * 100)),
    "line_items[0][price_data][product_data][name]": `${s.company.name}: ${label}`,
  };
  if (c.email) body.customer_email = c.email;
  for (const [k, v] of Object.entries(meta)) body[`metadata[${k}]`] = v;
  const session = await stripe("checkout/sessions", body);
  return { url: session.url };
}

async function confirmCheckout(c: Client, session: string) {
  if (!/^cs_[A-Za-z0-9_]+$/.test(session)) throw new Error("Unknown payment");
  const done = (await list("payments")).find((p) => p.reference === `Stripe ${session}`);
  if (done) return { ok: true, already: true };
  const ses = await stripe(`checkout/sessions/${session}`);
  if (ses.payment_status !== "paid" || ses.metadata?.client !== c.id) throw new Error("That payment didn't go through.");
  const amount = r2(ses.amount_total / 100);
  await saveRecord("payments", { clientId: c.id, invoiceId: ses.metadata.invoice, quoteId: ses.metadata.quote, amount, method: "online", date: today(), reference: `Stripe ${session}` } as Partial<Payment>, "Client hub");
  await logActivity("payment", `$${amount.toFixed(2)} paid online in the client hub`, ses.metadata.invoice ? { col: "invoices", id: ses.metadata.invoice } : { col: "quotes", id: ses.metadata.quote }, c.id, "Client hub");
  return { ok: true };
}

/** The public "request work" form (online booking). Finds the client by email or phone, or adds a new lead. */
export async function publicRequest(p: any) {
  if (p.website) return { ok: true }; // a bot filled the hidden field
  const s = await getSettings();
  if (!s.hub.requestWork) throw new Error("Online requests are turned off.");
  const email = String(p.email || "").trim().toLowerCase().slice(0, 200);
  const phone = String(p.phone || "").replace(/[^\d+]/g, "").slice(0, 20);
  const first = String(p.firstName || "").trim().slice(0, 80);
  const last = String(p.lastName || "").trim().slice(0, 80);
  if (!first && !last) throw new Error("Please add your name.");
  if (!email && phone.length < 7) throw new Error("Please add an email or phone number so we can reach you.");
  const clients = await list("clients");
  const digits = (x?: string) => (x || "").replace(/\D/g, "").slice(-10);
  let c = clients.find((x) => (email && x.email?.toLowerCase() === email) || (phone && digits(x.phone) === digits(phone) && digits(phone).length === 10));
  const addr = { street1: String(p.street1 || "").slice(0, 200), city: String(p.city || "").slice(0, 100), state: String(p.state || "").slice(0, 40), zip: String(p.zip || "").slice(0, 20) };
  if (!c) {
    c = await saveRecord("clients", { firstName: first, lastName: last, email: email || undefined, phone: p.phone, properties: addr.street1 ? [addr as any] : [], tags: [], source: String(p.source || "Website").slice(0, 60) } as Partial<Client>, "Online request form");
  } else if (addr.street1 && !c.properties.some((x) => (x.street1 || "").toLowerCase() === addr.street1.toLowerCase())) {
    c = await saveRecord("clients", { ...c, properties: [...c.properties, addr as any] }, "Online request form");
  }
  const prop = c.properties.find((x) => (x.street1 || "").toLowerCase() === addr.street1.toLowerCase()) || c.properties[0];
  await saveRecord("requests", { clientId: c.id, propertyId: prop?.id, title: String(p.service || p.title || "Website request").slice(0, 200), details: String(p.details || "").slice(0, 4000), preferredDate: p.preferredDate, preferredTimes: Array.isArray(p.times) ? p.times : [], source: String(p.source || "Website"), status: "new", fromHub: true } as Partial<WorkRequest>, "Online request form");
  return { ok: true, company: s.company.name };
}
