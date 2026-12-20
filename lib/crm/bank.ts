import { createHash } from "node:crypto";
import { parseCsv } from "../csv";
import { get, list, loadMany, meta, newId, nowIso, put, putMany, remove } from "./db";
import { daysBetween, isYmd } from "./dates";
import { r2, sum } from "./money";
import { getSettings } from "./setup";
import { buildLedger, BOOKS_LOAD, BooksData } from "./ledger";
import { SYS } from "./setup";
import type { BankTxn, BankRule, Deposit, Expense, Reconciliation, Transfer } from "./types";

/* Banking: bring in a bank or card statement (CSV from any bank), sort each line into the books with one tap,
   match lines to payments and expenses already entered, remember how a payee was sorted, and reconcile. */

const norm = (s: string) => s.toLowerCase().replace(/[0-9#*]+/g, " ").replace(/[^a-z ]+/g, " ").replace(/\s+/g, " ").trim();

function toYmd(raw: string): string | null {
  const s = raw.trim();
  if (isYmd(s.slice(0, 10))) return s.slice(0, 10);
  let m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/);
  if (m) {
    let y = Number(m[3]);
    if (y < 100) y += 2000;
    return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }
  m = s.match(/^(\d{4})(\d{2})(\d{2})$/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const d = Date.parse(s);
  return Number.isNaN(d) ? null : new Date(d).toISOString().slice(0, 10);
}

const amt = (v?: string) => {
  if (v == null) return NaN;
  let s = v.replace(/[$,\s]/g, "");
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.endsWith("-")) { neg = true; s = s.slice(0, -1); }
  if (/cr$/i.test(s)) s = s.slice(0, -2);
  if (/dr$/i.test(s)) { neg = true; s = s.slice(0, -2); }
  const n = Number(s);
  return s === "" ? NaN : neg ? -n : n;
};

/** Read any bank's CSV: finds the header row, the date, description and amount (or debit/credit) columns. */
export function parseBankCsv(text: string, flip = false): { rows: { date: string; description: string; amount: number; ref?: string }[]; columns: Record<string, string> } {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/);
  const hi = lines.findIndex((l) => /date/i.test(l) && /(amount|debit|credit|withdraw|deposit)/i.test(l));
  if (hi < 0) throw new Error("Couldn't find the header row. The file needs a Date column and an Amount (or Debit and Credit) column.");
  const recs = parseCsv(lines.slice(hi).join("\n"));
  const keys = Object.keys(recs[0] ?? {});
  const find = (...res: RegExp[]) => { for (const re of res) { const k = keys.find((x) => re.test(x)); if (k) return k; } return undefined; };
  const cDate = find(/^posted date$/i, /^posting date$/i, /^transaction date$/i, /^trans\.? date$/i, /^date$/i, /date/i);
  const cDesc = find(/^description$/i, /^payee$/i, /^name$/i, /^memo$/i, /description/i, /payee|merchant|details|narrative/i);
  const cAmt = find(/^amount$/i, /^transaction amount$/i, /amount/i);
  const cDebit = find(/^debit$/i, /debit|withdraw|payment|money out|outflow/i);
  const cCredit = find(/^credit$/i, /credit|deposit|money in|inflow/i);
  const cRef = find(/^(check|ref|reference|check number|transaction id)/i);
  const cType = find(/^(type|transaction type|credit\/debit|debit\/credit)$/i);
  if (!cDate || (!cAmt && !cDebit && !cCredit)) throw new Error("Couldn't find the date and amount columns.");
  const rows: { date: string; description: string; amount: number; ref?: string }[] = [];
  for (const r of recs) {
    const date = toYmd(r[cDate] || "");
    if (!date) continue;
    let a: number;
    if (cAmt && !Number.isNaN(amt(r[cAmt]))) {
      a = amt(r[cAmt]);
      if (cType && /debit|withdraw|sale|purchase/i.test(r[cType] || "") && a > 0) a = -a;
    } else {
      const dr = amt(r[cDebit!] ?? "");
      const cr = amt(r[cCredit!] ?? "");
      a = (Number.isNaN(cr) ? 0 : Math.abs(cr)) - (Number.isNaN(dr) ? 0 : Math.abs(dr));
    }
    if (!a || Number.isNaN(a)) continue;
    rows.push({ date, description: (cDesc ? r[cDesc] : "") || "(no description)", amount: r2(flip ? -a : a), ref: cRef ? r[cRef] || undefined : undefined });
  }
  return { rows, columns: { date: cDate, description: cDesc || "", amount: cAmt || "", debit: cDebit || "", credit: cCredit || "" } };
}

export async function importStatement(accountId: string, text: string, flip = false) {
  const acc = await get("accounts", accountId);
  if (!acc || !["bank", "card"].includes(acc.sub)) throw new Error("Pick a bank or credit card account.");
  // A card statement lists charges as positive; flip them so money out is negative.
  const parsed = parseBankCsv(text, flip);
  const existing = (await list("banktxns")).filter((t) => t.accountId === accountId);
  const seen = new Set(existing.map((t) => t.hash));
  const batch = newId("b_");
  const counts = new Map<string, number>();
  const fresh: BankTxn[] = [];
  for (const r of parsed.rows) {
    const base = `${accountId}|${r.date}|${r.amount.toFixed(2)}|${norm(r.description)}`;
    const n = (counts.get(base) ?? 0) + 1;
    counts.set(base, n);
    const hash = createHash("sha1").update(`${base}|${n}`).digest("hex").slice(0, 20);
    if (seen.has(hash)) continue;
    fresh.push({ id: newId("bt_"), accountId, date: r.date, description: r.description.slice(0, 300), amount: r.amount, ref: r.ref, status: "review", batch, hash, createdAt: nowIso() });
  }
  await suggest(fresh);
  // Lines a rule says to add on their own are added right away.
  const rules = await list("rules");
  let auto = 0;
  for (const t of fresh) {
    const rule = rules.find((r) => r.id === t.suggestion?.ruleId);
    if (rule?.autoAdd && !t.suggestion?.match) {
      await putMany("banktxns", [t]);
      await addTxn(t.id, { accountId: rule.accountId, vendorId: rule.vendorId });
      auto++;
    }
  }
  await putMany("banktxns", fresh.filter((t) => !(rules.find((r) => r.id === t.suggestion?.ruleId)?.autoAdd && !t.suggestion?.match)));
  return { added: fresh.length, skipped: parsed.rows.length - fresh.length, auto, columns: parsed.columns };
}

/** Fill in what each line probably is: a match to something already in the books, a rule, or how this payee was sorted before. */
export async function suggest(txns: BankTxn[]) {
  if (!txns.length) return;
  const d = await loadMany(["rules", "expenses", "deposits", "transfers", "billpays", "taxpays", "payments", "banktxns", "vendors", "clients"]);
  const linked = new Set(d.banktxns.filter((t) => t.link).map((t) => `${t.link!.kind}:${t.link!.id}`));
  const past = new Map<string, { accountId: string; vendorId?: string }>();
  for (const t of d.banktxns) {
    if (t.status !== "added" || !t.link) continue;
    const e = t.link.kind === "expense" ? d.expenses.find((x) => x.id === t.link!.id) : undefined;
    const dp = t.link.kind === "deposit" ? d.deposits.find((x) => x.id === t.link!.id) : undefined;
    const acc = e?.lines[0]?.accountId || dp?.lines[0]?.accountId;
    if (acc) past.set(norm(t.description), { accountId: acc, vendorId: e?.vendorId });
  }
  const near = (a: string, b: string) => Math.abs(daysBetween(a, b)) <= 6;
  for (const t of txns) {
    const out = t.amount < 0;
    const abs = Math.abs(t.amount);
    let match: { kind: string; id: string; label: string } | undefined;
    if (out) {
      const e = d.expenses.find((x) => !x.void && x.accountId === t.accountId && Math.abs(sum(x.lines.map((l) => l.amount)) - abs) < 0.005 && near(x.date, t.date) && !linked.has(`expense:${x.id}`));
      if (e) match = { kind: "expense", id: e.id, label: `Expense ${e.date}: ${e.payee || e.memo || ""}`.trim() };
      const bp = !match && d.billpays.find((x) => x.accountId === t.accountId && Math.abs(x.amount - abs) < 0.005 && near(x.date, t.date) && !linked.has(`billpay:${x.id}`));
      if (bp) match = { kind: "billpay", id: bp.id, label: `Bill payment ${bp.date}` };
      const tr = !match && d.transfers.find((x) => x.fromId === t.accountId && Math.abs(x.amount - abs) < 0.005 && near(x.date, t.date) && !linked.has(`transfer:${x.id}`));
      if (tr) match = { kind: "transfer", id: tr.id, label: `Transfer ${tr.date}` };
      const tp = !match && d.taxpays.find((x) => x.accountId === t.accountId && Math.abs(x.amount - abs) < 0.005 && near(x.date, t.date) && !linked.has(`taxpay:${x.id}`));
      if (tp) match = { kind: "taxpay", id: tp.id, label: `Sales tax payment ${tp.date}` };
    } else {
      const dp = d.deposits.find((x) => x.accountId === t.accountId && near(x.date, t.date) && !linked.has(`deposit:${x.id}`) && Math.abs(depositTotal(x, d.payments) - abs) < 0.005);
      if (dp) match = { kind: "deposit", id: dp.id, label: `Deposit ${dp.date}` };
      const tr = !match && d.transfers.find((x) => x.toId === t.accountId && Math.abs(x.amount - abs) < 0.005 && near(x.date, t.date) && !linked.has(`transfer:${x.id}`));
      if (tr) match = { kind: "transfer", id: tr.id, label: `Transfer ${tr.date}` };
      // A client payment waiting in Undeposited funds, or one recorded straight into this account.
      const p = !match && d.payments.find((x) => !x.depositId && Math.abs(r2(x.amount + (x.tip || 0)) - abs) < 0.005 && near(x.date, t.date) && !linked.has(`payment:${x.id}`) && (x.depositTo === SYS.undeposited || x.depositTo === t.accountId || !x.depositTo));
      if (p) {
        const c = d.clients.find((c) => c.id === p.clientId);
        match = { kind: "payment", id: p.id, label: `Payment #${p.num} from ${c ? [c.firstName, c.lastName].filter(Boolean).join(" ") || c.companyName : "client"} (${p.date})` };
      }
    }
    const text = t.description.toLowerCase();
    const rule = d.rules.find((r) => text.includes(r.contains.toLowerCase()) && (r.direction === "any" || (r.direction === "out") === out));
    const learned = past.get(norm(t.description));
    const vendorId = rule?.vendorId || learned?.vendorId || d.vendors.find((v) => v.name.length > 2 && (text.includes(v.name.toLowerCase()) || norm(t.description).includes(norm(v.name))))?.id;
    const vendor = vendorId ? d.vendors.find((v) => v.id === vendorId) : undefined;
    t.suggestion = { match, ruleId: rule?.id, accountId: rule?.accountId || learned?.accountId || (out ? vendor?.defaultAccountId : undefined), vendorId };
  }
}

const depositTotal = (dp: Deposit, payments: { id: string; amount: number; tip?: number }[]) =>
  r2(sum(dp.paymentIds.map((id) => { const p = payments.find((x) => x.id === id); return p ? p.amount + (p.tip || 0) : 0; })) + sum(dp.lines.map((l) => l.amount)));

/** Put a bank line into the books as a new expense, deposit or transfer. */
export async function addTxn(id: string, p: { accountId: string; vendorId?: string; memo?: string; jobId?: string; payee?: string }) {
  const t = await get("banktxns", id);
  if (!t) throw new Error("That bank line is gone.");
  if (t.status === "added" || t.status === "matched") return { ok: true };
  const cat = await get("accounts", p.accountId);
  if (!cat) throw new Error("Pick a category.");
  const abs = Math.abs(t.amount);
  let link: { kind: string; id: string };
  if (cat.sub === "bank" || cat.sub === "card") {
    const tr: Transfer = { id: newId("tr_"), date: t.date, fromId: t.amount < 0 ? t.accountId : cat.id, toId: t.amount < 0 ? cat.id : t.accountId, amount: abs, memo: p.memo || t.description, bankTxnId: t.id, createdAt: nowIso() };
    await put("transfers", tr);
    link = { kind: "transfer", id: tr.id };
  } else if (t.amount < 0) {
    const e: Expense = { id: newId("ex_"), date: t.date, vendorId: p.vendorId, payee: p.payee || t.description, accountId: t.accountId, lines: [{ id: newId("sl_"), accountId: cat.id, amount: abs, description: p.memo || t.description, jobId: p.jobId }], ref: t.ref, memo: p.memo, bankTxnId: t.id, receiptUrl: t.receiptUrl, noReceipt: t.noReceipt, createdAt: nowIso() };
    await put("expenses", e);
    link = { kind: "expense", id: e.id };
  } else {
    const dp: Deposit = { id: newId("dp_"), date: t.date, accountId: t.accountId, paymentIds: [], lines: [{ id: newId("sl_"), accountId: cat.id, amount: abs, description: p.memo || t.description }], memo: p.memo || t.description, bankTxnId: t.id, createdAt: nowIso() };
    await put("deposits", dp);
    link = { kind: "deposit", id: dp.id };
  }
  await put("banktxns", { ...t, status: "added", link });
  return { ok: true, link };
}

/** Say a bank line is something already in the books. A client payment gets deposited into this account. */
export async function matchTxn(id: string, kind: string, docId: string) {
  const t = await get("banktxns", id);
  if (!t) throw new Error("That bank line is gone.");
  let link = { kind, id: docId };
  if (kind === "payment") {
    const p = await get("payments", docId);
    if (!p) throw new Error("That payment is gone.");
    if (p.depositTo === t.accountId) {
      link = { kind: "payment", id: p.id };
    } else {
      const dp: Deposit = { id: newId("dp_"), date: t.date, accountId: t.accountId, paymentIds: [p.id], lines: [], memo: `Deposit of payment #${p.num}`, bankTxnId: t.id, createdAt: nowIso() };
      await put("deposits", dp);
      await put("payments", { ...p, depositTo: SYS.undeposited, depositId: dp.id });
      link = { kind: "deposit", id: dp.id };
    }
  }
  await put("banktxns", { ...t, status: "matched", link });
  return { ok: true };
}

export async function excludeTxn(id: string, undo = false) {
  const t = await get("banktxns", id);
  if (!t) throw new Error("That bank line is gone.");
  await put("banktxns", { ...t, status: undo ? "review" : "excluded" });
  return { ok: true };
}

/** Undo an add or a match: the line goes back to review, and anything the add created is removed. */
export async function undoTxn(id: string) {
  const t = await get("banktxns", id);
  if (!t) throw new Error("That bank line is gone.");
  if (t.link && t.status === "added") {
    const col = t.link.kind === "expense" ? "expenses" : t.link.kind === "deposit" ? "deposits" : t.link.kind === "transfer" ? "transfers" : null;
    if (col) await remove(col, t.link.id);
  }
  if (t.link && t.status === "matched" && t.link.kind === "deposit") {
    const dp = await get("deposits", t.link.id);
    if (dp?.bankTxnId === t.id && !dp.lines.length) {
      for (const pid of dp.paymentIds) { const p = await get("payments", pid); if (p) await put("payments", { ...p, depositId: undefined }); }
      await remove("deposits", dp.id);
    }
  }
  await put("banktxns", { ...t, status: "review", link: undefined });
  await suggest([t]);
  await put("banktxns", { ...t, status: "review", link: undefined });
  return { ok: true };
}

export async function refreshSuggestions(accountId?: string) {
  const txns = (await list("banktxns")).filter((t) => t.status === "review" && (!accountId || t.accountId === accountId));
  await suggest(txns);
  await putMany("banktxns", txns);
}

export async function saveRule(r: Partial<BankRule>) {
  if (!r.contains?.trim() || !r.accountId) throw new Error("A rule needs the words to look for and a category.");
  const rule: BankRule = { id: r.id || newId("ru_"), name: r.name?.trim() || r.contains.trim(), contains: r.contains.trim(), direction: r.direction || "any", accountId: r.accountId, vendorId: r.vendorId, autoAdd: !!r.autoAdd, createdAt: r.createdAt || nowIso() };
  await put("rules", rule);
  await refreshSuggestions();
  return rule;
}

/* ---------- Reconcile ---------- */

const clearedKey = (accountId: string) => `cleared:${accountId}`;

export async function reconcileState(recId: string) {
  const rec = await get("recs", recId);
  if (!rec) throw new Error("That reconciliation is gone.");
  const s = await getSettings();
  const d = (await loadMany([...BOOKS_LOAD])) as unknown as BooksData;
  const acc = d.accounts.find((a) => a.id === rec.accountId)!;
  const lines = buildLedger(d, s).filter((l) => l.accountId === rec.accountId && l.date <= rec.statementDate);
  const prior = new Set((await meta.get<string[]>(clearedKey(rec.accountId))) ?? []);
  const sign = acc.type === "asset" ? 1 : -1;
  const open = lines.filter((l) => !prior.has(l.key) || rec.cleared.includes(l.key)).map((l) => ({ ...l, signed: r2(sign * l.amount) }));
  const clearedSum = sum(open.filter((l) => rec.cleared.includes(l.key)).map((l) => l.signed));
  const clearedBalance = r2(rec.beginningBalance + clearedSum);
  return { rec, account: acc, lines: open, clearedBalance, difference: r2(rec.statementBalance - clearedBalance) };
}

export async function startReconcile(accountId: string, statementDate: string, statementBalance: number) {
  const recs = (await list("recs")).filter((r) => r.accountId === accountId);
  const open = recs.find((r) => !r.completedAt);
  if (open) return open;
  const last = recs.filter((r) => r.completedAt).sort((a, b) => b.statementDate.localeCompare(a.statementDate))[0];
  const rec: Reconciliation = { id: newId("rc_"), accountId, statementDate, statementBalance: r2(statementBalance), beginningBalance: last ? last.statementBalance : 0, cleared: [], createdAt: nowIso() };
  // Lines the bank already showed (matched or added from a statement) start ticked.
  const bankLinked = new Set((await list("banktxns")).filter((t) => t.accountId === accountId && t.link && t.date <= statementDate).map((t) => `${t.link!.kind}:${t.link!.id}`));
  await put("recs", rec);
  const st = await reconcileState(rec.id);
  rec.cleared = st.lines.filter((l) => bankLinked.has(`${l.kind}:${l.docId}`) || (l.kind === "applied" && false)).map((l) => l.key);
  await put("recs", rec);
  return rec;
}

export async function tickReconcile(recId: string, keys: string[], on: boolean) {
  const rec = await get("recs", recId);
  if (!rec || rec.completedAt) throw new Error("This reconciliation is finished.");
  const set = new Set(rec.cleared);
  for (const k of keys) on ? set.add(k) : set.delete(k);
  await put("recs", { ...rec, cleared: [...set] });
  return { ok: true };
}

export async function finishReconcile(recId: string, force = false) {
  const st = await reconcileState(recId);
  if (Math.abs(st.difference) >= 0.005 && !force) throw new Error(`The difference is ${st.difference.toFixed(2)}. It has to be 0.00 to finish.`);
  const prior = (await meta.get<string[]>(clearedKey(st.rec.accountId))) ?? [];
  await meta.set(clearedKey(st.rec.accountId), [...new Set([...prior, ...st.rec.cleared])]);
  await put("recs", { ...st.rec, completedAt: nowIso(), statementBalance: force ? st.clearedBalance : st.rec.statementBalance });
  return { ok: true };
}

export async function undoReconcile(recId: string) {
  const rec = await get("recs", recId);
  if (!rec) throw new Error("That reconciliation is gone.");
  if (rec.completedAt) {
    const prior = (await meta.get<string[]>(clearedKey(rec.accountId))) ?? [];
    const drop = new Set(rec.cleared);
    await meta.set(clearedKey(rec.accountId), prior.filter((k) => !drop.has(k)));
  }
  await remove("recs", rec.id);
  return { ok: true };
}

export async function clearedKeys(accountId: string) {
  return new Set((await meta.get<string[]>(clearedKey(accountId))) ?? []);
}
