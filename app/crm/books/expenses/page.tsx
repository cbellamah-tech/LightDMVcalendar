"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Btn, Chips, ErrorBox, fmt$, fmtDate, Loading, PageHead, SearchBox, Table, useView } from "@/components/crm/ui";
import { ExpenseForm } from "@/components/crm/BooksForms";

export default function Expenses() {
  const sp = useSearchParams();
  const { data, error, reload } = useView<any[]>("expenses");
  const [q, setQ] = useState("");
  const [range, setRange] = useState("all");
  const [edit, setEdit] = useState<any>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (sp.get("new")) { const job = sp.get("job"); setEdit(job ? { date: new Date().toLocaleDateString("en-CA"), accountId: "acc_checking", method: "Card", lines: [{ id: "sl_new", accountId: "", amount: 0, jobId: job }] } : null); setOpen(true); }
  }, [sp]);
  useEffect(() => { const id = sp.get("open"); if (id && data) { const e = data.find((x) => x.id === id); if (e) { setEdit(e); setOpen(true); } } }, [sp, data]);
  const rows = useMemo(() => {
    const t = new Date(); const ym = t.toLocaleDateString("en-CA").slice(0, 7); const y = ym.slice(0, 4);
    return (data ?? []).filter((e) => !e.void && (range === "all" || (range === "month" ? e.date.startsWith(ym) : e.date.startsWith(y))) && (!q || `${e.vendorName} ${e.category} ${e.memo ?? ""} ${e.total}`.toLowerCase().includes(q.toLowerCase())));
  }, [data, q, range]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const total = rows.reduce((a, e) => a + e.total, 0);
  return (
    <div>
      <PageHead title="Expenses" sub="Money spent straight from a bank account, card or cash. For bills you pay later, use Bills." actions={<Btn kind="primary" onClick={() => { setEdit(null); setOpen(true); }}>New expense</Btn>} />
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SearchBox value={q} onChange={setQ} placeholder="Search payee, category, memo" />
        <Chips value={range} onChange={setRange} options={[{ id: "month", label: "This month" }, { id: "year", label: "This year" }, { id: "all", label: "All" }]} />
        <span className="ml-auto text-[14px] text-[var(--crm-text)]">Total <b>{fmt$(total)}</b></span>
      </div>
      <Table rows={rows} onRow={(e) => { setEdit(e); setOpen(true); }} initialSort={{ key: "date", dir: -1 }} empty="No expenses yet." columns={[
        { key: "date", label: "Date", render: (e) => fmtDate(e.date, true), sort: (e) => e.date },
        { key: "payee", label: "Payee", render: (e) => e.vendorName || "—", sort: (e) => e.vendorName },
        { key: "category", label: "Category", render: (e) => e.category, sort: (e) => e.category },
        { key: "from", label: "Paid from", render: (e) => e.paidFrom, hideSm: true },
        { key: "memo", label: "Memo", render: (e) => <span className="text-[var(--crm-muted)]">{e.memo}</span>, hideSm: true },
        { key: "total", label: "Amount", align: "right", render: (e) => fmt$(e.total), sort: (e) => e.total },
      ]} />
      <ExpenseForm open={open} initial={edit ?? undefined} onClose={() => setOpen(false)} onSaved={reload} />
    </div>
  );
}
