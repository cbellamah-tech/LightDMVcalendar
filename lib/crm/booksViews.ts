import { loadMany, list } from "./db";
import { today } from "./dates";
import { r2, sum } from "./money";
import { getSettings } from "./setup";
import { BOOKS_LOAD, BooksData, balances, buildLedger, netIncome, arAging, apAging } from "./ledger";
import { fiscalYearStart, addMonths, startOfMonth, endOfMonth } from "./dates";
import { billsView } from "./views";
import { clearedKeys } from "./bank";
import { clientName } from "./status";

/* The books' own pages: the overview, the chart of accounts with balances, banking, vendors, expenses. */

async function ledgerNow() {
  const s = await getSettings();
  const d = (await loadMany([...BOOKS_LOAD])) as unknown as BooksData;
  return { s, d, lines: buildLedger(d, s) };
}

export async function accountsView() {
  const { d, lines } = await ledgerNow();
  const bal = balances(lines, d.accounts, { to: today() });
  const tx = (await list("banktxns"));
  return d.accounts.map((a) => ({ ...a, balance: bal.get(a.id) ?? 0, toReview: tx.filter((x) => x.accountId === a.id && x.status === "review").length }))
    .sort((a, b) => (a.code || "").localeCompare(b.code || "") || a.name.localeCompare(b.name));
}

export async function booksHome() {
  const { s, d, lines } = await ledgerNow();
  const t = today();
  const fy = fiscalYearStart(t, s.fiscalYearStart);
  const bal = balances(lines, d.accounts, { to: t });
  const banks = d.accounts.filter((a) => a.sub === "bank" || a.sub === "card" || a.sub === "undeposited").map((a) => ({ id: a.id, name: a.name, sub: a.sub, balance: bal.get(a.id) ?? 0 }));
  const months = [];
  for (let i = 5; i >= 0; i--) {
    const m = startOfMonth(addMonths(t, -i));
    const e = endOfMonth(m);
    const b = balances(lines, d.accounts, { from: m, to: e > t ? t : e });
    let inc = 0, exp = 0;
    for (const a of d.accounts) { if (a.type === "income") inc += b.get(a.id) ?? 0; if (a.type === "expense") exp += b.get(a.id) ?? 0; }
    months.push({ label: new Date(m + "T00:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "short" }), income: r2(inc), expenses: r2(exp) });
  }
  const ytdB = balances(lines, d.accounts, { from: fy, to: t });
  const topExp = d.accounts.filter((a) => a.type === "expense").map((a) => ({ name: a.name, amount: ytdB.get(a.id) ?? 0 })).filter((x) => x.amount > 0).sort((a, b) => b.amount - a.amount).slice(0, 6);
  const ar = arAging(d, s, t);
  const ap = apAging(d, t);
  const review = (await list("banktxns")).filter((x) => x.status === "review").length;
  return {
    banks, months, topExp, fyStart: fy,
    ytd: { income: sum(d.accounts.filter((a) => a.type === "income").map((a) => ytdB.get(a.id) ?? 0)), net: netIncome(lines, d.accounts, fy, t) },
    ar: { total: sum(ar.map((r) => r.total)), overdue: sum(ar.map((r) => r2(r.d30 + r.d60 + r.d90 + r.over))) },
    ap: { total: sum(ap.map((r) => r.total)), overdue: sum(ap.map((r) => r2(r.d30 + r.d60 + r.d90 + r.over))) },
    salesTax: bal.get("acc_sales_tax") ?? 0,
    undeposited: bal.get("acc_undeposited") ?? 0,
    review,
    basis: s.basis,
  };
}

export async function bankingView(accountId: string) {
  const { d, lines } = await ledgerNow();
  const a = d.accounts.find((x) => x.id === accountId);
  if (!a) return null;
  const txns = (await list("banktxns")).filter((x) => x.accountId === accountId).sort((x, y) => y.date.localeCompare(x.date));
  const bookBal = balances(lines, d.accounts, { to: today() }).get(accountId) ?? 0;
  const recs = (await list("recs")).filter((r) => r.accountId === accountId).sort((x, y) => y.statementDate.localeCompare(x.statementDate));
  const bankBalance = txns.length ? r2(sum(txns.map((x) => x.amount))) : null;
  return { account: a, txns, bookBalance: bookBal, recs, bankBalance, cleared: (await clearedKeys(accountId)).size };
}

/** Payments still sitting in Undeposited funds, for the Make a deposit screen. */
export async function undepositedView() {
  const d = await loadMany(["payments", "clients"]);
  const s = await getSettings();
  return d.payments.filter((p) => !p.depositId && (p.depositTo || s.depositAccountId) === "acc_undeposited").map((p) => ({ ...p, clientName: clientName(d.clients.find((c) => c.id === p.clientId)) })).sort((a, b) => a.date.localeCompare(b.date));
}

export async function vendorsView() {
  const d = await loadMany(["vendors", "bills", "billpays", "expenses"]);
  const bills = await billsView();
  const t = today();
  const yStart = `${t.slice(0, 4)}-01-01`;
  return d.vendors.map((v) => ({
    ...v,
    open: r2(sum(bills.filter((b) => b.vendorId === v.id && !b.void).map((b) => b.balance))),
    ytd: r2(sum(d.expenses.filter((e) => e.vendorId === v.id && !e.void && e.date >= yStart).flatMap((e) => e.lines.map((l) => l.amount))) + sum(d.billpays.filter((p) => p.vendorId === v.id && p.date >= yStart).map((p) => p.amount))),
  })).sort((a, b) => a.name.localeCompare(b.name));
}

export async function expensesView() {
  const d = await loadMany(["expenses", "vendors", "accounts", "jobs"]);
  const vs = new Map(d.vendors.map((v) => [v.id, v.name]));
  const as = new Map(d.accounts.map((a) => [a.id, a.name]));
  return d.expenses.map((e) => ({ ...e, vendorName: (e.vendorId && vs.get(e.vendorId)) || e.payee || "", paidFrom: as.get(e.accountId) || "", category: e.lines.length > 1 ? "Split" : as.get(e.lines[0]?.accountId) || "", total: sum(e.lines.map((l) => l.amount)) }))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export async function journalView() {
  const d = await loadMany(["journals", "transfers", "deposits", "taxpays", "accounts"]);
  const as = new Map(d.accounts.map((a) => [a.id, a.name]));
  return {
    journals: d.journals.sort((a, b) => b.date.localeCompare(a.date)).map((j) => ({ ...j, total: sum(j.lines.map((l) => l.debit)), names: [...new Set(j.lines.map((l) => as.get(l.accountId)))].join(", ") })),
    transfers: d.transfers.sort((a, b) => b.date.localeCompare(a.date)).map((x) => ({ ...x, fromName: as.get(x.fromId), toName: as.get(x.toId) })),
    deposits: d.deposits.sort((a, b) => b.date.localeCompare(a.date)).map((x) => ({ ...x, accountName: as.get(x.accountId) })),
    taxpays: d.taxpays.sort((a, b) => b.date.localeCompare(a.date)).map((x) => ({ ...x, accountName: as.get(x.accountId) })),
  };
}

/** Money that went out with no receipt yet (last 60 days): bank lines (imported statements, or a bank feed later)
    and expenses. Home shows these as "Snap a receipt". Payroll, transfers and lines marked "no receipt" are left out. */
const NO_RECEIPT = /\b(transfer|xfer|service fee|monthly fee|maintenance fee|interest|autopay|payment[- ]thank|online payment|loan payment|atm)\b/i;
export async function receiptsNeeded() {
  const t = today();
  const from = (await import("./dates")).addDays(t, -60);
  const d = await loadMany(["banktxns", "expenses", "vendors", "accounts"]);
  const exp = new Map(d.expenses.map((e) => [e.id, e]));
  const linked = new Set<string>();
  const rows: { kind: "txn" | "expense"; id: string; date: string; payee: string; amount: number; account?: string }[] = [];
  for (const x of d.banktxns) {
    if (x.amount >= 0 || x.date < from || x.status === "excluded" || x.noReceipt || x.receiptUrl || NO_RECEIPT.test(x.description)) continue;
    const ln = x.link ?? (x.status === "review" ? x.suggestion?.match : undefined);
    const e = ln?.kind === "expense" ? exp.get(ln.id) : undefined;
    if (e) linked.add(e.id);
    if (e?.receiptUrl || e?.noReceipt || (ln && ln.kind !== "expense")) continue;
    rows.push({ kind: "txn", id: x.id, date: x.date, payee: x.description, amount: -x.amount, account: d.accounts.find((a) => a.id === x.accountId)?.name });
  }
  for (const e of d.expenses) {
    if (linked.has(e.id) || e.date < from || e.receiptUrl || e.noReceipt || e.method === "Payroll") continue;
    const amount = r2(sum(e.lines.map((l) => l.amount)));
    if (amount <= 0) continue;
    rows.push({ kind: "expense", id: e.id, date: e.date, payee: e.payee || d.vendors.find((v) => v.id === e.vendorId)?.name || e.memo || "Expense", amount, account: d.accounts.find((a) => a.id === e.accountId)?.name });
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 100);
}
