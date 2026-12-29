"use client";

import { useEffect, useMemo, useState } from "react";
import { BulkBar } from "@/components/crm/Bulk";
import { useRouter, useSearchParams } from "next/navigation";
import { Btn, Loading, SearchBox, StatusPill, Table, delRec, doAct, fmt$, fmtDate, run, useBoot, useView, view } from "@/components/crm/ui";
import { DATE_OPTS, downloadCsv, FigureCard, FilterPill, inDate, ListBar, ListHead, MoreBtn, Overview, statusSort } from "@/components/crm/jb";

const STATUS = [
  { id: "all", label: "All" }, { id: "late", label: "Late" }, { id: "requires_invoicing", label: "Requires Invoicing" }, { id: "action_required", label: "Action Required" },
  { id: "unscheduled", label: "Unscheduled" }, { id: "active", label: "Active" }, { id: "today", label: "Today" }, { id: "upcoming", label: "Upcoming" }, { id: "completed", label: "Completed" }, { id: "archived", label: "Archived" },
];
const ORDER = ["late", "requires_invoicing", "action_required", "unscheduled", "today", "upcoming", "completed", "archived"];
const bySt = statusSort<any>(ORDER, (j) => j.view.key, (j) => j.startDate || j.createdAt);

export default function JobsPage() {
  const { boot } = useBoot();
  const { data, reload } = useView<any[]>("jobs");
  const [pick, setPick] = useState<Set<string>>(new Set());
  const sp = useSearchParams();
  const router = useRouter();
  const [f, setF] = useState(sp.get("f") || "all");
  const [date, setDate] = useState("all");
  const [type, setType] = useState("all");
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [visits, setVisits] = useState<{ recent: number; recentDone: number; next: number; nextValue: number } | null>(null);
  const today = boot?.today ?? "";
  useEffect(() => {
    if (!today) return;
    const d = (n: number) => { const t = new Date(today + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
    view("schedule", { from: d(-30), to: d(30) }).then((r: any) => {
      const vs = r.items.filter((x: any) => x.type === "visit" && x.jobId);
      const past = vs.filter((x: any) => x.date < today);
      const next = vs.filter((x: any) => x.date >= today && !x.done);
      setVisits({ recent: past.length, recentDone: past.filter((x: any) => x.done).length, next: next.length, nextValue: 0 });
    }).catch(() => {});
  }, [today]);
  const rows = useMemo(() => (data ?? []).filter((j) => {
    const k = j.view.key;
    const ok = f === "all" ? k !== "archived" : f === "active" ? !["archived", "completed", "requires_invoicing"].includes(k) : k === f;
    return ok && (type === "all" || j.kind === type) && inDate(date, j.startDate || j.createdAt, today)
      && (!q || `${j.title} ${j.clientName} ${j.address} #${j.num} ${j.num}`.toLowerCase().includes(q.toLowerCase()));
  }), [data, f, q, date, type, today]);
  if (!data || !boot) return <Loading />;
  const by = (k: string) => data.filter((j) => j.view.key === k);
  const set = (v: string) => { setF(v); setSel(new Set()); router.replace(`/crm/jobs?f=${v}`); };
  return (
    <div>
      <ListHead title="Jobs" actions={<>
        <Btn kind="primary" href="/crm/jobs/new">New Job</Btn>
        <MoreBtn label="More Actions" items={[
          { label: "Batch create invoices", onClick: () => set("requires_invoicing") },
          { label: "Export to CSV", onClick: () => downloadCsv("jobs.csv", [["Job", "Client", "Title", "Property", "Next visit", "Status", "Total"], ...rows.map((j) => [j.num, j.clientName, j.title, j.address, j.nextVisit, j.view.label, j.total])]) },
        ]} />
      </>} />
      <Overview statuses={[
        { label: "Requires invoicing", tone: "purple", count: by("requires_invoicing").length, onClick: () => set("requires_invoicing") },
        { label: "Action required", tone: "amber", count: by("action_required").length, onClick: () => set("action_required") },
        { label: "Late", tone: "red", count: by("late").length, onClick: () => set("late") },
        { label: "Unscheduled", tone: "gray", count: by("unscheduled").length, onClick: () => set("unscheduled") },
        { label: "Active", tone: "green", count: data.filter((j) => ["today", "upcoming", "late"].includes(j.view.key)).length, onClick: () => set("active") },
      ]} cards={<>
        <FigureCard title="Recent visits" sub="Past 30 days" value={visits?.recent ?? "–"} note={visits ? `${visits.recentDone} completed` : undefined} href="/crm/schedule" />
        <FigureCard title="Visits scheduled" sub="Next 30 days" value={visits?.next ?? "–"} href="/crm/schedule" />
        <FigureCard title="To invoice" sub="Closed jobs not billed" value={fmt$(by("requires_invoicing").reduce((a, j) => a + j.toInvoice, 0), false)} />
      </>} />
      <ListBar title={f === "all" ? "All jobs" : `${STATUS.find((s) => s.id === f)?.label} jobs`} count={rows.length}
        filters={<>
          <FilterPill label="Status" value={f} onChange={set} options={STATUS.map((s) => ({ ...s, count: ["all", "active"].includes(s.id) ? undefined : by(s.id).length }))} />
          <FilterPill label="Job type" value={type} onChange={setType} options={[{ id: "all", label: "All" }, { id: "one_off", label: "One-off" }, { id: "recurring", label: "Recurring" }]} />
          <FilterPill label="Date" value={date} onChange={setDate} options={DATE_OPTS} />
          {f === "requires_invoicing" && sel.size > 0 && <Btn kind="primary" small onClick={async () => { const r = await run(() => doAct("invoice.batch", { jobIds: [...sel] }), `${sel.size} draft invoices made`); if (r) { setSel(new Set()); reload(); } }}>Create {sel.size} invoices</Btn>}
        </>}
        search={<SearchBox value={q} onChange={setQ} placeholder="Search jobs…" />} />
      <div>
        {f !== "requires_invoicing" && <BulkBar noun="job" selected={pick} onClear={() => setPick(new Set())} onDone={reload} ops={[
          { label: "Close", run: (id) => doAct("job.close", { id }) },
          { label: "Archive", run: (id) => doAct("job.archive", { id }) },
          { label: "Delete", danger: true, confirm: "Delete {n} jobs and their visits? This can't be undone.", run: (id) => delRec("jobs", id) },
        ]} />}
        <Table rows={rows} href={(j) => `/crm/jobs/${j.id}`} selectable={f === "requires_invoicing" ? { selected: sel, onChange: setSel } : { selected: pick, onChange: setPick }} empty="No jobs match." initialSort={{ key: "status", dir: 1 }} columns={[
          { key: "clientName", label: "Client", render: (j) => <b className="font-bold">{j.clientName}</b> },
          { key: "num", label: "Job number", sort: (j) => j.num, render: (j) => <div className="leading-[18px]"><div>#{j.num}</div><div>{j.title}</div></div> },
          { key: "address", label: "Property", hideSm: true, render: (j) => <span>{j.address}</span> },
          { key: "nextVisit", label: "Schedule", hideSm: true, sort: (j) => j.nextVisit || "9", render: (j) => j.nextVisit ? <span>{fmtDate(j.nextVisit)}<span className="block text-[12px] text-[var(--crm-muted)]">{j.kind === "recurring" ? `Recurring · ${j.doneCount}/${j.visitCount} visits` : `${j.visitCount} visit${j.visitCount === 1 ? "" : "s"}`}</span></span> : <span className="text-[var(--crm-muted)]">{j.visitCount ? "All visits done" : "Not scheduled"}</span> },
          { key: "status", label: "Status", sort: bySt, render: (j) => <StatusPill v={j.view} /> },
          { key: "total", label: "Total", align: "right", sort: (j) => j.total, render: (j) => <b className="font-bold">{fmt$(j.total)}</b> },
        ]} />
      </div>
    </div>
  );
}
