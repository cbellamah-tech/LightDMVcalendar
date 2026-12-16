"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Btn, doAct, fmt$, fmtDate, Loading, run, SearchBox, StatusPill, Table, useBoot, useView } from "@/components/crm/ui";
import { DATE_OPTS, downloadCsv, FigureCard, FilterPill, inDate, ListBar, ListHead, MoreBtn, Overview } from "@/components/crm/jb";

const STATUS = [
  { id: "all", label: "All" }, { id: "open", label: "Open (draft, awaiting, past due)" }, { id: "draft", label: "Draft" }, { id: "awaiting", label: "Awaiting payment" },
  { id: "past_due", label: "Past due" }, { id: "paid", label: "Paid" }, { id: "bad_debt", label: "Bad debt" }, { id: "void", label: "Void" },
];

export default function InvoicesPage() {
  const { boot } = useBoot();
  const { data, reload } = useView<any[]>("invoices");
  const sp = useSearchParams();
  const router = useRouter();
  const [f, setF] = useState(sp.get("f") || "all");
  const [date, setDate] = useState("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const today = boot?.today ?? "";
  const rows = useMemo(() => (data ?? []).filter((i) => {
    const k = i.view.key;
    const ok = f === "all" ? true : f === "open" ? ["draft", "awaiting", "past_due"].includes(k) : k === f;
    return ok && inDate(date, i.issueDate || i.createdAt, today) && (!q || `${i.subject} ${i.clientName} #${i.num} ${i.num}`.toLowerCase().includes(q.toLowerCase()));
  }), [data, f, q, date, today]);
  if (!data || !boot) return <Loading />;
  const by = (k: string) => data.filter((i) => i.view.key === k);
  const issued30 = data.filter((i) => i.issueDate && inDate("30", i.issueDate, today) && !["void", "draft"].includes(i.view.key));
  const sum = (xs: any[], k = "total") => xs.reduce((a, i) => a + i[k], 0);
  const set = (v: string) => { setF(v); router.replace(`/crm/invoices?f=${v}`); };
  const sendMany = async () => { for (const id of sel) await run(() => doAct("invoice.status", { id, status: "sent" })); setSel(new Set()); reload(); };
  return (
    <div>
      <ListHead title="Invoices" actions={<>
        <Btn kind="primary" href="/crm/invoices/new">New Invoice</Btn>
        <MoreBtn items={[
          { label: "Batch create from jobs", href: "/crm/jobs?f=requires_invoicing" },
          { label: "Aged receivables report", href: "/crm/reports?r=aging" },
          { label: "Export to CSV", onClick: () => downloadCsv("invoices.csv", [["Invoice", "Client", "Subject", "Issued", "Due", "Status", "Total", "Balance"], ...rows.map((i) => [i.num, i.clientName, i.subject, i.issueDate, i.dueDate, i.view.label, i.total, i.balance])]) },
        ]} />
      </>} />
      <Overview statuses={[
        { label: "Past due", tone: "red", count: by("past_due").length, onClick: () => set("past_due") },
        { label: "Sent but not due", tone: "amber", count: by("awaiting").length, onClick: () => set("awaiting") },
        { label: "Draft", tone: "gray", count: by("draft").length, onClick: () => set("draft") },
      ]} cards={<>
        <FigureCard title="Past due" sub={`${by("past_due").length} invoices`} value={fmt$(sum(by("past_due"), "balance"))} />
        <FigureCard title="Issued" sub="Past 30 days" value={issued30.length} note={fmt$(sum(issued30), false)} />
        <FigureCard title="Average invoice" sub="Past 30 days" value={fmt$(issued30.length ? sum(issued30) / issued30.length : 0, false)} />
      </>} />
      <ListBar title={f === "all" ? "All invoices" : `${STATUS.find((s) => s.id === f)?.label} invoices`} count={rows.length}
        filters={<>
          <FilterPill label="Status" value={f} onChange={set} options={STATUS.map((s) => ({ ...s, count: ["all", "open"].includes(s.id) ? undefined : by(s.id).length }))} />
          <FilterPill label="Date" value={date} onChange={setDate} options={DATE_OPTS} />
          {sel.size > 0 && <Btn small onClick={sendMany}>Mark {sel.size} as sent</Btn>}
        </>}
        search={<SearchBox value={q} onChange={setQ} placeholder="Search invoices…" />} />
      <div className="rounded-lg border border-[var(--crm-line)]">
        <Table rows={rows} href={(i) => `/crm/invoices/${i.id}`} empty="No invoices match." initialSort={{ key: "num", dir: -1 }}
          selectable={f === "draft" ? { selected: sel, onChange: setSel } : undefined} columns={[
          { key: "clientName", label: "Client", render: (i) => <span className="font-semibold text-slate-900">{i.clientName}</span> },
          { key: "num", label: "Invoice number", sort: (i) => i.num, render: (i) => <div><div className="font-semibold">#{i.num}</div><div className="text-[13px] text-slate-500">{i.subject}</div></div> },
          { key: "dueDate", label: "Due date", hideSm: true, render: (i) => fmtDate(i.dueDate) },
          { key: "status", label: "Status", sort: (i) => i.view.label, render: (i) => <StatusPill v={i.view} /> },
          { key: "total", label: "Total", align: "right", sort: (i) => i.total, render: (i) => fmt$(i.total) },
          { key: "balance", label: "Balance", align: "right", sort: (i) => i.balance, render: (i) => <span className={i.balance > 0 && i.view.key !== "draft" ? "font-semibold" : "text-slate-400"}>{fmt$(i.balance)}</span> },
        ]} />
      </div>
    </div>
  );
}
