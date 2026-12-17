import { loadMany } from "./db";
import { addDays, addMonths, endOfMonth, startOfMonth, today as todayYmd } from "./dates";
import { r2, sum, totals, lineTotal, lineCounts } from "./money";
import { getSettings } from "./setup";
import { clientName, invoiceMoney, jobBilling, quoteStatus } from "./status";
import {
  apAging, arAging, balanceSheet, BOOKS_LOAD, BooksData, buildLedger, byParty, profitLoss, register, salesTaxReport, trialBalance, KIND_LABEL,
} from "./ledger";

/* Every report, by name. Field-service reports read the work records; the money reports read the ledger. */

export const REPORTS = {
  work: [
    { id: "revenue", title: "Revenue by month", text: "What was invoiced and collected each month." },
    { id: "projected", title: "Projected income", text: "Booked work not yet invoiced, by month of the visit." },
    { id: "quotes", title: "Quote conversion", text: "Quotes sent, approved and converted, and the dollars." },
    { id: "sources", title: "Lead sources", text: "Where clients came from and what they spent." },
    { id: "services", title: "Sales by product or service", text: "Which line items bring in the money." },
    { id: "clients", title: "Client balances", text: "Who owes, who has credit, lifetime spend." },
    { id: "profit", title: "Job profitability", text: "Each job's revenue, costs, labor and margin." },
    { id: "timesheets", title: "Timesheets", text: "Hours by person and job, and what they cost." },
    { id: "visits", title: "Visits", text: "Visits completed and upcoming by team member." },
    { id: "aging", title: "Aged receivables", text: "Unpaid invoices by how late they are." },
  ],
  books: [
    { id: "pl", title: "Profit and loss", text: "Income, costs and profit for a period." },
    { id: "bs", title: "Balance sheet", text: "What the business owns, owes and is worth on a date." },
    { id: "cashflow", title: "Cash in and out", text: "Money into and out of the bank, by month." },
    { id: "tb", title: "Trial balance", text: "Every account's debit or credit balance." },
    { id: "gl", title: "General ledger", text: "Every transaction, account by account." },
    { id: "ar", title: "Accounts receivable aging", text: "Client balances by age." },
    { id: "ap", title: "Accounts payable aging", text: "Vendor bills by age." },
    { id: "tax", title: "Sales tax liability", text: "Tax collected, paid, and still owed." },
    { id: "vendors", title: "Expenses by vendor", text: "Where the money went." },
    { id: "income", title: "Income by client", text: "Who the money came from." },
  ],
};

export async function runReport(name: string, q: { from?: string; to?: string; asOf?: string; basis?: string; by?: string; accountId?: string }, owner: boolean) {
  const s = await getSettings();
  const t = todayYmd();
  const to = q.to || t;
  const from = q.from || `${t.slice(0, 4)}-01-01`;

  if (REPORTS.books.some((r) => r.id === name) || name === "register") {
    if (!owner) throw new Error("Only an owner can see the books.");
    const d = (await loadMany([...BOOKS_LOAD])) as unknown as BooksData;
    const basis = (q.basis === "cash" ? "cash" : q.basis === "accrual" ? "accrual" : s.basis) as "cash" | "accrual";
    const lines = buildLedger(d, s, name === "pl" ? basis : "accrual");
    switch (name) {
      case "pl": {
        const cols = q.by === "month" ? monthCols(from, to) : [{ from, to, label: "Total" }];
        return { kind: "statement", title: "Profit and loss", basis, cols: cols.map((c) => c.label), ...profitLoss(lines, d.accounts, cols) };
      }
      case "bs": {
        const asOf = q.asOf || to;
        return { kind: "statement", title: `Balance sheet as of ${asOf}`, cols: ["Total"], ...balanceSheet(lines, d.accounts, asOf, s.fiscalYearStart) };
      }
      case "tb": return { kind: "tb", title: "Trial balance", ...trialBalance(lines, d.accounts, q.asOf || to) };
      case "gl": {
        const accs = d.accounts.filter((a) => !q.accountId || a.id === q.accountId).sort((a, b) => (a.code || "").localeCompare(b.code || ""));
        const sections = accs.map((a) => ({ account: a, ...register(lines, a, from, to) })).filter((x) => x.rows.length || Math.abs(x.opening) >= 0.005);
        return { kind: "gl", title: "General ledger", sections, kinds: KIND_LABEL };
      }
      case "register": {
        const a = d.accounts.find((x) => x.id === q.accountId);
        if (!a) throw new Error("No such account");
        return { kind: "register", account: a, ...register(lines, a, q.from, q.to), kinds: KIND_LABEL };
      }
      case "ar": return { kind: "aging", title: "Accounts receivable aging", rows: arAging(d, s, q.asOf || to), link: "/crm/invoices/" };
      case "ap": return { kind: "aging", title: "Accounts payable aging", rows: apAging(d, q.asOf || to), link: "/crm/books/bills/" };
      case "tax": return { kind: "tax", title: "Sales tax liability", ...salesTaxReport(d, s, lines, from, to) };
      case "vendors": return { kind: "party", title: "Expenses by vendor", rows: byParty(lines, d.accounts, from, to, "vendor") };
      case "income": return { kind: "party", title: "Income by client", rows: byParty(lines, d.accounts, from, to, "client") };
      case "cashflow": {
        const cash = new Set(d.accounts.filter((a) => a.sub === "bank" || a.sub === "undeposited").map((a) => a.id));
        const months = monthCols(from, to);
        const rows = months.map((m) => {
          const ls = lines.filter((l) => cash.has(l.accountId) && l.date >= m.from && l.date <= m.to && l.kind !== "transfer");
          const inn = sum(ls.filter((l) => l.amount > 0).map((l) => l.amount));
          const out = -sum(ls.filter((l) => l.amount < 0).map((l) => l.amount));
          return { label: m.label, in: inn, out, net: r2(inn - out) };
        });
        const opening = sum(lines.filter((l) => cash.has(l.accountId) && l.date < from).map((l) => l.amount));
        return { kind: "cashflow", title: "Cash in and out", rows, opening, closing: r2(opening + sum(rows.map((r) => r.net))) };
      }
    }
  }

  const d = await loadMany(["clients", "quotes", "jobs", "visits", "invoices", "payments", "items", "members", "time", "expenses", "bills"]);
  const cs = new Map(d.clients.map((c) => [c.id, c]));
  switch (name) {
    case "revenue": {
      const months = monthCols(from, to);
      const rows = months.map((m) => ({
        label: m.label,
        invoiced: sum(d.invoices.filter((i) => ["sent", "bad_debt"].includes(i.status) && i.issueDate && i.issueDate >= m.from && i.issueDate <= m.to).map((i) => totals(i, s).total)),
        collected: sum(d.payments.filter((p) => p.date >= m.from && p.date <= m.to).map((p) => p.amount)),
        tips: sum(d.payments.filter((p) => p.date >= m.from && p.date <= m.to).map((p) => p.tip || 0)),
      }));
      return { kind: "table", title: "Revenue by month", columns: [["label", "Month"], ["invoiced", "Invoiced", "money"], ["collected", "Collected", "money"], ["tips", "Tips", "money"]], rows, totals: { label: "Total", invoiced: sum(rows.map((r) => r.invoiced)), collected: sum(rows.map((r) => r.collected)), tips: sum(rows.map((r) => r.tips)) }, chart: { x: "label", series: ["invoiced", "collected"] } };
    }
    case "projected": {
      const end = q.to || addMonths(t, 6);
      const byMonth = new Map<string, number>();
      for (const j of d.jobs.filter((j) => j.status === "active")) {
        const b = jobBilling(j, d.invoices, d.visits, s);
        const open = d.visits.filter((v) => v.jobId === j.id && !v.completedAt && v.date >= t && v.date <= end);
        if (!open.length) continue;
        const per = j.billing === "per_visit" ? b.total : r2(Math.max(0, b.total - b.invoiced) / open.length);
        for (const v of open) { const k = v.date.slice(0, 7); byMonth.set(k, r2((byMonth.get(k) ?? 0) + per)); }
      }
      const approved = sum(d.quotes.filter((x) => x.status === "approved").map((x) => totals(x, s).total));
      const rows = [...byMonth.entries()].sort().map(([k, v]) => ({ label: monthLabel(k), amount: v }));
      return { kind: "table", title: "Projected income", note: `Plus ${fmt$(approved)} in approved quotes not yet turned into jobs.`, columns: [["label", "Month"], ["amount", "Scheduled, not invoiced", "money"]], rows, totals: { label: "Total", amount: sum(rows.map((r) => r.amount)) }, chart: { x: "label", series: ["amount"] } };
    }
    case "quotes": {
      const qs = d.quotes.filter((x) => x.createdAt.slice(0, 10) >= from && x.createdAt.slice(0, 10) <= to);
      const sent = qs.filter((x) => x.sentAt || ["sent", "changes", "approved", "converted"].includes(x.status));
      const won = qs.filter((x) => ["approved", "converted"].includes(x.status));
      const val = (xs: typeof qs) => sum(xs.map((x) => totals(x, s).total));
      const bySales = new Map<string, { label: string; sent: number; won: number; value: number }>();
      for (const x of sent) {
        const k = x.salespersonId || "none";
        const r = bySales.get(k) ?? { label: d.members.find((m) => m.id === k)?.name || "Unassigned", sent: 0, won: 0, value: 0 };
        r.sent++;
        if (["approved", "converted"].includes(x.status)) { r.won++; r.value = r2(r.value + totals(x, s).total); }
        bySales.set(k, r);
      }
      return {
        kind: "table", title: "Quote conversion",
        cards: [["Created", qs.length], ["Sent", sent.length], ["Approved", won.length], ["Conversion", sent.length ? `${Math.round((won.length / sent.length) * 100)}%` : "0%"], ["Sent value", fmt$(val(sent))], ["Won value", fmt$(val(won))]],
        columns: [["label", "Salesperson"], ["sent", "Sent", "num"], ["won", "Won", "num"], ["value", "Won value", "money"]], rows: [...bySales.values()],
      };
    }
    case "sources": {
      const spend = new Map<string, number>();
      for (const p of d.payments) spend.set(p.clientId, r2((spend.get(p.clientId) ?? 0) + p.amount));
      const map = new Map<string, { label: string; clients: number; paying: number; revenue: number }>();
      for (const c of d.clients.filter((c) => c.createdAt.slice(0, 10) >= from && c.createdAt.slice(0, 10) <= to)) {
        const k = c.source || "Unknown";
        const r = map.get(k) ?? { label: k, clients: 0, paying: 0, revenue: 0 };
        r.clients++;
        const sp = spend.get(c.id) ?? 0;
        if (sp > 0) r.paying++;
        r.revenue = r2(r.revenue + sp);
        map.set(k, r);
      }
      const rows = [...map.values()].sort((a, b) => b.revenue - a.revenue);
      return { kind: "table", title: "Lead sources (new clients in the period)", columns: [["label", "Source"], ["clients", "New clients", "num"], ["paying", "Became paying", "num"], ["revenue", "Paid to date", "money"]], rows, chart: { x: "label", series: ["revenue"] } };
    }
    case "services": {
      const map = new Map<string, { label: string; qty: number; revenue: number; cost: number }>();
      for (const i of d.invoices.filter((i) => ["sent", "bad_debt"].includes(i.status) && i.issueDate && i.issueDate >= from && i.issueDate <= to)) {
        for (const l of i.items.filter(lineCounts)) {
          const k = (l.itemId && d.items.find((x) => x.id === l.itemId)?.name) || l.name;
          const r = map.get(k) ?? { label: k, qty: 0, revenue: 0, cost: 0 };
          r.qty = r2(r.qty + l.qty);
          r.revenue = r2(r.revenue + lineTotal(l));
          r.cost = r2(r.cost + (l.unitCost || 0) * l.qty);
          map.set(k, r);
        }
      }
      const rows = [...map.values()].sort((a, b) => b.revenue - a.revenue);
      return { kind: "table", title: "Sales by product or service (invoiced)", columns: [["label", "Item"], ["qty", "Qty", "num"], ["revenue", "Revenue", "money"], ["cost", "Cost", "money"]], rows, totals: { label: "Total", qty: sum(rows.map((r) => r.qty)), revenue: sum(rows.map((r) => r.revenue)), cost: sum(rows.map((r) => r.cost)) } };
    }
    case "clients": {
      const rows = d.clients.map((c) => {
        const inv = d.invoices.filter((i) => i.clientId === c.id && i.status === "sent");
        const owed = sum(inv.map((i) => invoiceMoney(i, d.payments, s).balance));
        const credit = sum(d.payments.filter((p) => p.clientId === c.id && !p.invoiceId).map((p) => p.amount));
        const lifetime = sum(d.payments.filter((p) => p.clientId === c.id).map((p) => p.amount));
        return { id: c.id, label: clientName(c), owed, credit, balance: r2(owed - credit), lifetime };
      }).filter((r) => r.owed || r.credit || r.lifetime).sort((a, b) => b.balance - a.balance);
      return { kind: "table", title: "Client balances", link: "/crm/clients/", columns: [["label", "Client"], ["owed", "Owed on invoices", "money"], ["credit", "Deposits / credit", "money"], ["balance", "Balance", "money"], ["lifetime", "Lifetime paid", "money"]], rows, totals: { label: "Total", owed: sum(rows.map((r) => r.owed)), credit: sum(rows.map((r) => r.credit)), balance: sum(rows.map((r) => r.balance)), lifetime: sum(rows.map((r) => r.lifetime)) } };
    }
    case "profit": {
      const rate = new Map(d.members.map((m) => [m.id, m.costRate ?? 0]));
      const rows = d.jobs.filter((j) => (j.closedAt || j.startDate || j.createdAt).slice(0, 10) >= from && (j.closedAt || j.startDate || j.createdAt).slice(0, 10) <= to).map((j) => {
        const invs = d.invoices.filter((i) => i.jobIds?.includes(j.id) && ["sent", "bad_debt"].includes(i.status));
        const tt = totals(j, s);
        const revenue = invs.length ? sum(invs.map((i) => { const x = totals(i, s); return x.subtotal - x.discount; })) : r2(tt.subtotal - tt.discount);
        const labor = r2(sum(d.time.filter((x) => x.jobId === j.id).map((x) => (x.minutes / 60) * (rate.get(x.memberId) ?? 0))));
        const exp = owner ? sum([...d.expenses.filter((e) => !e.void).flatMap((e) => e.lines.filter((l) => l.jobId === j.id).map((l) => l.amount)), ...d.bills.filter((b) => !b.void).flatMap((b) => b.lines.filter((l) => l.jobId === j.id).map((l) => l.amount))]) : 0;
        const cost = r2(tt.cost + labor + exp);
        return { id: j.id, label: `#${j.num} ${j.title}`, client: clientName(cs.get(j.clientId)), revenue, lineCost: tt.cost, labor, expenses: exp, profit: r2(revenue - cost), margin: revenue ? `${Math.round(((revenue - cost) / revenue) * 100)}%` : "" };
      }).sort((a, b) => b.revenue - a.revenue);
      return { kind: "table", title: "Job profitability", link: "/crm/jobs/", columns: [["label", "Job"], ["client", "Client"], ["revenue", "Revenue", "money"], ["lineCost", "Item cost", "money"], ["labor", "Labor", "money"], ["expenses", "Expenses", "money"], ["profit", "Profit", "money"], ["margin", "Margin"]], rows, totals: { label: "Total", revenue: sum(rows.map((r) => r.revenue)), lineCost: sum(rows.map((r) => r.lineCost)), labor: sum(rows.map((r) => r.labor)), expenses: sum(rows.map((r) => r.expenses)), profit: sum(rows.map((r) => r.profit)) } };
    }
    case "timesheets": {
      const map = new Map<string, { label: string; hours: number; cost: number; entries: number }>();
      for (const x of d.time.filter((x) => x.date >= from && x.date <= to)) {
        const m = d.members.find((m) => m.id === x.memberId);
        const r = map.get(x.memberId) ?? { label: m?.name || "Someone", hours: 0, cost: 0, entries: 0 };
        r.hours = r2(r.hours + x.minutes / 60);
        r.cost = r2(r.cost + (x.minutes / 60) * (m?.costRate ?? 0));
        r.entries++;
        map.set(x.memberId, r);
      }
      const rows = [...map.values()];
      return { kind: "table", title: "Timesheets", columns: [["label", "Person"], ["entries", "Entries", "num"], ["hours", "Hours", "num"], ["cost", "Labor cost", "money"]], rows, totals: { label: "Total", entries: sum(rows.map((r) => r.entries)), hours: sum(rows.map((r) => r.hours)), cost: sum(rows.map((r) => r.cost)) } };
    }
    case "visits": {
      const vs = d.visits.filter((v) => v.date >= from && v.date <= to);
      const rows = [...d.members, { id: "", name: "Unassigned" } as any].map((m) => {
        const mine = vs.filter((v) => (m.id ? v.assignees.includes(m.id) : !v.assignees.length));
        return { label: m.name, total: mine.length, done: mine.filter((v) => v.completedAt).length, late: mine.filter((v) => !v.completedAt && v.date < t).length, upcoming: mine.filter((v) => !v.completedAt && v.date >= t).length };
      }).filter((r) => r.total);
      return { kind: "table", title: "Visits", columns: [["label", "Team member"], ["total", "Visits", "num"], ["done", "Completed", "num"], ["late", "Late", "num"], ["upcoming", "Upcoming", "num"]], rows };
    }
    case "aging": {
      const bd = { ...(await loadMany([...BOOKS_LOAD])) } as unknown as BooksData;
      return { kind: "aging", title: "Aged receivables", rows: arAging(bd, s, q.asOf || t), link: "/crm/invoices/" };
    }
  }
  throw new Error("Unknown report");
}

function monthLabel(ym: string) {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { timeZone: "UTC", month: "short", year: "numeric" });
}
const fmt$ = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 0 })}`;

export function monthCols(from: string, to: string) {
  const out: { from: string; to: string; label: string }[] = [];
  let m = startOfMonth(from);
  for (let i = 0; i < 60 && m <= to; i++) {
    const e = endOfMonth(m);
    out.push({ from: m < from ? from : m, to: e > to ? to : e, label: monthLabel(m.slice(0, 7)) });
    m = addDays(e, 1);
  }
  return out;
}

export { quoteStatus };
