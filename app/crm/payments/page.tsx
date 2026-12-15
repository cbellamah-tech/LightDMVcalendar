"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Btn, Card, Chips, delRec, doAct, fmt$, fmtDate, Loading, Menu, PageHead, run, SearchBox, Stat, Table, useView } from "@/components/crm/ui";
import { PaymentDialog } from "@/components/crm/editors";

const METHOD: Record<string, string> = { card: "Card", cash: "Cash", check: "Check", bank: "Bank transfer", ach: "ACH", online: "Online", other: "Other" };

export default function PaymentsPage() {
  const { data, reload } = useView<any[]>("payments");
  const sp = useSearchParams();
  const [open, setOpen] = useState(false);
  useEffect(() => { if (sp.get("new")) setOpen(true); }, [sp]);
  const [q, setQ] = useState("");
  const [f, setF] = useState("all");
  const rows = useMemo(() => (data ?? []).filter((p) => (f === "all" || (f === "deposits" ? !p.invoiceId : f === "refunds" ? p.amount < 0 : p.method === f)) && (!q || `${p.clientName} ${p.reference ?? ""} ${p.invoiceNum ?? ""}`.toLowerCase().includes(q.toLowerCase()))), [data, q, f]);
  if (!data) return <Loading />;
  const month = new Date().toISOString().slice(0, 7);
  const thisMonth = data.filter((p) => p.date.slice(0, 7) === month);
  return (
    <div>
      <PageHead title="Payments" actions={<Btn kind="primary" onClick={() => setOpen(true)}>Record a payment</Btn>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Collected this month" value={fmt$(thisMonth.reduce((a, p) => a + p.amount, 0), false)} sub={`${thisMonth.length} payments`} tone="green" />
        <Stat label="Tips this month" value={fmt$(thisMonth.reduce((a, p) => a + (p.tip || 0), 0), false)} />
        <Stat label="Unapplied deposits" value={fmt$(data.filter((p) => !p.invoiceId).reduce((a, p) => a + p.amount, 0), false)} sub="Taken before an invoice" />
      </div>
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
          <div className="w-full sm:w-64"><SearchBox value={q} onChange={setQ} /></div>
          <Chips value={f} onChange={setF} options={[{ id: "all", label: "All" }, { id: "deposits", label: "Deposits" }, { id: "card", label: "Card" }, { id: "check", label: "Check" }, { id: "cash", label: "Cash" }, { id: "bank", label: "Bank" }, { id: "refunds", label: "Refunds" }]} />
        </div>
        <Table rows={rows} initialSort={{ key: "date", dir: -1 }} empty="No payments yet." columns={[
          { key: "date", label: "Date", render: (p) => fmtDate(p.date) },
          { key: "clientName", label: "Client", render: (p) => <a className="font-semibold text-slate-800 hover:underline" href={`/crm/clients/${p.clientId}`}>{p.clientName}</a> },
          { key: "for", label: "For", render: (p) => (p.invoiceId ? <a className="crm-accent-text hover:underline" href={`/crm/invoices/${p.invoiceId}`}>Invoice #{p.invoiceNum}</a> : p.quoteId ? <a className="hover:underline" href={`/crm/quotes/${p.quoteId}`}>Deposit</a> : "Credit") },
          { key: "method", label: "Method", render: (p) => <span>{METHOD[p.method] ?? p.method}{p.reference && <span className="block text-[12px] text-slate-400">{p.reference}</span>}</span> },
          { key: "depositName", label: "Deposited to", hideSm: true, render: (p) => <span className="text-[13px] text-slate-500">{p.depositId ? "In a bank deposit" : p.depositName}</span> },
          { key: "tip", label: "Tip", align: "right", hideSm: true, render: (p) => (p.tip ? fmt$(p.tip) : "") },
          { key: "amount", label: "Amount", align: "right", render: (p) => <span className={p.amount < 0 ? "text-rose-600" : "font-semibold"}>{fmt$(p.amount)}</span> },
          { key: "x", label: "", render: (p) => <Menu label="" items={[
            p.amount > 0 && { label: "Refund", onClick: async () => { const amt = prompt("Refund how much?", String(p.amount)); if (amt) { await run(() => doAct("payment.refund", { id: p.id, amount: Number(amt) }), "Refund recorded"); reload(); } } },
            { label: "Delete", danger: true, onClick: async () => { if (confirm("Delete this payment?")) { await run(() => delRec("payments", p.id), "Deleted"); reload(); } } },
          ]} /> },
        ]} />
      </Card>
      <PaymentDialog open={open} onClose={() => setOpen(false)} onSaved={reload} preset={{}} />
    </div>
  );
}
