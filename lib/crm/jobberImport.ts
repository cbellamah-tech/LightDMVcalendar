import { createHash } from "node:crypto";
import { kvGetPrefix, kvSetMany } from "../store";
import { parseCsv } from "../csv";
import { gql, isConnected } from "../jobber";
import { buildSelection, rows, Spec } from "../jobberSchema";
import { JC, JJ, JQ, jobberPage, type JClient, type JJob, type JQuote, type CxLine } from "../cxJobber";
import { jobberGone, list, loadMany, meta, newToken, nowIso, putMany, saveSettings } from "./db";
import { ymdIn, addDays } from "./dates";
import { r2, sum } from "./money";
import { getSettings } from "./setup";
import { saveRecord } from "./save";
import type { Client, Invoice, Job, LineItem, Payment, Property, Quote, Visit, Settings } from "./types";

/* Bring a business's history over from Jobber, read only: clients and properties, quotes, jobs, invoices and
   payments. Re-running it updates what it brought in before (ids come from Jobber's), so nothing doubles up.
   Clients, quotes and jobs come from the copy the app already keeps for the Customers page; invoices are read
   here, a page per step so a long history never hits the time limit. */

const JI = "crm:jx:inv:";
type State = { phase: "clients" | "quotes" | "jobs" | "invoices" | "build" | "done"; cursor: string | null; pages: number; startedAt: string; finishedAt?: string; error?: string; counts?: Record<string, number>; note?: string; fetched?: Record<string, number> };

export const jid = (prefix: string, jobberId: string) => prefix + createHash("sha1").update(jobberId).digest("hex").slice(0, 14);

const ADDR: Spec = { street: true, street1: true, street2: true, city: true, province: true, postalCode: true };
const LINES: Spec[string] = { first: 50, sel: { nodes: { sel: { name: true, description: true, quantity: true, unitPrice: true, totalPrice: true, unitCost: true, taxable: true } } } };
const INVOICE: Spec = {
  id: true, invoiceNumber: true, invoiceStatus: true, subject: true, issuedDate: true, dueDate: true, createdAt: true, updatedAt: true, message: true,
  client: { sel: { id: true } }, jobs: { first: 5, sel: { nodes: { sel: { id: true } } } }, billingAddress: { sel: ADDR },
  amounts: { sel: { subtotal: true, total: true, invoiceBalance: true, paymentsTotal: true, taxAmount: true, discountAmount: true, depositAmount: true, tipsTotal: true } },
  lineItems: LINES,
  paymentRecords: { first: 20, sel: { nodes: { sel: { id: true, amount: true, entryDate: true, createdAt: true, paymentType: true, paymentMethod: true, details: true, tipAmount: true } } } },
};
let invSel: string | null = null;

async function invoicePage(cursor: string | null) {
  invSel ??= await buildSelection(gql, "Invoice", INVOICE);
  const q = `query CrmInv($cursor: String) { invoices(first: 15, after: $cursor) { nodes ${invSel} pageInfo { hasNextPage endCursor } } }`;
  const d: any = await gql(q, { cursor });
  const conn = d.invoices;
  const nodes: any[] = conn?.nodes ?? [];
  await kvSetMany(nodes.map((n) => [JI + n.id, n]));
  return { count: nodes.length, next: conn?.pageInfo?.hasNextPage ? conn.pageInfo.endCursor : null };
}

/** One step of the import. The page calls this again until phase is "done". */
export async function jobberImportStep(restart = false): Promise<State> {
  let st = (await meta.get<State>("import:jobber")) ?? null;
  if (!st || restart || st.phase === "done") st = { phase: "clients", cursor: null, pages: 0, startedAt: nowIso(), fetched: {} };
  st.error = undefined;
  const started = Date.now();
  try {
    const connected = await isConnected();
    while (Date.now() - started < 40000 && st.phase !== "done") {
      if (st.phase === "clients" || st.phase === "quotes" || st.phase === "jobs") {
        const prefix = st.phase === "clients" ? JC : st.phase === "quotes" ? JQ : JJ;
        // The Customers page keeps a fresh copy; only read Jobber when that copy is empty.
        const have = st.cursor ? 1 : (await kvGetPrefix(prefix)).length;
        if (!have && connected) {
          const kind = st.phase === "clients" ? "Client" : st.phase === "quotes" ? "Quote" : "Job";
          const r = await jobberPage(kind, st.cursor);
          st.pages++;
          st.fetched![st.phase] = (st.fetched![st.phase] ?? 0) + r.count;
          if (r.next) { st.cursor = r.next; continue; }
        }
        st.cursor = null;
        st.phase = st.phase === "clients" ? "quotes" : st.phase === "quotes" ? "jobs" : "invoices";
        continue;
      }
      if (st.phase === "invoices") {
        if (!connected) { st.note = "Jobber isn't connected, so invoices and payments were skipped."; st.phase = "build"; continue; }
        const r = await invoicePage(st.cursor);
        st.pages++;
        st.fetched!.invoices = (st.fetched!.invoices ?? 0) + r.count;
        if (r.next) { st.cursor = r.next; await meta.set("import:jobber", st); continue; }
        st.cursor = null;
        st.phase = "build";
        continue;
      }
      if (st.phase === "build") {
        st.counts = await buildFromJobber();
        st.phase = "done";
        st.finishedAt = nowIso();
      }
    }
  } catch (e: any) {
    st.error = e?.message || String(e);
  }
  await meta.set("import:jobber", st);
  return st;
}

const toYmd = (iso?: string | null) => (iso ? ymdIn(new Date(iso)) : undefined);
const n = (v: any) => (v == null || v === "" || Number.isNaN(Number(v)) ? undefined : Number(v));

function parseAddress(s: string): Omit<Property, "id"> {
  // "123 Main St, Arlington, VA, 22201" or "123 Main St, Arlington, VA 22201"
  const parts = s.split(",").map((x) => x.trim()).filter(Boolean);
  const zipM = s.match(/\b(\d{5})(-\d{4})?\b\s*$/);
  const out: Omit<Property, "id"> = { street1: parts[0] };
  if (parts.length >= 2) out.city = parts[1];
  const rest = parts.slice(2).join(" ");
  const st = rest.match(/\b([A-Z]{2})\b/);
  if (st) out.state = st[1];
  if (zipM) out.zip = zipM[1];
  return out;
}

function linesFrom(ls: (CxLine & { unitCost?: number; taxable?: boolean })[]): LineItem[] {
  return ls.filter((l) => l.name || l.total).map((l, i) => {
    const qty = l.qty ?? 1;
    const unit = l.unit ?? (l.total != null && qty ? r2(l.total / qty) : 0);
    return { id: `li_${i}`, name: l.name || "Item", description: l.description, qty, unitPrice: r2(unit), unitCost: l.unitCost, taxable: l.taxable !== false };
  });
}

/** Jobber's totals include tax; infer the rate from subtotal and total so our totals come out the same. */
function taxFor(subtotal: number | undefined, total: number | undefined, settings: Settings): { taxRateId: string | null; discount?: { kind: "amt"; value: number } } {
  if (!subtotal || !total) return { taxRateId: null };
  if (total < subtotal - 0.01) return { taxRateId: null, discount: { kind: "amt", value: r2(subtotal - total) } };
  if (total <= subtotal + 0.01) return { taxRateId: null };
  const rate = Math.round(((total / subtotal) - 1) * 100000) / 1000;
  const nice = Math.abs(rate - Math.round(rate * 4) / 4) < 0.02 ? Math.round(rate * 4) / 4 : rate;
  let t = settings.taxRates.find((x) => Math.abs(x.rate - nice) < 0.001);
  if (!t) { t = { id: `tx_${String(nice).replace(".", "_")}`, name: `Sales tax ${nice}%`, rate: nice, isDefault: !settings.taxRates.length }; settings.taxRates.push(t); }
  return { taxRateId: t.id };
}

const QSTATUS: Record<string, Quote["status"]> = { draft: "draft", awaiting_response: "sent", changes_requested: "changes", approved: "approved", converted: "converted", archived: "archived" };

export async function buildFromJobber(): Promise<Record<string, number>> {
  const settings = await getSettings();
  const jc = (await kvGetPrefix<JClient>(JC)).map(([, v]) => v);
  const jq = (await kvGetPrefix<JQuote>(JQ)).map(([, v]) => v);
  const jj = (await kvGetPrefix<JJob>(JJ)).map(([, v]) => v);
  const ji = (await kvGetPrefix<any>(JI)).map(([, v]) => v);
  const existing = await loadMany(["clients", "visits", "quotes", "jobs", "invoices"]);
  const prevClients = new Map(existing.clients.map((c) => [c.id, c]));
  const now = nowIso();
  const gone = await jobberGone();
  const lastSync = (await meta.get<State>("import:jobber"))?.finishedAt;
  // A record touched in the CRM since the last Jobber read keeps the CRM's copy: Jobber never overwrites work done here.
  const edited = (p: { updatedAt?: string; syncedAt?: string }) => {
    if (!p.updatedAt) return false;
    if (p.syncedAt) return p.updatedAt > p.syncedAt;
    return !!lastSync && Date.parse(p.updatedAt) > Date.parse(lastSync) + 60_000;
  };
  /** Jobber's fields over the last copy, keeping what only the CRM knows (crew, checklist, bin, referrals...). */
  function merge<T extends { id: string; updatedAt?: string; syncedAt?: string }>(prev: T | undefined, fresh: T, crmOnly: (keyof T)[]): T {
    if (!prev) return { ...fresh, updatedAt: now, syncedAt: now };
    if (edited(prev)) return prev;
    const out: T = { ...prev, ...fresh, updatedAt: now, syncedAt: now };
    for (const k of crmOnly) if (prev[k] !== undefined) out[k] = prev[k];
    return out;
  }
  let nextClientNum = existing.clients.reduce((m, c) => Math.max(m, c.num || 0), 0);

  const clients: Client[] = jc.filter((c) => !gone.has(jid("c_", c.id))).map((c) => {
    const id = jid("c_", c.id);
    const prev = prevClients.get(id);
    const parts = c.name.split(/\s+/);
    const isCompany = !!c.company && c.company === c.name;
    const properties: Property[] = c.addresses.map((a, k) => ({ id: prev?.properties[k]?.id || `pr_${jid("", c.id + a).slice(0, 10)}`, ...parseAddress(a) }));
    return merge(prev, {
      id, num: prev?.num || ++nextClientNum, firstName: isCompany ? undefined : parts.slice(0, -1).join(" ") || parts[0], lastName: isCompany ? undefined : parts.length > 1 ? parts[parts.length - 1] : undefined,
      companyName: c.company, useCompany: isCompany, email: c.emails[0], email2: c.emails[1], phone: c.phones[0], phone2: c.phones[1],
      properties, tags: c.tags, notes: c.notes.map((x) => x.text).join("\n\n").slice(0, 8000) || undefined,
      hubToken: prev?.hubToken || newToken(), importedFrom: `jobber:${c.id}`, source: prev?.source, createdAt: c.createdAt || now, updatedAt: c.updatedAt || now,
    } as Client, ["bin", "starred", "refCode", "referredBy", "referredVia", "referredAt", "remindersOff", "askReview", "contacts", "paymentTerms", "custom", "billing", "archived", "title"]);
  });
  const cid = (jobberClientId?: string) => (jobberClientId ? jid("c_", jobberClientId) : "");
  const propFor = (clientId: string, address?: string) => {
    const c = clients.find((x) => x.id === clientId);
    if (!c) return undefined;
    const street = address?.split(",")[0]?.trim().toLowerCase();
    return (street && c.properties.find((p) => (p.street1 || "").toLowerCase() === street)?.id) || c.properties[0]?.id;
  };
  const known = new Set(clients.map((c) => c.id));

  const prevQ = new Map(existing.quotes.map((x) => [x.id, x]));
  const prevJ = new Map(existing.jobs.map((x) => [x.id, x]));
  const prevI = new Map(existing.invoices.map((x) => [x.id, x]));
  const quotes: Quote[] = jq.filter((q) => known.has(cid(q.clientId)) && !gone.has(jid("q_", q.id))).map((q) => {
    const items = linesFrom(q.lines);
    const sub = q.subtotal ?? sum(items.map((l) => l.qty * l.unitPrice));
    const tx = taxFor(sub, q.total, settings);
    return merge(prevQ.get(jid("q_", q.id)), {
      id: jid("q_", q.id), num: Number(q.num) || 0, clientId: cid(q.clientId), propertyId: propFor(cid(q.clientId), q.address), title: (q.title || "Quote").trim(), items, ...tx,
      status: QSTATUS[String(q.status || "").toLowerCase()] ?? "sent", notes: q.notes.map((x) => x.text).join("\n\n") || undefined, importedFrom: `jobber:${q.id}`, createdAt: q.createdAt || now, updatedAt: now,
    } as Quote, ["intro", "introImage", "contract", "images", "templateId", "allowCard", "allowAch", "custom", "salespersonId", "deposit", "message", "sentAt", "viewedAt", "approvedAt", "approvedBy", "changesNote", "expiresAt", "linkCode", "requestId"]);
  });
  const quoteIds = new Set(quotes.map((q) => q.id));

  const jobs: Job[] = jj.filter((j) => known.has(cid(j.clientId)) && !gone.has(jid("j_", j.id))).map((j) => {
    const items = linesFrom(j.lines);
    const st = String(j.status || "").toLowerCase();
    const closed = !!j.completedAt || ["completed", "requires_invoicing"].includes(st);
    const quoteId = j.quoteId ? jid("q_", j.quoteId) : undefined;
    const q = quoteId ? quotes.find((x) => x.id === quoteId) : undefined;
    return merge(prevJ.get(jid("j_", j.id)), {
      id: jid("j_", j.id), num: Number(j.num) || 0, clientId: cid(j.clientId), propertyId: propFor(cid(j.clientId), j.address), quoteId: quoteId && quoteIds.has(quoteId) ? quoteId : undefined,
      title: (j.title || "Job").trim(), items, taxRateId: q?.taxRateId ?? null, discount: q?.discount, kind: "one_off", startDate: toYmd(j.startAt), assignees: [], billing: "on_close",
      status: st === "archived" ? "archived" : closed ? "closed" : "active", closedAt: j.completedAt || undefined, notes: j.notes.map((x) => x.text).join("\n\n") || undefined,
      importedFrom: `jobber:${j.id}`, createdAt: j.createdAt || now, updatedAt: now,
    } as Job, ["assignees", "salespersonId", "checklist", "checklistName", "window", "minutes", "instructions", "custom", "recurrence", "startTime", "endTime", "billing", "kind", "endDate", "requestId"]);
  });
  const jobIds = new Set(jobs.map((j) => j.id));
  for (const q of quotes) { const j = jobs.find((x) => x.quoteId === q.id); if (j) q.jobId = j.id; }

  // One visit per imported job on its start date (Jobber's own visit list stays in Jobber).
  const prevVisits = new Map(existing.visits.filter((v) => v.id.startsWith("v_")).map((v) => [v.id, v]));
  const visits: Visit[] = jobs.filter((j) => j.startDate && !gone.has(jid("v_", j.id)) && (j.importedFrom || "").startsWith("jobber:")).map((j) => {
    const id = jid("v_", j.id);
    const prev = prevVisits.get(id);
    // Moved, assigned or finished in the CRM: keep that, only fill in a completion Jobber knows about.
    if (prev) return { ...prev, completedAt: prev.completedAt || j.closedAt };
    return { id, jobId: j.id, clientId: j.clientId, title: j.title, date: j.startDate!, assignees: [], completedAt: j.closedAt, kind: "visit", createdAt: now };
  });

  const ISTATUS = (s: string): Invoice["status"] => (s === "draft" ? "draft" : s === "bad_debt" ? "bad_debt" : s === "voided" || s === "void" ? "void" : "sent");
  const invoices: Invoice[] = [];
  const payments: Payment[] = [];
  let pnum = 0;
  for (const raw of ji) {
    const clientId = cid(raw.client?.id);
    if (!known.has(clientId) || gone.has(jid("i_", raw.id))) continue;
    const items = linesFrom(rows(raw.lineItems).map((l: any) => ({ name: l.name, description: l.description, qty: n(l.quantity), unit: n(l.unitPrice), total: n(l.totalPrice), unitCost: n(l.unitCost), taxable: l.taxable })));
    const a = raw.amounts ?? {};
    const sub = n(a.subtotal) ?? sum(items.map((l) => l.qty * l.unitPrice));
    let tx = taxFor(sub, n(a.total), settings);
    if (n(a.discountAmount) && n(a.taxAmount)) {
      // Discount and tax both: take the discount as given and the rate from tax / (subtotal - discount).
      const base = sub - n(a.discountAmount)!;
      const rate = base ? Math.round((n(a.taxAmount)! / base) * 100000) / 1000 : 0;
      const t2 = taxFor(100, 100 + rate, settings);
      tx = { taxRateId: t2.taxRateId, discount: { kind: "amt", value: n(a.discountAmount)! } };
    }
    const id = jid("i_", raw.id);
    const issue = toYmd(raw.issuedDate) || toYmd(raw.createdAt);
    const inv: Invoice = {
      id, num: Number(raw.invoiceNumber) || 0, clientId, propertyId: clients.find((c) => c.id === clientId)?.properties[0]?.id,
      jobIds: rows(raw.jobs).map((j: any) => jid("j_", j.id)).filter((x: string) => jobIds.has(x)), subject: (raw.subject || "For services rendered").trim(), items, ...tx,
      issueDate: ISTATUS(String(raw.invoiceStatus || "").toLowerCase()) === "draft" ? undefined : issue, terms: "custom", dueDate: toYmd(raw.dueDate) || issue,
      status: ISTATUS(String(raw.invoiceStatus || "").toLowerCase()), message: raw.message || undefined, importedFrom: `jobber:${raw.id}`, createdAt: raw.createdAt || now, updatedAt: now,
    };
    invoices.push(merge(prevI.get(id), inv, ["custom", "visitIds", "contract", "salespersonId", "askReview", "allowCard", "allowAch", "allowPartial", "show", "sentAt", "viewedAt", "badDebtDate", "linkCode", "reviewAskedAt", "notes"]));
    const recs = rows(raw.paymentRecords);
    if (recs.length) {
      for (const p of recs) {
        const amt = n(p.amount);
        if (!amt) continue;
        payments.push({ id: jid("p_", String(p.id || raw.id + amt)), num: ++pnum, clientId, invoiceId: id, amount: r2(amt), tip: n(p.tipAmount) || undefined, method: methodOf(p.paymentType || p.paymentMethod), date: toYmd(p.entryDate || p.createdAt) || issue || toYmd(now)!, reference: p.details ? String(p.details).slice(0, 200) : "From Jobber", depositTo: "acc_undeposited", importedFrom: `jobber:${p.id}`, createdAt: now });
      }
    } else {
      const paid = n(a.paymentsTotal) ?? (n(a.total) != null && n(a.invoiceBalance) != null ? r2(n(a.total)! - n(a.invoiceBalance)!) : 0);
      if (paid && paid > 0) payments.push({ id: jid("p_", raw.id), num: ++pnum, clientId, invoiceId: id, amount: r2(paid), method: "other", date: issue || toYmd(now)!, reference: "Paid in Jobber", depositTo: "acc_undeposited", importedFrom: `jobber:${raw.id}`, createdAt: now });
    }
  }

  await saveSettings({ ...settings, onboarded: true });
  await putMany("clients", clients);
  await putMany("quotes", quotes);
  await putMany("jobs", jobs);
  await putMany("visits", visits);
  await putMany("invoices", invoices);
  // Payments: keep ones already deposited in the books as they are.
  const prevPay = new Map((await list("payments")).map((p) => [p.id, p]));
  await putMany("payments", payments.map((p) => { const old = prevPay.get(p.id); return old ? { ...p, num: old.num, depositId: old.depositId, depositTo: old.depositTo } : p; }));
  // Continue numbering after the imported records.
  const { setSeq } = await import("./db");
  const top = (xs: { num: number }[]) => xs.reduce((m, x) => Math.max(m, x.num || 0), 0);
  await setSeq("clients", Math.max(top(clients), top(await list("clients"))));
  await setSeq("quotes", top(await list("quotes")));
  await setSeq("jobs", top(await list("jobs")));
  await setSeq("invoices", top(await list("invoices")));
  await setSeq("payments", top(await list("payments")));
  return { clients: clients.length, quotes: quotes.length, jobs: jobs.length, visits: visits.length, invoices: invoices.length, payments: payments.length };
}

function methodOf(s?: string): Payment["method"] {
  const x = String(s || "").toLowerCase();
  if (/cash/.test(x)) return "cash";
  if (/cheque|check/.test(x)) return "check";
  if (/credit|card|jobber_payments|stripe/.test(x)) return "card";
  if (/ach|bank|e-?transfer|eft/.test(x)) return "bank";
  return "other";
}

/** Clients from any CSV (another CRM's export or a spreadsheet): name, email, phone, address columns. */
export async function importClientsCsv(text: string, who: string) {
  const recs = parseCsv(text.replace(/^﻿/, ""));
  if (!recs.length) throw new Error("The file has no rows.");
  const keys = Object.keys(recs[0]);
  const k = (...res: RegExp[]) => { for (const re of res) { const f = keys.find((x) => re.test(x)); if (f) return f; } return undefined; };
  const cFirst = k(/^first ?name$/i, /^first$/i), cLast = k(/^last ?name$/i, /^last$/i), cName = k(/^(display |client |full |customer )?name$/i, /name/i);
  const cCompany = k(/company|business|organization/i), cEmail = k(/e-?mail/i), cPhone = k(/phone|mobile|cell/i);
  const cStreet = k(/^(street|address|street ?1|address ?1|billing street|service street)/i), cCity = k(/city|town/i), cState = k(/^state|province|region/i), cZip = k(/zip|postal/i);
  const cTags = k(/tags?/i), cSource = k(/source|lead/i), cNotes = k(/notes?/i);
  const have = await list("clients");
  const seen = new Set(have.map((c) => (c.email || "").toLowerCase()).filter(Boolean));
  let added = 0, skipped = 0;
  for (const r of recs) {
    const email = cEmail ? r[cEmail]?.trim().toLowerCase() : "";
    if (email && seen.has(email)) { skipped++; continue; }
    let first = cFirst ? r[cFirst] : "", last = cLast ? r[cLast] : "";
    if (!first && !last && cName && r[cName]) { const p = r[cName].trim().split(/\s+/); first = p.slice(0, -1).join(" ") || p[0]; last = p.length > 1 ? p[p.length - 1] : ""; }
    const company = cCompany ? r[cCompany] : "";
    if (!first && !last && !company) { skipped++; continue; }
    const street = cStreet ? r[cStreet] : "";
    await saveRecord("clients", {
      firstName: first || undefined, lastName: last || undefined, companyName: company || undefined, useCompany: !first && !last && !!company, email: email || undefined, phone: cPhone ? r[cPhone] : undefined,
      properties: street ? [{ id: "", street1: street, city: cCity ? r[cCity] : undefined, state: cState ? r[cState] : undefined, zip: cZip ? r[cZip] : undefined }] : [],
      tags: cTags && r[cTags] ? r[cTags].split(/[,;|]/).map((x) => x.trim()).filter(Boolean) : [], source: cSource ? r[cSource] || undefined : undefined, notes: cNotes ? r[cNotes] || undefined : undefined,
    } as Partial<Client>, who);
    if (email) seen.add(email);
    added++;
  }
  return { added, skipped };
}

export { addDays };
