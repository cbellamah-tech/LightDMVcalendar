"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Btn, fmtDate, Loading, SearchBox, StatusPill, Table, useBoot, useView } from "@/components/crm/ui";
import { DATE_OPTS, downloadCsv, FigureCard, FilterPill, inDate, ListBar, ListHead, MoreBtn, Overview } from "@/components/crm/jb";

const STATUS = [
  { id: "all", label: "All" }, { id: "open", label: "Open (not converted)" }, { id: "new", label: "New" }, { id: "assessment", label: "Assessment scheduled" },
  { id: "overdue", label: "Overdue" }, { id: "done", label: "Assessment complete" }, { id: "converted", label: "Converted" }, { id: "archived", label: "Archived" },
];

export default function RequestsPage() {
  const { boot } = useBoot();
  const { data } = useView<any[]>("requests");
  const sp = useSearchParams();
  const router = useRouter();
  const [f, setF] = useState(sp.get("f") || "all");
  const [date, setDate] = useState("all");
  const [q, setQ] = useState("");
  const today = boot?.today ?? "";
  const match = (r: any) => {
    const k = r.view.key;
    if (f === "all") return k !== "archived";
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
        <MoreBtn items={[
          { label: "Open the online request form", href: "/book" },
          { label: "Export to CSV", onClick: () => downloadCsv("requests.csv", [["Request", "Client", "Title", "Property", "Requested", "Status", "Source"], ...rows.map((r) => [r.num, r.clientName, r.title, r.address, r.createdAt.slice(0, 10), r.view.label, r.source])]) },
        ]} />
      </>} />
      <Overview statuses={[
        { label: "New", tone: "amber", count: count("new"), onClick: () => set("new") },
        { label: "Assessment complete", tone: "green", count: count("done"), onClick: () => set("done") },
        { label: "Overdue", tone: "red", count: count("overdue"), onClick: () => set("overdue") },
        { label: "Unscheduled", tone: "gray", count: data.filter((r) => r.view.key === "new" && !r.assessment).length, onClick: () => set("new") },
      ]} cards={<>
        <FigureCard title="New requests" sub="Past 30 days" value={new30.length} />
        <FigureCard title="Conversion rate" sub="Past 30 days" value={`${new30.length ? Math.round((conv30.length / new30.length) * 100) : 0}%`} note={`${conv30.length} turned into quotes or jobs`} />
        <FigureCard title="Assessments" sub="Booked and not done" value={data.filter((r) => ["today", "upcoming", "overdue"].includes(r.view.key)).length} href="/crm/requests?f=assessment" />
      </>} />
      <ListBar title={f === "all" ? "All requests" : `${STATUS.find((s) => s.id === f)?.label} requests`} count={rows.length}
        filters={<>
          <FilterPill label="Status" value={f} onChange={set} options={STATUS} />
          <FilterPill label="Date" value={date} onChange={setDate} options={DATE_OPTS} />
        </>}
        search={<SearchBox value={q} onChange={setQ} placeholder="Search requests…" />} />
      <div className="rounded-lg border border-[var(--crm-line)]">
        <Table rows={rows} href={(r) => `/crm/requests/${r.id}`} empty="No requests match." initialSort={{ key: "createdAt", dir: -1 }} columns={[
          { key: "clientName", label: "Client", render: (r) => <span className="font-semibold text-slate-900">{r.clientName}</span> },
          { key: "title", label: "Title", render: (r) => <div><div>{r.title}</div>{r.source && <div className="text-[12px] text-slate-500">{r.source}</div>}</div> },
          { key: "address", label: "Property", hideSm: true, render: (r) => <span className="text-slate-600">{r.address}</span> },
          { key: "contact", label: "Contact", hideSm: true, render: (r) => <span className="text-[13px] text-slate-600">{r.clientPhone || r.clientEmail}</span> },
          { key: "createdAt", label: "Requested", render: (r) => fmtDate(r.createdAt.slice(0, 10)) },
          { key: "status", label: "Status", sort: (r) => r.view.label, render: (r) => <StatusPill v={r.view} /> },
        ]} />
      </div>
    </div>
  );
}
