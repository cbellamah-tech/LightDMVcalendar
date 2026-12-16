"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download, Printer } from "lucide-react";
import { Btn, Card, call, ErrorBox, fmt$, fmtDate, Input, Loading, PageHead, Select, useBoot, Tabs } from "./ui";

/* One screen for every report: pick it, pick the dates, read it, print it or download it as a spreadsheet. */

const WORK = [
  ["revenue", "Revenue by month"], ["projected", "Projected income"], ["quotes", "Quote conversion"], ["sources", "Lead sources"], ["services", "Sales by item"],
  ["clients", "Client balances"], ["profit", "Job profitability"], ["timesheets", "Timesheets"], ["visits", "Visits"], ["aging", "Aged receivables"],
];
const BOOKS = [
  ["pl", "Profit and loss"], ["bs", "Balance sheet"], ["cashflow", "Cash in and out"], ["tb", "Trial balance"], ["gl", "General ledger"], ["ar", "A/R aging"], ["ap", "A/P aging"], ["tax", "Sales tax"], ["vendors", "Expenses by vendor"], ["income", "Income by client"],
];
const POINT_IN_TIME = new Set(["bs", "tb", "ar", "ap", "aging"]);

function presets(today: string, fyStart: number) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const ymd = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm - 1, dd)).toISOString().slice(0, 10);
  const q = Math.floor((m - 1) / 3);
  const fyY = m >= fyStart ? y : y - 1;
  return {
    "This month": [ymd(y, m, 1), ymd(y, m + 1, 0)],
    "Last month": [ymd(y, m - 1, 1), ymd(y, m, 0)],
    "This quarter": [ymd(y, q * 3 + 1, 1), ymd(y, q * 3 + 4, 0)],
    "This year": [ymd(fyY, fyStart, 1), ymd(fyY + 1, fyStart, 0)],
    "Last year": [ymd(fyY - 1, fyStart, 1), ymd(fyY, fyStart, 0)],
    "Year to date": [ymd(fyY, fyStart, 1), today],
    "Last 12 months": [ymd(y - 1, m + 1, 1), today],
  } as Record<string, [string, string]>;
}

export default function ReportsHub({ books }: { books?: boolean }) {
  const { boot } = useBoot();
  const sp = useSearchParams();
  const router = useRouter();
  const list = books ? BOOKS : WORK;
  const [name, setName] = useState(sp.get("r") || list[0][0]);
  const P = useMemo(() => presets(boot!.today, boot!.settings.fiscalYearStart), [boot]);
  const [preset, setPreset] = useState(books ? "Year to date" : "Last 12 months");
  const [from, setFrom] = useState(P[preset][0]);
  const [to, setTo] = useState(P[preset][1]);
  const [basis, setBasis] = useState(boot!.settings.basis);
  const [by, setBy] = useState("total");
  const [accountId, setAccountId] = useState(sp.get("account") || "");
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setData(null); setError("");
    const q = new URLSearchParams({ name, from, to, asOf: to, basis, by, ...(accountId ? { accountId } : {}) });
    call(`/api/crm/report?${q}`).then(setData).catch((e) => setError(e.message));
  }, [name, from, to, basis, by, accountId]);
  const pick = (k: string) => { setName(k); router.replace(`?r=${k}`); };
  return (
    <div>
      <PageHead title={books ? "Financial reports" : "Reports"} sub={books ? "From your books: every invoice, payment, bill and expense." : "How the work is going."}
        actions={<><Btn onClick={() => data && downloadCsv(data, name)}><Download size={15} /> Spreadsheet</Btn><Btn onClick={() => window.print()}><Printer size={15} /> Print</Btn></>} />
      <div className="no-print"><Tabs value={name} onChange={pick} tabs={list.map(([id, label]) => ({ id, label }))} /></div>
      <div className="no-print mb-4 flex flex-wrap items-end gap-2">
        {!POINT_IN_TIME.has(name) && <Select className="!w-44" value={preset} onValue={(v) => { setPreset(v); if (P[v]) { setFrom(P[v][0]); setTo(P[v][1]); } }} options={[...Object.keys(P), "Custom"].map((k) => ({ id: k, label: k }))} />}
        {!POINT_IN_TIME.has(name) && <Input type="date" className="!w-40" value={from} onValue={(v) => { setFrom(v); setPreset("Custom"); }} />}
        <span className="pb-2 text-[var(--crm-muted)]">{POINT_IN_TIME.has(name) ? "As of" : "to"}</span>
        <Input type="date" className="!w-40" value={to} onValue={(v) => { setTo(v); setPreset("Custom"); }} />
        {name === "pl" && <Select className="!w-36" value={basis} onValue={(v) => setBasis(v as any)} options={[{ id: "accrual", label: "Accrual" }, { id: "cash", label: "Cash basis" }]} />}
        {name === "pl" && <Select className="!w-40" value={by} onValue={setBy} options={[{ id: "total", label: "One column" }, { id: "month", label: "By month" }]} />}
        {name === "gl" && <Select className="!w-60" value={accountId} onValue={setAccountId} options={(boot!.accounts).map((a) => ({ id: a.id, label: `${a.code ?? ""} ${a.name}` }))} placeholder="All accounts" />}
      </div>
      <ErrorBox error={error} />
      {!data && !error ? <Loading /> : data && <Report data={data} />}
    </div>
  );
}

function Report({ data }: { data: any }) {
  const { boot } = useBoot();
  const company = boot!.settings.company.name;
  const head = <div className="mb-3"><div className="text-[13px] text-[var(--crm-muted)]">{company}</div><div className="text-[18px] font-extrabold text-[var(--crm-ink)]">{data.title}</div>{data.basis && <div className="text-[12px] text-[var(--crm-muted)]">{data.basis === "cash" ? "Cash basis" : "Accrual basis"}</div>}</div>;
  if (data.kind === "statement") {
    return (
      <Card>
        {head}
        {data.balanced === false && <div className="mb-3 rounded-lg bg-rose-50 p-2 text-[13px] text-rose-700">Out of balance. Check opening balances.</div>}
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            {data.cols.length > 1 && <thead><tr className="border-b border-slate-200 text-[12px] uppercase text-[var(--crm-muted)]"><th />{data.cols.map((c: string) => <th key={c} className="px-2 py-1.5 text-right">{c}</th>)}</tr></thead>}
            <tbody>
              {data.rows.map((r: any, i: number) => {
                const vals: number[] | undefined = r.amounts ?? (r.amount !== undefined ? [r.amount] : undefined);
                return (
                  <tr key={i} className={`${r.total ? "border-t border-slate-200" : ""} ${r.bold ? "font-bold" : ""}`}>
                    <td className="py-1.5" style={{ paddingLeft: (r.depth ?? 0) * 18 }}>{r.link ? <Link href={r.link} className="hover:underline">{r.label}</Link> : r.label}</td>
                    {vals ? vals.map((v, k) => <td key={k} className={`px-2 py-1.5 text-right tabular-nums ${v < 0 ? "text-rose-600" : ""}`}>{fmt$(v)}</td>) : data.cols.map((_: any, k: number) => <td key={k} />)}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    );
  }
  if (data.kind === "tb") {
    return (
      <Card>{head}
        <table className="w-full text-[14px]"><thead><tr className="border-b border-slate-200 text-[12px] uppercase text-[var(--crm-muted)]"><th className="py-1.5 text-left">Account</th><th className="text-right">Debit</th><th className="text-right">Credit</th></tr></thead>
          <tbody>{data.rows.map((r: any) => <tr key={r.id} className="border-b border-slate-50"><td className="py-1.5"><Link href={`/crm/books/accounts/${r.id}`} className="hover:underline">{r.label}</Link></td><td className="text-right tabular-nums">{r.debit ? fmt$(r.debit) : ""}</td><td className="text-right tabular-nums">{r.credit ? fmt$(r.credit) : ""}</td></tr>)}
            <tr className="border-t-2 border-slate-300 font-bold"><td className="py-2">Total</td><td className="text-right tabular-nums">{fmt$(data.debit)}</td><td className="text-right tabular-nums">{fmt$(data.credit)}</td></tr></tbody></table>
      </Card>
    );
  }
  if (data.kind === "gl") {
    return (
      <Card>{head}
        {!data.sections.length && <div className="text-[var(--crm-muted)]">No activity.</div>}
        {data.sections.map((s: any) => (
          <div key={s.account.id} className="mb-6">
            <div className="mb-1 text-[15px] font-bold"><Link href={`/crm/books/accounts/${s.account.id}`} className="hover:underline">{s.account.code} {s.account.name}</Link></div>
            <LedgerTable rows={s.rows} opening={s.opening} kinds={data.kinds} />
          </div>
        ))}
      </Card>
    );
  }
  if (data.kind === "aging") {
    const tot = (k: string) => data.rows.reduce((a: number, r: any) => a + r[k], 0);
    return (
      <Card>{head}
        <div className="overflow-x-auto"><table className="w-full text-[14px]"><thead><tr className="border-b border-slate-200 text-[12px] uppercase text-[var(--crm-muted)]"><th className="py-1.5 text-left">Name</th><th className="text-right">Current</th><th className="text-right">1–30</th><th className="text-right">31–60</th><th className="text-right">61–90</th><th className="text-right">Over 90</th><th className="text-right">Total</th></tr></thead>
          <tbody>
            {data.rows.map((r: any) => (
              <tr key={r.id} className="border-b border-slate-50 align-top">
                <td className="py-1.5"><div className="font-semibold">{r.name}</div>{r.docs.map((d: any) => <div key={d.id} className="text-[12px] text-[var(--crm-muted)]"><Link className="hover:underline" href={`${data.link}${d.id}`}>#{d.num ?? ""} due {fmtDate(d.due)} · {fmt$(d.balance)}{d.days > 0 ? ` · ${d.days} days late` : ""}</Link></div>)}</td>
                {["current", "d30", "d60", "d90", "over", "total"].map((k) => <td key={k} className={`text-right tabular-nums ${k === "total" ? "font-bold" : ""}`}>{r[k] ? fmt$(r[k]) : ""}</td>)}
              </tr>
            ))}
            <tr className="border-t-2 border-slate-300 font-bold"><td className="py-2">Total</td>{["current", "d30", "d60", "d90", "over", "total"].map((k) => <td key={k} className="text-right tabular-nums">{fmt$(tot(k))}</td>)}</tr>
          </tbody></table></div>
      </Card>
    );
  }
  if (data.kind === "tax") {
    return (
      <Card>{head}
        <table className="w-full text-[14px]"><thead><tr className="border-b border-slate-200 text-[12px] uppercase text-[var(--crm-muted)]"><th className="py-1.5 text-left">Rate</th><th className="text-right">Invoices</th><th className="text-right">Taxable sales</th><th className="text-right">Non-taxable</th><th className="text-right">Tax collected</th></tr></thead>
          <tbody>{data.rows.map((r: any) => <tr key={r.name} className="border-b border-slate-50"><td className="py-1.5">{r.name}{r.rate ? ` (${r.rate}%)` : ""}</td><td className="text-right">{r.invoices}</td><td className="text-right tabular-nums">{fmt$(r.taxable)}</td><td className="text-right tabular-nums">{fmt$(r.nonTaxable)}</td><td className="text-right tabular-nums">{fmt$(r.tax)}</td></tr>)}</tbody></table>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <Box label="Collected in the period" value={fmt$(data.collected)} /><Box label="Paid to the state in the period" value={fmt$(data.paid)} /><Box label="Still owed (all time)" value={fmt$(data.owed)} strong />
        </div>
        <div className="mt-3 text-[13px] text-[var(--crm-muted)]">Record a payment to the state under Journal and transfers &gt; Sales tax payment.</div>
      </Card>
    );
  }
  if (data.kind === "party") {
    return <Card>{head}<SimpleTable columns={[["name", "Name"], ["amount", "Amount", "money"]]} rows={data.rows} total={{ name: "Total", amount: data.rows.reduce((a: number, r: any) => a + r.amount, 0) }} /></Card>;
  }
  if (data.kind === "cashflow") {
    return (
      <Card>{head}
        <div className="mb-3 text-[14px] text-[var(--crm-text)]">Cash at the start: <b>{fmt$(data.opening)}</b> · at the end: <b>{fmt$(data.closing)}</b></div>
        <Bars rows={data.rows} a="in" b="out" />
        <SimpleTable columns={[["label", "Month"], ["in", "Money in", "money"], ["out", "Money out", "money"], ["net", "Net", "money"]]} rows={data.rows} />
      </Card>
    );
  }
  if (data.kind === "table") {
    return (
      <Card>{head}
        {data.note && <div className="mb-3 text-[14px] text-[var(--crm-text)]">{data.note}</div>}
        {data.cards && <div className="mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-6">{data.cards.map(([l, v]: any) => <Box key={l} label={l} value={v} />)}</div>}
        {data.chart && data.rows.length > 0 && <Bars rows={data.rows} a={data.chart.series[0]} b={data.chart.series[1]} x={data.chart.x} />}
        <SimpleTable columns={data.columns} rows={data.rows} total={data.totals} link={data.link} />
      </Card>
    );
  }
  return <pre className="text-[12px]">{JSON.stringify(data, null, 2)}</pre>;
}

export function LedgerTable({ rows, opening, kinds }: { rows: any[]; opening: number; kinds: Record<string, string> }) {
  const href = (r: any) => r.kind === "invoice" || r.kind === "baddebt" ? `/crm/invoices/${r.docId}` : r.kind === "payment" || r.kind === "applied" ? (r.clientId ? `/crm/clients/${r.clientId}` : "/crm/payments") : r.kind === "bill" ? `/crm/books/bills?open=${r.docId}` : r.kind === "billpay" ? "/crm/books/bills" : r.kind === "expense" ? `/crm/books/expenses?open=${r.docId}` : "/crm/books/journal";
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[14px]">
        <thead><tr className="border-b border-slate-200 text-[11.5px] uppercase text-[var(--crm-muted)]"><th className="py-1 text-left">Date</th><th className="text-left">Type</th><th className="text-left">Name</th><th className="text-left">Memo</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th></tr></thead>
        <tbody>
          <tr className="text-[var(--crm-muted)]"><td className="py-1" colSpan={6}>Starting balance</td><td className="text-right tabular-nums">{fmt$(opening)}</td></tr>
          {rows.map((r) => (
            <tr key={r.key} className="border-b border-slate-50">
              <td className="whitespace-nowrap py-1">{fmtDate(r.date)}</td>
              <td className="whitespace-nowrap"><Link href={href(r)} className="hover:underline">{kinds[r.kind] ?? r.kind}{r.num ? ` #${r.num}` : ""}</Link></td>
              <td>{r.name}</td><td className="max-w-[260px] truncate text-[var(--crm-muted)]">{r.memo}</td>
              <td className="text-right tabular-nums">{r.amount > 0 ? fmt$(r.amount) : ""}</td><td className="text-right tabular-nums">{r.amount < 0 ? fmt$(-r.amount) : ""}</td>
              <td className="text-right tabular-nums">{fmt$(r.balance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const Box = ({ label, value, strong }: { label: string; value: any; strong?: boolean }) => <div className="rounded-lg border border-slate-200 p-3"><div className="text-[12px] text-[var(--crm-muted)]">{label}</div><div className={`text-[18px] ${strong ? "font-extrabold" : "font-bold"}`}>{value}</div></div>;

function SimpleTable({ columns, rows, total, link }: { columns: any[]; rows: any[]; total?: any; link?: string }) {
  const cell = (r: any, c: any) => (c[2] === "money" ? fmt$(r[c[0]]) : r[c[0]] ?? "");
  if (!rows.length) return <div className="py-6 text-center text-[var(--crm-muted)]">Nothing in this period.</div>;
  return (
    <div className="overflow-x-auto"><table className="w-full text-[14px]">
      <thead><tr className="border-b border-slate-200 text-[12px] uppercase text-[var(--crm-muted)]">{columns.map((c: any) => <th key={c[0]} className={`py-1.5 ${c[2] ? "text-right" : "text-left"}`}>{c[1]}</th>)}</tr></thead>
      <tbody>
        {rows.map((r: any, i: number) => <tr key={r.id ?? i} className="border-b border-slate-50">{columns.map((c: any, k: number) => <td key={c[0]} className={`py-1.5 ${c[2] ? "text-right tabular-nums" : ""}`}>{k === 0 && link && r.id ? <Link className="hover:underline" href={`${link}${r.id}`}>{cell(r, c)}</Link> : cell(r, c)}</td>)}</tr>)}
        {total && <tr className="border-t-2 border-slate-300 font-bold">{columns.map((c: any) => <td key={c[0]} className={`py-2 ${c[2] ? "text-right tabular-nums" : ""}`}>{total[c[0]] != null ? (c[2] === "money" ? fmt$(total[c[0]]) : total[c[0]]) : ""}</td>)}</tr>}
      </tbody>
    </table></div>
  );
}

function Bars({ rows, a, b, x = "label" }: { rows: any[]; a: string; b?: string; x?: string }) {
  const max = Math.max(1, ...rows.flatMap((r) => [Math.abs(r[a] || 0), b ? Math.abs(r[b] || 0) : 0]));
  return (
    <div className="mb-4 flex h-40 items-end gap-1.5 overflow-x-auto border-b border-slate-200 pb-1">
      {rows.map((r, i) => (
        <div key={i} className="flex min-w-[34px] flex-1 flex-col items-center gap-1" title={`${r[x]}: ${fmt$(r[a])}${b ? ` / ${fmt$(r[b])}` : ""}`}>
          <div className="flex h-32 w-full items-end justify-center gap-0.5">
            <div className="crm-accent-bg w-1/2 max-w-[18px] rounded-t" style={{ height: `${(Math.abs(r[a] || 0) / max) * 100}%` }} />
            {b && <div className="w-1/2 max-w-[18px] rounded-t bg-slate-300" style={{ height: `${(Math.abs(r[b] || 0) / max) * 100}%` }} />}
          </div>
          <div className="whitespace-nowrap text-[10.5px] text-[var(--crm-muted)]">{String(r[x]).replace(/ \d{4}$/, "")}</div>
        </div>
      ))}
    </div>
  );
}

function downloadCsv(data: any, name: string) {
  const rows: (string | number)[][] = [];
  if (data.kind === "statement") { rows.push(["", ...data.cols]); for (const r of data.rows) rows.push([`${"  ".repeat(r.depth ?? 0)}${r.label}`, ...((r.amounts ?? (r.amount !== undefined ? [r.amount] : [])) as number[])]); }
  else if (data.kind === "tb") { rows.push(["Account", "Debit", "Credit"]); for (const r of data.rows) rows.push([r.label, r.debit, r.credit]); }
  else if (data.kind === "gl") { rows.push(["Account", "Date", "Type", "Num", "Name", "Memo", "Debit", "Credit", "Balance"]); for (const s of data.sections) for (const r of s.rows) rows.push([s.account.name, r.date, r.kind, r.num ?? "", r.name ?? "", r.memo ?? "", r.amount > 0 ? r.amount : "", r.amount < 0 ? -r.amount : "", r.balance]); }
  else if (data.kind === "aging") { rows.push(["Name", "Current", "1-30", "31-60", "61-90", "Over 90", "Total"]); for (const r of data.rows) rows.push([r.name, r.current, r.d30, r.d60, r.d90, r.over, r.total]); }
  else if (data.kind === "tax") { rows.push(["Rate", "Invoices", "Taxable", "Non-taxable", "Tax"]); for (const r of data.rows) rows.push([r.name, r.invoices, r.taxable, r.nonTaxable, r.tax]); }
  else if (data.kind === "party") { rows.push(["Name", "Amount"]); for (const r of data.rows) rows.push([r.name, r.amount]); }
  else if (data.kind === "cashflow") { rows.push(["Month", "In", "Out", "Net"]); for (const r of data.rows) rows.push([r.label, r.in, r.out, r.net]); }
  else if (data.kind === "table") { rows.push(data.columns.map((c: any) => c[1])); for (const r of data.rows) rows.push(data.columns.map((c: any) => r[c[0]] ?? "")); }
  const csv = rows.map((r) => r.map((v) => { const s = String(v ?? ""); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(",")).join("\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  a.download = `${name}.csv`;
  a.click();
}
