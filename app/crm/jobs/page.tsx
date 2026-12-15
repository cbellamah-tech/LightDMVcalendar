"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Btn, Card, Chips, doAct, fmt$, fmtDate, Loading, PageHead, run, SearchBox, Stat, StatusPill, Table, useView } from "@/components/crm/ui";

export default function JobsPage() {
  const { data, reload } = useView<any[]>("jobs");
  const sp = useSearchParams();
  const [f, setF] = useState(sp.get("f") || "active");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const rows = useMemo(() => (data ?? []).filter((j) => {
    const k = j.view.key;
    const ok = f === "all" || (f === "active" ? !["archived", "completed"].includes(k) : k === f);
    return ok && (!q || `${j.title} ${j.clientName} ${j.address} #${j.num}`.toLowerCase().includes(q.toLowerCase()));
  }), [data, f, q]);
  if (!data) return <Loading />;
  const by = (k: string) => data.filter((j) => j.view.key === k);
  return (
    <div>
      <PageHead title="Jobs" actions={<Btn kind="primary" href="/crm/jobs/new">New job</Btn>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Requires invoicing" value={by("requires_invoicing").length} sub={fmt$(by("requires_invoicing").reduce((a, j) => a + j.toInvoice, 0), false)} href="/crm/jobs?f=requires_invoicing" tone={by("requires_invoicing").length ? "amber" : undefined} />
        <Stat label="Action required" value={by("action_required").length} sub="All visits done, close the job" href="/crm/jobs?f=action_required" />
        <Stat label="Late" value={by("late").length} href="/crm/jobs?f=late" tone={by("late").length ? "red" : undefined} />
        <Stat label="Unscheduled" value={by("unscheduled").length} href="/crm/jobs?f=unscheduled" />
      </div>
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
          <div className="w-full sm:w-64"><SearchBox value={q} onChange={setQ} /></div>
          <Chips value={f} onChange={(v) => { setF(v); setSel(new Set()); }} options={[{ id: "active", label: "Active" }, { id: "today", label: "Today", count: by("today").length }, { id: "upcoming", label: "Upcoming" }, { id: "late", label: "Late", count: by("late").length }, { id: "unscheduled", label: "Unscheduled" }, { id: "action_required", label: "Action required" }, { id: "requires_invoicing", label: "Requires invoicing", count: by("requires_invoicing").length }, { id: "completed", label: "Completed" }, { id: "archived", label: "Archived" }, { id: "all", label: "All" }]} />
          {f === "requires_invoicing" && sel.size > 0 && <Btn kind="primary" small onClick={async () => { const r = await run(() => doAct("invoice.batch", { jobIds: [...sel] }), `${sel.size} draft invoices made`); if (r) { setSel(new Set()); reload(); } }}>Invoice {sel.size} jobs</Btn>}
        </div>
        <Table rows={rows} href={(j) => `/crm/jobs/${j.id}`} selectable={f === "requires_invoicing" ? { selected: sel, onChange: setSel } : undefined} empty="No jobs here." columns={[
          { key: "num", label: "#", sort: (j) => j.num, render: (j) => <span className="text-slate-500">#{j.num}</span> },
          { key: "clientName", label: "Client", render: (j) => <div><div className="font-semibold text-slate-800">{j.clientName}</div><div className="text-[12.5px] text-slate-500">{j.address}</div></div> },
          { key: "title", label: "Title", hideSm: true, render: (j) => <div>{j.title}{j.kind === "recurring" && <div className="text-[12px] text-slate-400">Recurring · {j.doneCount}/{j.visitCount} visits done</div>}</div> },
          { key: "startDate", label: "Schedule", sort: (j) => j.nextVisit || j.startDate || "", render: (j) => <span className="text-[13px]">{j.nextVisit ? `Next ${fmtDate(j.nextVisit)}` : j.startDate ? fmtDate(j.startDate) : "Not scheduled"}</span> },
          { key: "status", label: "Status", sort: (j) => j.view.label, render: (j) => <StatusPill v={j.view} /> },
          { key: "total", label: "Total", align: "right", render: (j) => fmt$(j.total) },
        ]} />
      </Card>
    </div>
  );
}
