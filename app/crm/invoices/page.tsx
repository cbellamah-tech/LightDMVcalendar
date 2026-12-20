"use client";

import { useMemo, useState } from "react";
import { BulkBar } from "@/components/crm/Bulk";
import { useRouter, useSearchParams } from "next/navigation";
import { Btn, Loading, SearchBox, StatusPill, Table, delRec, doAct, fmt$, fmtDate, run, useBoot, useView } from "@/components/crm/ui";
import { DATE_OPTS, downloadCsv, FigureCard, FilterPill, inDate, ListBar, ListHead, MoreBtn, Overview, statusSort } from "@/components/crm/jb";

const STATUS = [
  { id: "all", label: "All" }, { id: "past_due", label: "Awaiting payment: past due" }, { id: "awaiting", label: "Awaiting payment: not yet due" }, { id: "unpaid", label: "Awaiting payment: all" },
  { id: "draft", label: "Draft" }, { id: "paid", label: "Paid" }, { id: "bad_debt", label: "Bad Debt" }, { id: "void", label: "Voided" },
];
const TITLES: Record<string, string> = { past_due: "Past due", awaiting: "Sent but not due", unpaid: "Unpaid", draft: "Draft", paid: "Paid", bad_debt: "Bad debt", void: "Voided" };
const ORDER = ["past_due", "awaiting", "draft", "paid", "bad_debt", "void"];
const bySt = statusSort<any>(ORDER, (i) => i.view.key, (i) => i.dueDate || i.issueDate || i.createdAt);

export default function InvoicesPage() {
  const { boot } = useBoot();
  const { data, reload } = useView<any[]>("invoices");
  const [pick, setPick] = useState<Set<string>>(new Set());
  const sp = useSearchParams();
  const router = useRouter();
  const [f, setF] = useState(sp.get("f") || "all");
  const [date, setDate] = useState("all");
  const [q, setQ] = useState("");
  const today = boot?.today ?? "";
  const rows = useMemo(() => (data ?? []).filter((i) => {
    const k = i.view.key;
    const ok = f === "all" ? true : f === "open" ? ["draft", "awaiting", "past_due"].includes(k) : f === "unpaid" ? ["awaiting", "past_due"].includes(k) : k === f;
    return ok && inDate(date, i.issueDate || i.createdAt, today) && (!q || `${i.subject} ${i.clientName} #${i.num} ${i.num}`.toLowerCase().includes(q.toLowerCase()));
  }), [data, f, q, date, today]);
  if (!data || !boot) return <Loading />;
  const by = (k: string) => data.filter((i) => i.view.key === k);
  const issued30 = data.filter((i) => i.issueDate && inDate("30", i.issueDate, today) && !["void", "draft"].includes(i.view.key));
  const sum = (xs: any[], k = "total") => xs.reduce((a, i) => a + i[k], 0);
  const set = (v: string) => { setF(v); router.replace(`/crm/invoices?f=${v}`); };
  return (
    <div>
      <ListHead title="Invoices" actions={<>
        <Btn kind="primary" href="/crm/invoices/new">New Invoice</Btn>
        <MoreBtn label="More Actions" items={[
          { label: "Batch create from jobs", href: "/crm/jobs?f=requires_invoicing" },
          { label: "Aged receivables report", href: "/crm/reports?r=aging" },
          { label: "Export to CSV", onClick: () => downloadCsv("invoices.csv", [["Invoice", "Client", "Subject", "Issued", "Due", "Status", "Total", "Balance"], ...rows.map((i) => [i.num, i.clientName, i.subject, i.issueDate, i.dueDate, i.view.label, i.total, i.balance])]) },
        ]} />
      </>} />
      <Overview statuses={[
        { label: "Past due", tone: "red", count: by("past_due").length, amount: fmt$(sum(by("past_due"), "balance"), false), onClick: () => set("past_due") },
        { label: "Sent but not due", tone: "amber", count: by("awaiting").length, amount: fmt$(sum(by("awaiting"), "balance"), false), onClick: () => set("awaiting") },
        { label: "Draft", tone: "gray", count: by("draft").length, amount: fmt$(sum(by("draft")), false), onClick: () => set("draft") },
      ]} cards={<>
        <FigureCard title="Past due" sub={`${by("past_due").length} invoices`} value={fmt$(sum(by("past_due"), "balance"))} />
        <FigureCard title="Issued" sub="Past 30 days" value={issued30.length} note={fmt$(sum(issued30), false)} />
        <FigureCard title="Average invoice" sub="Past 30 days" value={fmt$(issued30.length ? sum(issued30) / issued30.length : 0, false)} />
      </>} />
      <ListBar title={f === "all" ? "All invoices" : `${TITLES[f] ?? STATUS.find((s) => s.id === f)?.label} invoices`} count={rows.length}
        filters={<>
          <FilterPill label="Status" value={f} onChange={set} options={STATUS.map((s) => ({ ...s, count: s.id === "all" ? undefined : s.id === "unpaid" ? by("past_due").length + by("awaiting").length : by(s.id).length }))} />
          <FilterPill label="Date" value={date} onChange={setDate} options={DATE_OPTS} />
        </>}
        search={<SearchBox value={q} onChange={setQ} placeholder="Search invoices…" />} />
      <div>
        <BulkBar noun="invoice" selected={pick} onClear={() => setPick(new Set())} onDone={reload} ops={[
          { label: "Send", sends: true, run: (id) => doAct("invoice.send", { id }) },
          { label: "Send Reminder", sends: true, run: (id) => doAct("invoice.remind", { id }) },
          { label: "Mark as Sent", run: (id) => doAct("invoice.status", { id, status: "sent" }) },
          { label: "Void", run: (id) => doAct("invoice.status", { id, status: "void" }) },
          { label: "Delete", danger: true, confirm: "Delete {n} invoices? This can't be undone.", run: (id) => delRec("invoices", id) },
        ]} />
        <Table selectable={{ selected: pick, onChange: setPick }} rows={rows} href={(i) => `/crm/invoices/${i.id}`} empty="No invoices match." initialSort={{ key: "status", dir: 1 }} columns={[
          { key: "clientName", label: "Client", render: (i) => <b className="font-bold">{i.clientName}</b> },
          { key: "num", label: "Invoice number", sort: (i) => i.num, render: (i) => <span>#{i.num}</span> },
          { key: "dueDate", label: "Due date", hideSm: true, render: (i) => fmtDate(i.dueDate) },
          { key: "subject", label: "Subject", hideSm: true, render: (i) => <span>{i.subject}</span> },
          { key: "status", label: "Status", sort: bySt, render: (i) => <StatusPill v={i.view} /> },
          { key: "total", label: "Total", align: "right", sort: (i) => i.total, render: (i) => <b className="font-bold">{fmt$(i.total)}</b> },
          { key: "balance", label: "Balance", align: "right", sort: (i) => i.balance, render: (i) => <span className={i.balance > 0 && i.view.key !== "draft" ? "font-semibold" : "text-[var(--crm-muted)]"}>{fmt$(i.balance)}</span> },
        ]} />
      </div>
    </div>
  );
}
