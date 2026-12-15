"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Btn, Card, Chips, fmt$, fmtDate, Loading, PageHead, SearchBox, Stat, StatusPill, Table, useView } from "@/components/crm/ui";

export default function InvoicesPage() {
  const { data } = useView<any[]>("invoices");
  const sp = useSearchParams();
  const [f, setF] = useState(sp.get("f") || "open");
  const [q, setQ] = useState("");
  const rows = useMemo(() => (data ?? []).filter((i) => {
    const k = i.view.key;
    const ok = f === "all" || (f === "open" ? ["draft", "awaiting", "past_due"].includes(k) : k === f);
    return ok && (!q || `${i.subject} ${i.clientName} #${i.num}`.toLowerCase().includes(q.toLowerCase()));
  }), [data, f, q]);
  if (!data) return <Loading />;
  const by = (k: string) => data.filter((i) => i.view.key === k);
  const bal = (xs: any[]) => xs.reduce((a, i) => a + i.balance, 0);
  return (
    <div>
      <PageHead title="Invoices" actions={<Btn kind="primary" href="/crm/invoices/new">New invoice</Btn>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Past due" value={fmt$(bal(by("past_due")), false)} sub={`${by("past_due").length} invoices`} href="/crm/invoices?f=past_due" tone={by("past_due").length ? "red" : undefined} />
        <Stat label="Awaiting payment" value={fmt$(bal(by("awaiting")), false)} sub={`${by("awaiting").length} invoices`} href="/crm/invoices?f=awaiting" />
        <Stat label="Drafts" value={by("draft").length} sub={fmt$(by("draft").reduce((a, i) => a + i.total, 0), false)} href="/crm/invoices?f=draft" />
        <Stat label="Aged receivables" value="Report" sub="By how late" href="/crm/reports?r=aging" />
      </div>
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
          <div className="w-full sm:w-64"><SearchBox value={q} onChange={setQ} /></div>
          <Chips value={f} onChange={setF} options={[{ id: "open", label: "Open" }, { id: "draft", label: "Draft", count: by("draft").length }, { id: "awaiting", label: "Awaiting payment", count: by("awaiting").length }, { id: "past_due", label: "Past due", count: by("past_due").length }, { id: "paid", label: "Paid" }, { id: "bad_debt", label: "Bad debt" }, { id: "void", label: "Void" }, { id: "all", label: "All" }]} />
        </div>
        <Table rows={rows} href={(i) => `/crm/invoices/${i.id}`} empty="No invoices here." columns={[
          { key: "num", label: "#", sort: (i) => i.num, render: (i) => <span className="text-slate-500">#{i.num}</span> },
          { key: "clientName", label: "Client", render: (i) => <div><div className="font-semibold text-slate-800">{i.clientName}</div><div className="text-[12.5px] text-slate-500">{i.subject}</div></div> },
          { key: "issueDate", label: "Issued", hideSm: true, render: (i) => fmtDate(i.issueDate) },
          { key: "dueDate", label: "Due", hideSm: true, render: (i) => fmtDate(i.dueDate) },
          { key: "status", label: "Status", sort: (i) => i.view.label, render: (i) => <StatusPill v={i.view} /> },
          { key: "total", label: "Total", align: "right", render: (i) => fmt$(i.total) },
          { key: "balance", label: "Balance", align: "right", render: (i) => <span className={i.balance > 0 && i.view.key !== "draft" ? "font-semibold" : "text-slate-400"}>{fmt$(i.balance)}</span> },
        ]} />
      </Card>
    </div>
  );
}
