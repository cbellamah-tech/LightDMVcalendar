import { r2, sum, totals, lineTotal, lineCounts } from "./money";
import { addDays, fiscalYearStart, today as todayYmd } from "./dates";
import { clientName, invoiceMoney } from "./status";
import { SYS } from "./setup";
import type {
  Account, Bill, BillPayment, Client, Deposit, Expense, Invoice, Item, JournalEntry, Payment, Payout, Settings, TaxPayment, Transfer, Vendor,
} from "./types";

/* The books are never typed twice. Every invoice, payment, bill, expense, deposit, transfer, journal entry and
   tax payment turns into balanced debit and credit lines here, and every report reads these lines. Change a
   document and the books change with it. */

export type BooksData = {
  accounts: Account[]; clients: Client[]; vendors: Vendor[]; items: Item[];
  invoices: Invoice[]; payments: Payment[]; bills: Bill[]; billpays: BillPayment[]; expenses: Expense[];
  deposits: Deposit[]; transfers: Transfer[]; journals: JournalEntry[]; taxpays: TaxPayment[]; payouts?: Payout[];
};
export const BOOKS_LOAD = ["accounts", "clients", "vendors", "items", "invoices", "payments", "bills", "billpays", "expenses", "deposits", "transfers", "journals", "taxpays", "payouts"] as const;

export type Line = {
  key: string;            // stable id for reconciliation ticks: <kind>:<docId>:<n>
  date: string;
  accountId: string;
  amount: number;         // + debit, - credit
  kind: string;           // invoice, payment, bill, billpay, expense, deposit, transfer, journal, taxpay, opening, baddebt
  docId: string;
  num?: string | number;
  name?: string;          // client, vendor or payee
  memo?: string;
  clientId?: string;
  vendorId?: string;
  jobId?: string;
};

export const KIND_LABEL: Record<string, string> = {
  invoice: "Invoice", payment: "Payment", bill: "Bill", billpay: "Bill payment", expense: "Expense", deposit: "Deposit",
  transfer: "Transfer", payout: "Payout", journal: "Journal entry", taxpay: "Sales tax payment", opening: "Opening balance", baddebt: "Bad debt write-off", applied: "Deposit applied",
};

/** Debit-positive accounts: assets and expenses. Their balance is debits minus credits; the rest the other way. */
export const debitNormal = (a: Pick<Account, "type">) => a.type === "asset" || a.type === "expense";

export function buildLedger(d: BooksData, settings: Settings, basis: "accrual" | "cash" = "accrual"): Line[] {
  const out: Line[] = [];
  const cName = new Map(d.clients.map((c) => [c.id, clientName(c)]));
  const vName = new Map(d.vendors.map((v) => [v.id, v.name]));
  const itemAcct = new Map(d.items.map((i) => [i.id, i.accountId]));
  const accts = new Set(d.accounts.map((a) => a.id));
  const acct = (id?: string, fallback: string = SYS.uncatOut) => (id && accts.has(id) ? id : fallback);
  const depositTo = (p: Payment) => acct(p.depositTo || settings.depositAccountId, SYS.undeposited);

  // Each document's lines get numbered so a reconciliation tick sticks to the same line.
  const push = (base: Omit<Line, "key" | "accountId" | "amount">, parts: [string, number, string?][]) => {
    // merge same-account parts so a document shows one line per account
    const merged = new Map<string, { amt: number; memo?: string }>();
    for (const [a, amt, memo] of parts) {
      const cur = merged.get(a) ?? { amt: 0, memo };
      cur.amt = r2(cur.amt + amt);
      merged.set(a, cur);
    }
    let n = 0;
    for (const [a, { amt, memo }] of merged) {
      if (Math.abs(amt) < 0.005) continue;
      out.push({ ...base, memo: memo ?? base.memo, key: `${base.kind}:${base.docId}:${n++}`, accountId: a, amount: amt });
    }
  };

  // Income lines of an invoice (after discount), plus tax, as credits (negative).
  const invoiceIncome = (inv: Invoice, f = 1): [string, number, string?][] => {
    const t = totals(inv, settings);
    const parts: [string, number, string?][] = [];
    for (const l of inv.items.filter(lineCounts)) parts.push([acct(l.accountId || (l.itemId && itemAcct.get(l.itemId)) || undefined, SYS.income), -r2(lineTotal(l) * f), l.name]);
    if (t.discount) parts.push([SYS.discounts, r2(t.discount * f)]);
    if (t.tax) parts.push([SYS.salesTax, -r2(t.tax * f)]);
    return parts;
  };

  // Opening balances
  for (const a of d.accounts) {
    if (!a.openingBalance) continue;
    const amt = debitNormal(a) ? a.openingBalance : -a.openingBalance;
    push({ date: a.openingDate || settings.booksStarted || "2000-01-01", kind: "opening", docId: a.id, memo: `Opening balance: ${a.name}` }, [[a.id, amt], [SYS.opening, -amt]]);
  }

  const invById = new Map(d.invoices.map((i) => [i.id, i]));
  const posted = (i?: Invoice) => !!i && (i.status === "sent" || i.status === "bad_debt") && !!i.issueDate;

  // Invoices
  for (const inv of d.invoices) {
    if (!posted(inv)) continue;
    const t = totals(inv, settings);
    const base = { date: inv.issueDate!, kind: "invoice", docId: inv.id, num: inv.num, name: cName.get(inv.clientId), clientId: inv.clientId, jobId: inv.jobIds?.[0], memo: inv.subject };
    if (basis === "accrual") push(base, [[SYS.ar, t.total], ...invoiceIncome(inv)]);
    if (inv.status === "bad_debt" && basis === "accrual") {
      const m = invoiceMoney(inv, d.payments, settings);
      if (m.balance > 0) push({ ...base, kind: "baddebt", date: inv.badDebtDate || inv.issueDate! }, [[SYS.badDebt, m.balance], [SYS.ar, -m.balance]]);
    }
  }

  // Payments from clients
  for (const p of d.payments) {
    if (p.status === "failed") continue;
    const amt = r2(p.amount);
    const tip = r2(p.tip || 0);
    const base = { date: p.date, kind: "payment", docId: p.id, num: p.num, name: cName.get(p.clientId), clientId: p.clientId, jobId: p.jobId, memo: p.reference || `Payment (${p.method})` };
    const inv = p.invoiceId ? invById.get(p.invoiceId) : undefined;
    const parts: [string, number, string?][] = [[depositTo(p), r2(amt + tip)]];
    if (tip) parts.push([SYS.tips, -tip, "Tip"]);
    // The card processor keeps its fee before paying out: it's an expense, taken out of the clearing account.
    if (p.fee) parts.push([SYS.fees, r2(p.fee), "Processing fee"], [depositTo(p), -r2(p.fee)]);
    if (basis === "cash" && inv && posted(inv)) {
      const total = totals(inv, settings).total;
      const f = total ? amt / total : 0;
      const inc = invoiceIncome(inv, f);
      // rounding: make the parts add up exactly to the payment
      const diff = r2(amt + sum(inc.map((x) => x[1])));
      if (inc.length && diff) inc[0][1] = r2(inc[0][1] - diff);
      parts.push(...inc);
      push(base, parts);
      continue;
    }
    if (inv && (!p.appliedDate || p.appliedDate <= p.date)) {
      parts.push([SYS.ar, -amt]);
      push(base, parts);
    } else if (inv) {
      parts.push([SYS.deposits, -amt]);
      push(base, parts);
      push({ ...base, kind: "applied", date: p.appliedDate!, memo: `Deposit applied to invoice #${inv.num}` }, [[SYS.deposits, amt], [SYS.ar, -amt]]);
    } else {
      parts.push([SYS.deposits, -amt]);
      push(base, parts);
    }
  }

  // Bills and bill payments
  const billById = new Map(d.bills.map((b) => [b.id, b]));
  for (const b of d.bills) {
    if (b.void || basis === "cash") continue;
    const total = sum(b.lines.map((l) => l.amount));
    push({ date: b.date, kind: "bill", docId: b.id, num: b.ref, name: vName.get(b.vendorId), vendorId: b.vendorId, memo: b.memo, jobId: b.lines.find((l) => l.jobId)?.jobId },
      [...b.lines.map((l): [string, number, string?] => [acct(l.accountId), r2(l.amount), l.description]), [SYS.ap, -total]]);
  }
  for (const p of d.billpays) {
    const b = billById.get(p.billId);
    if (!b || b.void) continue;
    const base = { date: p.date, kind: "billpay", docId: p.id, num: p.ref, name: vName.get(p.vendorId), vendorId: p.vendorId, memo: p.memo || (b.ref ? `Bill ${b.ref}` : "Bill payment") };
    if (basis === "cash") {
      const total = sum(b.lines.map((l) => l.amount));
      const f = total ? p.amount / total : 0;
      const parts: [string, number, string?][] = b.lines.map((l) => [acct(l.accountId), r2(l.amount * f), l.description]);
      const diff = r2(p.amount - sum(parts.map((x) => x[1])));
      if (parts.length && diff) parts[0][1] = r2(parts[0][1] + diff);
      push(base, [...parts, [acct(p.accountId, SYS.checking), -r2(p.amount)]]);
    } else {
      push(base, [[SYS.ap, r2(p.amount)], [acct(p.accountId, SYS.checking), -r2(p.amount)]]);
    }
  }

  // Expenses (checks, card swipes, cash)
  for (const e of d.expenses) {
    if (e.void) continue;
    const total = sum(e.lines.map((l) => l.amount));
    push({ date: e.date, kind: "expense", docId: e.id, num: e.ref, name: (e.vendorId && vName.get(e.vendorId)) || e.payee, vendorId: e.vendorId, memo: e.memo, jobId: e.lines.find((l) => l.jobId)?.jobId },
      [...e.lines.map((l): [string, number, string?] => [acct(l.accountId), r2(l.amount), l.description]), [acct(e.accountId, SYS.checking), -total]]);
  }

  // Bank deposits
  const payById = new Map(d.payments.map((p) => [p.id, p]));
  for (const dp of d.deposits) {
    const pays = dp.paymentIds.map((id) => payById.get(id)).filter(Boolean) as Payment[];
    const fromUndeposited = sum(pays.filter((p) => depositTo(p) === SYS.undeposited).map((p) => r2(p.amount + (p.tip || 0))));
    const other = sum(dp.lines.map((l) => l.amount));
    push({ date: dp.date, kind: "deposit", docId: dp.id, memo: dp.memo || "Deposit" },
      [[acct(dp.accountId, SYS.checking), r2(fromUndeposited + other)], [SYS.undeposited, -fromUndeposited], ...dp.lines.map((l): [string, number, string?] => [acct(l.accountId, SYS.uncatIn), -r2(l.amount), l.description])]);
  }

  for (const t of d.transfers) push({ date: t.date, kind: "transfer", docId: t.id, memo: t.memo || "Transfer" }, [[acct(t.toId), r2(t.amount)], [acct(t.fromId), -r2(t.amount)]]);
  for (const j of d.journals) push({ date: j.date, kind: "journal", docId: j.id, num: j.num, memo: j.memo }, j.lines.map((l) => [acct(l.accountId), r2((l.debit || 0) - (l.credit || 0)), l.description]));
  for (const t of d.taxpays) push({ date: t.date, kind: "taxpay", docId: t.id, memo: t.memo || "Sales tax payment" }, [[SYS.salesTax, r2(t.amount)], [acct(t.accountId, SYS.checking), -r2(t.amount)]]);

  // Payouts: the processor moving collected money (less fees) into the bank.
  for (const po of d.payouts ?? []) {
    if (po.status !== "paid") continue;
    push({ date: po.arrival, kind: "payout", docId: po.id, memo: "Payout from online payments" }, [[acct(po.accountId || settings.payoutAccountId, SYS.checking), r2(po.amount)], [SYS.stripe, -r2(po.amount)]]);
  }

  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.key < b.key ? -1 : 1));
  return out;
}

/** Signed balance in the account's normal direction. */
export function balances(lines: Line[], accounts: Account[], opts: { from?: string; to?: string } = {}) {
  const raw = new Map<string, number>();
  for (const l of lines) {
    if (opts.from && l.date < opts.from) continue;
    if (opts.to && l.date > opts.to) continue;
    raw.set(l.accountId, r2((raw.get(l.accountId) ?? 0) + l.amount));
  }
  const out = new Map<string, number>();
  for (const a of accounts) {
    const v = raw.get(a.id) ?? 0;
    out.set(a.id, debitNormal(a) ? v : r2(-v));
  }
  return out;
}

export type ReportRow = { id?: string; label: string; amount?: number; amounts?: number[]; depth?: number; bold?: boolean; total?: boolean; link?: string };

const SECTIONS_PL: { title: string; subs: string[]; sign: 1 | -1 }[] = [
  { title: "Income", subs: ["income"], sign: 1 },
  { title: "Cost of goods sold", subs: ["cogs"], sign: -1 },
  { title: "Expenses", subs: ["expense"], sign: -1 },
  { title: "Other income", subs: ["other_income"], sign: 1 },
  { title: "Other expenses", subs: ["other_expense"], sign: -1 },
];

/** Profit and loss for one or more date columns. */
export function profitLoss(lines: Line[], accounts: Account[], cols: { from: string; to: string; label: string }[]) {
  const per = cols.map((c) => balances(lines, accounts, c));
  const rows: ReportRow[] = [];
  const secTotals: Record<string, number[]> = {};
  for (const s of SECTIONS_PL) {
    const accs = accounts.filter((a) => s.subs.includes(a.sub)).sort((a, b) => (a.code || "").localeCompare(b.code || "") || a.name.localeCompare(b.name));
    const shown = accs.filter((a) => per.some((m) => Math.abs(m.get(a.id) ?? 0) >= 0.005));
    const tot = cols.map((_, i) => sum(shown.map((a) => per[i].get(a.id) ?? 0)));
    secTotals[s.title] = tot;
    if (!shown.length && s.title.startsWith("Other")) continue;
    rows.push({ label: s.title, bold: true });
    for (const a of shown) rows.push({ id: a.id, label: a.name, amounts: cols.map((_, i) => per[i].get(a.id) ?? 0), depth: 1, link: `/crm/books/accounts/${a.id}` });
    rows.push({ label: `Total ${s.title.toLowerCase()}`, amounts: tot, total: true });
    if (s.title === "Cost of goods sold") rows.push({ label: "Gross profit", amounts: cols.map((_, i) => r2(secTotals["Income"][i] - tot[i])), bold: true, total: true });
    if (s.title === "Expenses") rows.push({ label: "Net operating income", amounts: cols.map((_, i) => r2(secTotals["Income"][i] - secTotals["Cost of goods sold"][i] - tot[i])), bold: true, total: true });
  }
  const net = cols.map((_, i) => r2(secTotals["Income"][i] - secTotals["Cost of goods sold"][i] - secTotals["Expenses"][i] + secTotals["Other income"][i] - secTotals["Other expenses"][i]));
  rows.push({ label: "Net income", amounts: net, bold: true, total: true });
  return { rows, net, income: secTotals["Income"], expenses: cols.map((_, i) => r2(secTotals["Cost of goods sold"][i] + secTotals["Expenses"][i] + secTotals["Other expenses"][i])) };
}

/** Net income between two dates (inclusive). */
export function netIncome(lines: Line[], accounts: Account[], from: string | undefined, to: string) {
  const b = balances(lines, accounts, { from, to });
  let n = 0;
  for (const a of accounts) {
    if (a.type === "income") n += b.get(a.id) ?? 0;
    if (a.type === "expense") n -= b.get(a.id) ?? 0;
  }
  return r2(n);
}

export function balanceSheet(lines: Line[], accounts: Account[], asOf: string, fyStartMonth: number) {
  const b = balances(lines, accounts, { to: asOf });
  const fy = fiscalYearStart(asOf, fyStartMonth);
  const priorNI = netIncome(lines, accounts, undefined, addDays(fy, -1));
  const currentNI = netIncome(lines, accounts, fy, asOf);
  const rows: ReportRow[] = [];
  const group = (title: string, subsets: { label: string; subs: string[] }[], type: string) => {
    let total = 0;
    rows.push({ label: title, bold: true });
    for (const g of subsets) {
      const accs = accounts.filter((a) => a.type === type && g.subs.includes(a.sub)).sort((a, c) => (a.code || "").localeCompare(c.code || ""));
      const shown = accs.filter((a) => Math.abs(b.get(a.id) ?? 0) >= 0.005 || (a.system === "retained" && type === "equity"));
      let st = 0;
      const items: ReportRow[] = [];
      for (const a of shown) {
        let v = b.get(a.id) ?? 0;
        if (a.system === "retained") v = r2(v + priorNI);
        if (Math.abs(v) < 0.005 && a.system !== "retained") continue;
        st += v;
        items.push({ id: a.id, label: a.name, amount: v, depth: 2, link: `/crm/books/accounts/${a.id}` });
      }
      if (g.label === "Equity") { items.push({ label: "Net income", amount: currentNI, depth: 2 }); st += currentNI; }
      if (!items.length) continue;
      rows.push({ label: g.label, depth: 1, bold: true });
      rows.push(...items);
      rows.push({ label: `Total ${g.label.toLowerCase()}`, amount: r2(st), depth: 1, total: true });
      total += st;
    }
    rows.push({ label: `Total ${title.toLowerCase()}`, amount: r2(total), bold: true, total: true });
    return r2(total);
  };
  const assets = group("Assets", [
    { label: "Bank accounts", subs: ["bank", "undeposited"] },
    { label: "Accounts receivable", subs: ["ar"] },
    { label: "Other current assets", subs: ["current_asset"] },
    { label: "Fixed assets", subs: ["fixed_asset"] },
    { label: "Other assets", subs: ["other_asset"] },
  ], "asset");
  const liab = group("Liabilities", [
    { label: "Accounts payable", subs: ["ap"] },
    { label: "Credit cards", subs: ["card"] },
    { label: "Other current liabilities", subs: ["current_liability", "sales_tax"] },
    { label: "Long-term liabilities", subs: ["long_term_liability"] },
  ], "liability");
  const eq = group("Equity", [{ label: "Equity", subs: ["equity", "retained", "opening"] }], "equity");
  rows.push({ label: "Total liabilities and equity", amount: r2(liab + eq), bold: true, total: true });
  return { rows, assets, liabilities: liab, equity: eq, balanced: Math.abs(assets - liab - eq) < 0.01, netIncome: currentNI };
}

export function trialBalance(lines: Line[], accounts: Account[], asOf: string) {
  const raw = new Map<string, number>();
  for (const l of lines) if (l.date <= asOf) raw.set(l.accountId, r2((raw.get(l.accountId) ?? 0) + l.amount));
  const rows = accounts
    .filter((a) => Math.abs(raw.get(a.id) ?? 0) >= 0.005)
    .sort((a, b) => (a.code || "").localeCompare(b.code || ""))
    .map((a) => { const v = raw.get(a.id)!; return { id: a.id, label: `${a.code ? a.code + " " : ""}${a.name}`, debit: v > 0 ? v : 0, credit: v < 0 ? -v : 0 }; });
  return { rows, debit: sum(rows.map((r) => r.debit)), credit: sum(rows.map((r) => r.credit)) };
}

/** Lines for one account (or all) between dates, with the opening balance and a running balance. */
export function register(lines: Line[], account: Account, from?: string, to?: string) {
  const sign = debitNormal(account) ? 1 : -1;
  let bal = 0;
  const rows: (Line & { balance: number })[] = [];
  for (const l of lines) {
    if (l.accountId !== account.id) continue;
    if (to && l.date > to) break;
    bal = r2(bal + sign * l.amount);
    if (from && l.date < from) continue;
    rows.push({ ...l, balance: bal });
  }
  const opening = from ? r2(rows.length ? rows[0].balance - sign * rows[0].amount : bal) : 0;
  return { opening, rows, closing: bal };
}

export type AgingRow = { id: string; name: string; current: number; d30: number; d60: number; d90: number; over: number; total: number; docs: { id: string; num?: string | number; date: string; due: string; balance: number; days: number }[] };

export function bucket(rows: Map<string, AgingRow>, id: string, name: string, doc: AgingRow["docs"][number]) {
  const r = rows.get(id) ?? { id, name, current: 0, d30: 0, d60: 0, d90: 0, over: 0, total: 0, docs: [] };
  const k = doc.days <= 0 ? "current" : doc.days <= 30 ? "d30" : doc.days <= 60 ? "d60" : doc.days <= 90 ? "d90" : "over";
  r[k] = r2(r[k] + doc.balance);
  r.total = r2(r.total + doc.balance);
  r.docs.push(doc);
  rows.set(id, r);
}

export function arAging(d: BooksData, settings: Settings, asOf = todayYmd()) {
  const rows = new Map<string, AgingRow>();
  const cName = new Map(d.clients.map((c) => [c.id, clientName(c)]));
  const pays = d.payments.filter((p) => p.date <= asOf && (!p.appliedDate || p.appliedDate <= asOf));
  for (const inv of d.invoices) {
    if (inv.status !== "sent" || !inv.issueDate || inv.issueDate > asOf) continue;
    const m = invoiceMoney(inv, pays, settings);
    if (m.balance <= 0.004) continue;
    const due = inv.dueDate || inv.issueDate;
    const days = Math.round((Date.parse(asOf) - Date.parse(due)) / 86400000);
    bucket(rows, inv.clientId, cName.get(inv.clientId) || "Unknown", { id: inv.id, num: inv.num, date: inv.issueDate, due, balance: m.balance, days });
  }
  return [...rows.values()].sort((a, b) => b.total - a.total);
}

export function apAging(d: BooksData, asOf = todayYmd()) {
  const rows = new Map<string, AgingRow>();
  const vName = new Map(d.vendors.map((v) => [v.id, v.name]));
  for (const b of d.bills) {
    if (b.void || b.date > asOf) continue;
    const total = sum(b.lines.map((l) => l.amount));
    const paid = sum(d.billpays.filter((p) => p.billId === b.id && p.date <= asOf).map((p) => p.amount));
    const bal = r2(total - paid);
    if (bal <= 0.004) continue;
    const days = Math.round((Date.parse(asOf) - Date.parse(b.dueDate)) / 86400000);
    bucket(rows, b.vendorId, vName.get(b.vendorId) || "Unknown", { id: b.id, num: b.ref, date: b.date, due: b.dueDate, balance: bal, days });
  }
  return [...rows.values()].sort((a, b) => b.total - a.total);
}

/** Sales tax collected on invoices issued in the period, by rate, and what was paid to the state. */
export function salesTaxReport(d: BooksData, settings: Settings, lines: Line[], from: string, to: string) {
  const byRate = new Map<string, { name: string; rate: number; taxable: number; nonTaxable: number; tax: number; invoices: number }>();
  for (const inv of d.invoices) {
    if (!(inv.status === "sent" || inv.status === "bad_debt") || !inv.issueDate || inv.issueDate < from || inv.issueDate > to) continue;
    const t = totals(inv, settings);
    const rate = settings.taxRates.find((r) => r.id === inv.taxRateId);
    const k = rate?.id || "none";
    const row = byRate.get(k) ?? { name: rate ? `${rate.name}${rate.state ? ` (${rate.state})` : ""}` : "No tax", rate: rate?.rate ?? 0, taxable: 0, nonTaxable: 0, tax: 0, invoices: 0 };
    row.taxable = r2(row.taxable + (rate ? t.taxable : 0));
    row.nonTaxable = r2(row.nonTaxable + (t.subtotal - t.discount - (rate ? t.taxable : 0)));
    row.tax = r2(row.tax + t.tax);
    row.invoices++;
    byRate.set(k, row);
  }
  const paid = sum(d.taxpays.filter((t) => t.date >= from && t.date <= to).map((t) => t.amount));
  const owedNow = -sum(lines.filter((l) => l.accountId === SYS.salesTax && l.date <= to).map((l) => l.amount));
  const collected = sum([...byRate.values()].map((r) => r.tax));
  return { rows: [...byRate.values()], collected, paid, owed: owedNow };
}

export function byParty(lines: Line[], accounts: Account[], from: string, to: string, kind: "vendor" | "client") {
  const types = new Map(accounts.map((a) => [a.id, a]));
  const map = new Map<string, { id: string; name: string; amount: number }>();
  for (const l of lines) {
    if (l.date < from || l.date > to) continue;
    const a = types.get(l.accountId);
    if (!a) continue;
    if (kind === "vendor" && a.type !== "expense") continue;
    if (kind === "client" && a.type !== "income") continue;
    const id = (kind === "vendor" ? l.vendorId : l.clientId) || `name:${l.name || "Other"}`;
    const r = map.get(id) ?? { id, name: l.name || "Other", amount: 0 };
    r.amount = r2(r.amount + (kind === "vendor" ? l.amount : -l.amount));
    map.set(id, r);
  }
  return [...map.values()].filter((r) => Math.abs(r.amount) >= 0.005).sort((a, b) => b.amount - a.amount);
}
