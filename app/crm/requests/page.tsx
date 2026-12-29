"use client";

import { useMemo, useState } from "react";
import { BulkBar } from "@/components/crm/Bulk";
import { useRouter, useSearchParams } from "next/navigation";
import { Btn, Loading, SearchBox, StatusPill, Table, delRec, doAct, fmtDate, saveRec, useBoot, useView } from "@/components/crm/ui";
import { DATE_OPTS, downloadCsv, FigureCard, FilterPill, inDate, ListBar, ListHead, MoreBtn, Overview, statusSort } from "@/components/crm/jb";

const STATUS = [
  { id: "all", label: "All" }, { id: "archived", label: "Archived" }, { id: "done", label: "Assessment complete" }, { id: "converted", label: "Converted" }, { id: "new", label: "New" },
  { id: "approval", label: "Needs approval" }, { id: "overdue", label: "Overdue" }, { id: "today", label: "Today" }, { id: "unscheduled", label: "Unscheduled" }, { id: "upcoming", label: "Upcoming" },
];
const ORDER = ["approval", "new", "overdue", "today", "upcoming", "done", "converted", "archived"];
const bySt = statusSort<any>(ORDER, (r) => r.view.key, (r) => r.createdAt);

export default function RequestsPage() {
  const { boot } = useBoot();
  const { data, reload } = useView<any[]>("requests");
  const [pick, setPick] = useState<Set<string>>(new Set());
  const sp = useSearchParams();
  const router = useRouter();
  const [f, setF] = useState(sp.get("f") || "all");
  const [date, setDate] = useState("all");
  const [q, setQ] = useState("");
  const today = boot?.today ?? "";
  const match = (r: any) => {
    const k = r.view.key;
    if (f === "all") return true;
    if (f === "unscheduled") return k === "new" && !r.assessment;
    if (f === "open") return !["converted", "archived"].includes(k);
    if (f === "assessment") return ["today", "upcoming", "overdue"].includes(k);
    return k === f;
  };
  const rows = useMemo(() => (data ?? []).filter((r) => match(r) && inDate(date, r.createdAt, today) && (!q || `${r.title} ${r.clientName} ${r.address} #${r.num}`.toLowerCase().includes(q.toLowerCase()))), [data, f, q, date, today]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data || !boot) return <Loading />;
  const count = (k: string) => data.filter((r) => r.view.key === k).length;
  const set = (v: string) => { setF(v); router.replace(`/crm/requests?f=${v}`); };
  const new30 = data.filter((r) => inDate("30", r.createdAt, today));
  const conv30 = new30.filter((r) => r.quoteId || r.jobId);
  return (
    <div>
      <ListHead title="Requests" actions={<>
        <Btn kind="primary" href="/crm/requests/new">New Request</Btn>
        <MoreBtn label="More Actions" items={[
          { label: "Manage Checklists", href: "/crm/settings?tab=requests" },
          { label: "Customize Form", href: "/crm/settings?tab=requests" },
          { label: "Share or Embed", href: "/crm/settings?tab=requests" },
          { label: "Export to CSV", onClick: () => downloadCsv("requests.csv", [["Request", "Client", "Title", "Property", "Requested", "Status", "Source"], ...rows.map((r) => [r.num, r.clientName, r.title, r.address, r.createdAt.slice(0, 10), r.view.label, r.source])]) },
        ]} />
      </>} />
      <Overview statuses={[
        { label: "Needs approval", tone: "blue", count: count("approval"), onClick: () => set("approval") },
        { label: "New", tone: "amber", count: count("new"), onClick: () => set("new") },
        { label: "Assessment complete", tone: "green", count: count("done"), onClick: () => set("done") },
        { label: "Overdue", tone: "red", count: count("overdue"), onClick: () => set("overdue") },
        { label: "Unscheduled", tone: "gray", count: data.filter((r) => r.view.key === "new" && !r.assessment).length, onClick: () => set("unscheduled") },
      ]} cards={<>
        <FigureCard title="New requests" sub="Past 30 days" value={new30.length} />
        <FigureCard title="Conversion rate" sub="Past 30 days" value={`${new30.length ? Math.round((conv30.length / new30.length) * 100) : 0}%`} note={`${conv30.length} turned into quotes or jobs`} />
        <FigureCard title="Assessments" sub="Booked and not done" value={data.filter((r) => ["today", "upcoming", "overdue"].includes(r.view.key)).length} href="/crm/requests?f=assessment" />
      </>} />
      <ListBar title={f === "all" ? "All requests" : `${STATUS.find((s) => s.id === f)?.label} requests`} count={rows.length}
        filters={<>
          <FilterPill label="Status" value={f} onChange={set} options={STATUS.map((s) => ({ ...s, count: s.id === "all" ? undefined : data.filter((r) => { const k = r.view.key; return s.id === "unscheduled" ? k === "new" && !r.assessment : k === s.id; }).length }))} />
          <FilterPill label="Date" value={date} onChange={setDate} options={DATE_OPTS} />
        </>}
        search={<SearchBox value={q} onChange={setQ} placeholder="Search requests…" />} />
      <div>
        <BulkBar noun="request" selected={pick} onClear={() => setPick(new Set())} onDone={reload} ops={[
          { label: "Archive", run: (id) => saveRec("requests", { id, status: "archived", needsApproval: false }) },
          { label: "Delete", danger: true, confirm: "Delete {n} requests? This can't be undone.", run: (id) => delRec("requests", id) },
        ]} />
        <Table selectable={{ selected: pick, onChange: setPick }} rows={rows} href={(r) => `/crm/requests/${r.id}`} empty="No requests match." initialSort={{ key: "status", dir: 1 }} columns={[
          { key: "clientName", label: "Client", render: (r) => <b className="font-bold">{r.clientName}</b> },
          { key: "title", label: "Title", render: (r) => <div><div>{r.title}</div>{r.source && <div className="text-[12px] text-[var(--crm-muted)]">{r.source}</div>}</div> },
          { key: "address", label: "Property", hideSm: true, render: (r) => <span>{r.address}</span> },
          { key: "contact", label: "Contact", hideSm: true, render: (r) => <span className="text-[13px] text-[var(--crm-text)]">{r.clientPhone || r.clientEmail}</span> },
          { key: "createdAt", label: "Requested", render: (r) => fmtDate(r.createdAt.slice(0, 10)) },
          { key: "status", label: "Status", sort: bySt, render: (r) => <StatusPill v={r.view} /> },
        ]} />
      </div>
    </div>
  );
}
