"use client";

import Link from "next/link";
import { useState } from "react";
import { Landmark, CreditCard, PiggyBank } from "lucide-react";
import { Btn, Card, ErrorBox, fmt$, Loading, Menu, PageHead, Stat, useView } from "@/components/crm/ui";
import { DepositForm, TaxPayForm, TransferForm } from "@/components/crm/BooksForms";

export default function BooksHome() {
  const { data: d, error, reload } = useView<any>("books");
  const [dlg, setDlg] = useState("");
  if (error) return <ErrorBox error={error} />;
  if (!d) return <Loading />;
  const max = Math.max(1, ...d.months.flatMap((m: any) => [m.income, m.expenses]));
  const icon = (s: string) => (s === "card" ? CreditCard : s === "undeposited" ? PiggyBank : Landmark);
  return (
    <div>
      <PageHead title="Books" sub={`Year to date from ${d.fyStart} · ${d.basis === "cash" ? "cash" : "accrual"} basis`} actions={<>
        <Menu label="Record" items={[
          { label: "Expense", href: "/crm/books/expenses?new=1" }, { label: "Bill", href: "/crm/books/bills?new=1" },
          { label: "Make a deposit", onClick: () => setDlg("deposit") }, { label: "Transfer or card payment", onClick: () => setDlg("transfer") },
          { label: "Sales tax payment", onClick: () => setDlg("tax") }, { label: "Journal entry", href: "/crm/books/journal?new=1" },
        ]} />
        <Btn kind="primary" href="/crm/books/reports">Financial reports</Btn></>} />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Income this year" value={fmt$(d.ytd.income, false)} href="/crm/books/reports?r=pl" />
        <Stat label="Net profit this year" value={fmt$(d.ytd.net, false)} tone={d.ytd.net < 0 ? "red" : "green"} href="/crm/books/reports?r=pl" />
        <Stat label="Clients owe you" value={fmt$(d.ar.total, false)} sub={d.ar.overdue ? `${fmt$(d.ar.overdue, false)} overdue` : "Nothing overdue"} tone={d.ar.overdue ? "red" : undefined} href="/crm/books/reports?r=ar" />
        <Stat label="You owe vendors" value={fmt$(d.ap.total, false)} sub={d.ap.overdue ? `${fmt$(d.ap.overdue, false)} overdue` : "Nothing overdue"} tone={d.ap.overdue ? "amber" : undefined} href="/crm/books/bills" />
      </div>
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card title="Bank and card accounts" className="lg:col-span-1" actions={d.review ? <Link href="/crm/books/banking" className="whitespace-nowrap text-[13px] font-semibold text-amber-700 hover:underline">{d.review} to review</Link> : null}>
          <ul className="space-y-2">
            {d.banks.map((b: any) => { const I = icon(b.sub); return (
              <li key={b.id}><Link href={b.sub === "undeposited" ? "/crm/books/accounts/" + b.id : `/crm/books/banking?account=${b.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-[#EEECE7]">
                <I size={18} className="text-[var(--crm-muted)]" /><span className="flex-1 text-[14px]">{b.name}</span><b className="tabular-nums">{fmt$(b.balance)}</b></Link></li>
            ); })}
          </ul>
          {d.undeposited > 0 && <div className="mt-3 rounded-lg bg-amber-50 p-3 text-[13px] text-amber-900">{fmt$(d.undeposited)} in client payments isn&apos;t deposited yet. <button className="font-semibold underline" onClick={() => setDlg("deposit")}>Make a deposit</button></div>}
          {d.salesTax > 0 && <div className="mt-3 rounded-lg bg-slate-50 p-3 text-[13px] text-[var(--crm-text)]">Sales tax collected and not paid yet: <b>{fmt$(d.salesTax)}</b>. <button className="font-semibold underline" onClick={() => setDlg("tax")}>Record a payment</button></div>}
        </Card>
        <Card title="Income and expenses, last 6 months" className="lg:col-span-2">
          <div className="flex h-48 items-end gap-3">
            {d.months.map((m: any) => (
              <Link key={m.label} href="/crm/books/reports?r=pl" className="flex flex-1 flex-col items-center gap-1">
                <div className="flex h-40 w-full items-end justify-center gap-1">
                  <div className="crm-accent-bg w-1/3 rounded-t" style={{ height: `${(m.income / max) * 100}%` }} title={`Income ${fmt$(m.income)}`} />
                  <div className="w-1/3 rounded-t bg-slate-300" style={{ height: `${(m.expenses / max) * 100}%` }} title={`Expenses ${fmt$(m.expenses)}`} />
                </div>
                <span className="text-[12px] text-[var(--crm-muted)]">{m.label}</span>
              </Link>
            ))}
          </div>
          <div className="mt-2 flex gap-4 text-[12px] text-[var(--crm-muted)]"><span className="flex items-center gap-1"><i className="crm-accent-bg inline-block h-2.5 w-2.5 rounded-sm" />Income</span><span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-300" />Expenses</span></div>
        </Card>
      </div>
      <Card title="Where the money went this year" className="mt-5">
        {!d.topExp.length ? <div className="text-[14px] text-[var(--crm-muted)]">No expenses yet.</div> : (
          <ul className="space-y-2">{d.topExp.map((e: any) => (
            <li key={e.name} className="text-[14px]"><div className="flex justify-between"><span>{e.name}</span><b className="tabular-nums">{fmt$(e.amount)}</b></div>
              <div className="mt-1 h-1.5 rounded bg-slate-100"><div className="crm-accent-bg h-1.5 rounded" style={{ width: `${(e.amount / d.topExp[0].amount) * 100}%` }} /></div></li>
          ))}</ul>
        )}
      </Card>
      <DepositForm open={dlg === "deposit"} onClose={() => setDlg("")} onSaved={reload} />
      <TransferForm open={dlg === "transfer"} onClose={() => setDlg("")} onSaved={reload} />
      <TaxPayForm open={dlg === "tax"} owed={d.salesTax} onClose={() => setDlg("")} onSaved={reload} />
    </div>
  );
}
