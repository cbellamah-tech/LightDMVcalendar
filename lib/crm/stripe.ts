import { get, list, meta, nowIso, put } from "./db";
import { addDays, today } from "./dates";
import { money, r2, termsDays } from "./money";
import { getSettings, SYS } from "./setup";
import { logActivity, saveRecord } from "./save";
import type { Invoice, Payment, Payout } from "./types";

/* Online payments through Stripe, the way a field-service app's built-in payments work: the client (or the office,
   with the client on the phone) pays on Stripe's own secure page, the payment lands on the invoice or quote with
   the processing fee, bank (ACH) payments show "Pending" until they clear, and payouts to the bank are copied in so
   every payment shows which payout it went out in. Card numbers never touch this app.

   The secret key comes from STRIPE_SECRET_KEY, or an owner pastes it once in Settings > Payments; it is stored in
   the database and never sent back to a browser. */

const KEY = "stripe:key";
const ACCOUNT = "stripe:account";
const SYNC = "stripe:sync";

export async function stripeKey(): Promise<string | null> {
  return process.env.STRIPE_SECRET_KEY || (await meta.get<string>(KEY)) || null;
}

async function sreq(path: string, opts: { body?: Record<string, string>; key?: string; method?: string } = {}) {
  const key = opts.key || (await stripeKey());
  if (!key) throw new Error("Online payments aren't set up yet. An owner connects Stripe in Settings > Payments.");
  const res = await fetch(`${process.env.STRIPE_API_BASE || "https://api.stripe.com/v1"}/${path}`, {
    method: opts.method || (opts.body ? "POST" : "GET"),
    headers: { authorization: `Bearer ${key}`, "stripe-version": "2024-06-20", ...(opts.body ? { "content-type": "application/x-www-form-urlencoded" } : {}) },
    body: opts.body ? new URLSearchParams(opts.body).toString() : undefined,
    cache: "no-store",
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j?.error?.message || `Stripe said no (${res.status})`);
  return j;
}

export type StripeAccount = { name?: string; country?: string; mode: "live" | "test"; payoutSchedule?: string; payoutDelay?: number; bank?: string; checkedAt: string };

/** Save a key after checking it works. */
export async function connectStripe(raw: string) {
  const key = String(raw || "").trim();
  if (!/^(sk|rk)_(live|test)_[A-Za-z0-9]{10,}$/.test(key)) throw new Error("That doesn't look like a Stripe secret key. It starts with sk_live_ (or sk_test_ to try it out).");
  await sreq("balance", { key });
  const acc = await readAccount(key);
  await meta.set(KEY, key);
  await meta.set(ACCOUNT, acc);
  return acc;
}
export async function disconnectStripe() { await meta.del(KEY); await meta.del(ACCOUNT); return { ok: true }; }

async function readAccount(key?: string): Promise<StripeAccount> {
  const k = key || (await stripeKey()) || "";
  const out: StripeAccount = { mode: k.includes("_live_") ? "live" : "test", checkedAt: nowIso() };
  try {
    const a = await sreq("account", { key: k });
    out.name = a.business_profile?.name || a.settings?.dashboard?.display_name || undefined;
    out.country = a.country;
    const sch = a.settings?.payouts?.schedule;
    if (sch) { out.payoutSchedule = sch.interval; out.payoutDelay = sch.delay_days; }
    const ext = a.external_accounts?.data?.find((x: any) => x.default_for_currency) || a.external_accounts?.data?.[0];
    if (ext) out.bank = `${ext.bank_name || "Bank"} •••• ${ext.last4}`;
  } catch { /* restricted keys can't read the account; payments still work */ }
  return out;
}

/** What the payments pages show about the connection. Never includes the key. */
export async function stripeStatus() {
  const key = await stripeKey();
  if (!key) return { connected: false as const };
  const acc = (await meta.get<StripeAccount>(ACCOUNT)) ?? { mode: key.includes("_live_") ? "live" : "test", checkedAt: "" };
  return { connected: true as const, fromEnv: !!process.env.STRIPE_SECRET_KEY, ...acc, lastSync: (await meta.get<{ at: string; balance?: any }>(SYNC)) ?? null };
}

/* ---------- Taking a payment ---------- */

export type CheckoutFor = { clientId: string; invoiceIds?: string[]; quoteId?: string; amount: number; tip?: number; label: string; email?: string; methods: ("card" | "ach")[]; successUrl: string; cancelUrl: string; by: string };

/** A Stripe Checkout page for an amount. Returns its address. */
export async function createCheckout(o: CheckoutFor) {
  const s = await getSettings();
  const amount = r2(o.amount);
  const tip = r2(o.tip || 0);
  if (amount <= 0) throw new Error("Nothing to pay.");
  if (amount < 0.5) throw new Error("Online payments start at $0.50.");
  // Settings > Payments > Payment method threshold: above it, bank payment only.
  if (s.payments.cardLimit != null && amount + tip > s.payments.cardLimit && o.methods.includes("ach")) o = { ...o, methods: o.methods.filter((m) => m !== "card") };
  if (s.payments.cardLimit != null && amount + tip > s.payments.cardLimit && !o.methods.includes("ach")) throw new Error(`Card payments are limited to $${s.payments.cardLimit}. Please pay by bank transfer or check.`);
  const body: Record<string, string> = {
    mode: "payment",
    success_url: o.successUrl,
    cancel_url: o.cancelUrl,
    "line_items[0][quantity]": "1",
    "line_items[0][price_data][currency]": "usd",
    "line_items[0][price_data][unit_amount]": String(Math.round(amount * 100)),
    "line_items[0][price_data][product_data][name]": `${s.company.name}: ${o.label}`.slice(0, 250),
    "metadata[crm_client]": o.clientId,
    "metadata[crm_by]": o.by.slice(0, 100),
    "payment_intent_data[metadata][crm_client]": o.clientId,
    "payment_intent_data[description]": `${s.company.name}: ${o.label}`.slice(0, 250),
  };
  if (tip > 0) {
    body["line_items[1][quantity]"] = "1";
    body["line_items[1][price_data][currency]"] = "usd";
    body["line_items[1][price_data][unit_amount]"] = String(Math.round(tip * 100));
    body["line_items[1][price_data][product_data][name]"] = "Tip";
    body["metadata[crm_tip]"] = tip.toFixed(2);
  }
  if (o.invoiceIds?.length) body["metadata[crm_invoices]"] = o.invoiceIds.join(",").slice(0, 480);
  if (o.quoteId) body["metadata[crm_quote]"] = o.quoteId;
  if (o.email) body.customer_email = o.email;
  const methods = o.methods.length ? o.methods : ["card"];
  methods.forEach((m, i) => { body[`payment_method_types[${i}]`] = m === "ach" ? "us_bank_account" : "card"; });
  let ses: any;
  try { ses = await sreq("checkout/sessions", { body }); }
  catch (e: any) {
    // Bank payments aren't turned on in every Stripe account: fall back to cards.
    if (methods.includes("ach") && /us_bank_account|payment method type/i.test(String(e.message))) {
      for (const k of Object.keys(body)) if (k.startsWith("payment_method_types")) delete body[k];
      body["payment_method_types[0]"] = "card";
      ses = await sreq("checkout/sessions", { body });
    } else throw e;
  }
  return { url: ses.url as string, id: ses.id as string };
}

const EXPAND = "expand[]=payment_intent.latest_charge.balance_transaction&expand[]=payment_intent.payment_method";

/** After Stripe sends the payer back (or a sync finds it): put the payment on the books once. */
export async function confirmSession(sessionId: string, who = "Online payment") {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) throw new Error("Unknown payment");
  const ses = await sreq(`checkout/sessions/${sessionId}?${EXPAND}`);
  return recordSession(ses, who);
}

function chargeInfo(pi: any) {
  const ch = pi && typeof pi === "object" ? pi.latest_charge : null;
  const bt = ch && typeof ch === "object" ? ch.balance_transaction : null;
  const pm = pi?.payment_method && typeof pi.payment_method === "object" ? pi.payment_method : ch?.payment_method_details;
  const kind: "card" | "ach" = (pm?.type || ch?.payment_method_details?.type) === "us_bank_account" ? "ach" : "card";
  const last4 = pm?.card?.last4 || pm?.us_bank_account?.last4 || ch?.payment_method_details?.card?.last4 || ch?.payment_method_details?.us_bank_account?.last4;
  const brand = pm?.card?.brand || ch?.payment_method_details?.card?.brand;
  return {
    charge: typeof ch === "object" ? ch?.id : ch || undefined,
    fee: bt && typeof bt === "object" ? r2((bt.fee || 0) / 100) : undefined,
    available: bt && typeof bt === "object" && bt.available_on ? new Date(bt.available_on * 1000).toISOString().slice(0, 10) : undefined,
    kind, label: kind === "ach" ? `Bank •••• ${last4 ?? ""}`.trim() : `${brand ? brand[0].toUpperCase() + brand.slice(1) : "Card"} •••• ${last4 ?? ""}`.trim(),
    status: pi?.status as string | undefined,
  };
}

async function recordSession(ses: any, who: string) {
  const md = ses.metadata || {};
  if (!md.crm_client) return { ok: false, reason: "not ours" };
  const paid = ses.payment_status === "paid";
  const pending = ses.status === "complete" && ses.payment_status === "unpaid";
  if (!paid && !pending) return { ok: false, reason: "not paid" };
  const pays = await list("payments");
  const mine = pays.filter((p) => p.stripe?.session === ses.id);
  const info = chargeInfo(ses.payment_intent);
  const status: Payment["status"] = paid ? "succeeded" : "pending";
  if (mine.length) {
    // Seen before: bring status and fee up to date.
    for (const p of mine) {
      if (p.status === "refunded") continue;
      const fee = p === mine[0] ? info.fee ?? p.fee : p.fee;
      if (p.status !== status || p.fee !== fee) await put("payments", { ...p, status, fee, stripe: { ...p.stripe, charge: info.charge || p.stripe?.charge } });
    }
    return { ok: true, already: true, status };
  }
  const s = await getSettings();
  const total = r2((ses.amount_total || 0) / 100);
  const tip = r2(Number(md.crm_tip || 0));
  let left = r2(total - tip);
  const invoiceIds = String(md.crm_invoices || "").split(",").filter(Boolean);
  const date = today();
  const base = { clientId: md.crm_client, method: info.kind === "ach" ? "ach" : "card", date, reference: info.label, depositTo: SYS.stripe, status, stripe: { session: ses.id, pi: typeof ses.payment_intent === "object" ? ses.payment_intent?.id : ses.payment_intent, charge: info.charge, kind: info.kind } } as Partial<Payment>;
  const made: Payment[] = [];
  // Several invoices paid at once: split the money across them, oldest first.
  if (invoiceIds.length) {
    const all = await list("invoices");
    const { invoiceMoney } = await import("./status");
    for (const [i, id] of invoiceIds.entries()) {
      const inv = all.find((x) => x.id === id);
      if (!inv || left <= 0) continue;
      const bal = invoiceMoney(inv, pays, s).balance;
      const amt = i === invoiceIds.length - 1 ? left : Math.min(left, bal);
      if (amt <= 0) continue;
      left = r2(left - amt);
      const p = await saveRecord("payments", { ...base, invoiceId: inv.id, jobId: inv.jobIds?.[0], amount: amt, tip: made.length ? undefined : tip || undefined, fee: made.length ? undefined : info.fee } as Partial<Payment>, who);
      made.push(p);
      await markIssued(inv, date);
      await logActivity("payment", `${money(amt)} ${info.kind === "ach" ? "bank" : "card"} payment on invoice #${inv.num}${status === "pending" ? " (pending)" : ""}`, { col: "invoices", id: inv.id }, inv.clientId, who);
    }
  }
  if (left > 0 || !made.length) {
    const q = md.crm_quote ? await get("quotes", md.crm_quote) : null;
    const p = await saveRecord("payments", { ...base, quoteId: q?.id, jobId: q?.jobId, amount: left > 0 ? left : total - tip, tip: made.length ? undefined : tip || undefined, fee: made.length ? undefined : info.fee } as Partial<Payment>, who);
    made.push(p);
    await logActivity("payment", `${money(p.amount)} ${info.kind === "ach" ? "bank" : "card"} payment${q ? ` (deposit on quote #${q.num})` : ""}${status === "pending" ? " (pending)" : ""}`, q ? { col: "quotes", id: q.id } : { col: "payments", id: p.id }, md.crm_client, who);
  }
  return { ok: true, status, ids: made.map((p) => p.id) };
}

async function markIssued(inv: Invoice, date: string) {
  if (inv.status !== "draft") return;
  await put("invoices", { ...inv, status: "sent", issueDate: inv.issueDate || date, dueDate: inv.dueDate || addDays(date, termsDays(inv.terms)), updatedAt: nowIso() });
}

/* ---------- Keeping up with Stripe ---------- */

/** Pick up payments the payer never came back from, settle pending bank payments, fill in fees, and copy payouts. */
export async function syncStripe(force = false) {
  if (!(await stripeKey())) return { connected: false };
  const last = await meta.get<{ at: string; balance?: any }>(SYNC);
  if (!force && last?.at && Date.now() - Date.parse(last.at) < 60_000) return { skipped: true, ...last };
  const out = { sessions: 0, settled: 0, payouts: 0, mapped: 0 };
  // 1. Checkout pages finished in the last 30 days.
  const since = Math.floor(Date.now() / 1000) - 30 * 86400;
  const sess = await sreq(`checkout/sessions?limit=100&status=complete&created[gte]=${since}&expand[]=data.payment_intent.latest_charge.balance_transaction`).catch(() => ({ data: [] }));
  for (const ses of sess.data ?? []) { const r = await recordSession(ses, "Online payment").catch(() => null); if (r?.ok && !r.already) out.sessions++; }
  // 2. Pending bank payments and missing fees.
  for (const p of await list("payments")) {
    if (!p.stripe?.pi || p.amount <= 0) continue;
    if (p.status !== "pending" && p.fee != null) continue;
    const pi = await sreq(`payment_intents/${p.stripe.pi}?expand[]=latest_charge.balance_transaction`).catch(() => null);
    if (!pi) continue;
    const info = chargeInfo(pi);
    if (pi.status === "succeeded") { await put("payments", { ...p, status: "succeeded", fee: p.fee ?? info.fee, stripe: { ...p.stripe, charge: info.charge || p.stripe.charge } }); out.settled++; }
    else if (["requires_payment_method", "canceled"].includes(pi.status) && p.status === "pending") {
      await put("payments", { ...p, status: "failed" });
      await logActivity("payment", `${money(p.amount)} bank payment failed`, p.invoiceId ? { col: "invoices", id: p.invoiceId } : { col: "payments", id: p.id }, p.clientId, "Online payment");
    }
  }
  // 3. Payouts to the bank, and which payments went out in each.
  const pos = await sreq("payouts?limit=100").catch(() => ({ data: [] }));
  const have = new Map((await list("payouts")).map((x) => [x.id, x]));
  const pays = await list("payments");
  for (const po of pos.data ?? []) {
    const rec: Payout & { charges?: string[] } = {
      ...(have.get(po.id) ?? {}), id: po.id, amount: r2(po.amount / 100), arrival: new Date(po.arrival_date * 1000).toISOString().slice(0, 10), status: po.status, method: po.method === "instant" ? "instant" : "standard",
      created: new Date(po.created * 1000).toISOString(), createdAt: (have.get(po.id) as any)?.createdAt || nowIso(),
    };
    if (!(have.get(po.id) as any)?.charges && po.status !== "canceled" && po.status !== "failed") {
      const bts = await sreq(`balance_transactions?payout=${po.id}&limit=100`).catch(() => ({ data: [] }));
      rec.charges = (bts.data ?? []).map((b: any) => (typeof b.source === "string" ? b.source : b.source?.id)).filter(Boolean);
    }
    for (const ch of rec.charges ?? []) {
      const p = pays.find((x) => x.stripe?.charge === ch && x.stripe?.payout !== po.id);
      if (p) { await put("payments", { ...p, stripe: { ...p.stripe, payout: po.id, payoutDate: rec.arrival } }); out.mapped++; }
    }
    await put("payouts", rec as Payout);
    out.payouts++;
  }
  const bal = await sreq("balance").catch(() => null);
  const usd = (xs: any[] | undefined) => r2(((xs ?? []).find((x) => x.currency === "usd")?.amount ?? 0) / 100);
  const next = { at: nowIso(), balance: bal ? { available: usd(bal.available), pending: usd(bal.pending), instant: usd(bal.instant_available) } : last?.balance };
  await meta.set(SYNC, next);
  return { ...out, ...next };
}

/** Give money back through Stripe and put the refund on the books. */
export async function refundOnline(paymentId: string, amount: number | undefined, who: string) {
  const p = await get("payments", paymentId);
  if (!p?.stripe?.pi) throw new Error("That payment wasn't taken online.");
  const already = (await list("payments")).filter((x) => x.stripe?.refundOf === p.id).reduce((a, x) => a - x.amount, 0);
  const amt = r2(amount ?? p.amount - already);
  if (amt <= 0 || amt > r2(p.amount - already)) throw new Error(`You can refund up to ${money(p.amount - already)}.`);
  const rf = await sreq("refunds", { body: { payment_intent: p.stripe.pi, amount: String(Math.round(amt * 100)) } });
  const ref = await saveRecord("payments", {
    clientId: p.clientId, invoiceId: p.invoiceId, quoteId: p.quoteId, jobId: p.jobId, amount: -amt, method: p.method, date: today(), reference: `Refund of ${p.reference || `payment #${p.num}`}`,
    depositTo: SYS.stripe, status: "succeeded", stripe: { kind: p.stripe.kind, refundOf: p.id, charge: rf.id },
  } as Partial<Payment>, who);
  if (r2(already + amt) >= p.amount) await put("payments", { ...p, status: "refunded" });
  await logActivity("refund", `${money(amt)} refunded to the client's ${p.stripe.kind === "ach" ? "bank" : "card"}`, p.invoiceId ? { col: "invoices", id: p.invoiceId } : { col: "payments", id: ref.id }, p.clientId, who);
  return { id: ref.id };
}
