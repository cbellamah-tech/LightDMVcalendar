"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Btn, Card, Chips, fmtDate, Loading, PageHead, SearchBox, StatusPill, Table, useView } from "@/components/crm/ui";

export default function RequestsPage() {
  const { data } = useView<any[]>("requests");
  const sp = useSearchParams();
  const [f, setF] = useState(sp.get("f") || "open");
  const [q, setQ] = useState("");
  const match = (r: any) => {
    const k = r.view.key;
    if (f === "open") return !["converted", "archived"].includes(k);
    if (f === "assessment") return ["today", "upcoming", "overdue"].includes(k);
    if (f === "all") return true;
    return k === f;
  };
  const rows = useMemo(() => (data ?? []).filter((r) => match(r) && (!q || `${r.title} ${r.clientName} ${r.address} #${r.num}`.toLowerCase().includes(q.toLowerCase()))), [data, f, q]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <Loading />;
  const count = (k: string) => data.filter((r) => r.view.key === k).length;
  return (
    <div>
      <PageHead title="Requests" sub="New work coming in: from your request form, the client hub, or entered by the office." actions={<><Btn href="/book" >Open the request form</Btn><Btn kind="primary" href="/crm/requests/new">New request</Btn></>} />
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
          <div className="w-full sm:w-64"><SearchBox value={q} onChange={setQ} /></div>
          <Chips value={f} onChange={setF} options={[{ id: "open", label: "Open" }, { id: "new", label: "New", count: count("new") }, { id: "assessment", label: "Assessment booked" }, { id: "overdue", label: "Overdue", count: count("overdue") }, { id: "done", label: "Assessed" }, { id: "converted", label: "Converted" }, { id: "archived", label: "Archived" }, { id: "all", label: "All" }]} />
        </div>
        <Table rows={rows} href={(r) => `/crm/requests/${r.id}`} empty="No requests here." columns={[
          { key: "num", label: "#", sort: (r) => r.num, render: (r) => <span className="text-slate-500">#{r.num}</span> },
          { key: "clientName", label: "Client", render: (r) => <div><div className="font-semibold text-slate-800">{r.clientName}</div><div className="text-[12.5px] text-slate-500">{r.address}</div></div> },
          { key: "title", label: "Request", render: (r) => <div><div>{r.title}</div>{r.source && <div className="text-[12px] text-slate-400">{r.source}</div>}</div> },
          { key: "createdAt", label: "Received", render: (r) => fmtDate(r.createdAt.slice(0, 10)) },
          { key: "status", label: "Status", sort: (r) => r.view.label, render: (r) => <StatusPill v={r.view} /> },
        ]} />
      </Card>
    </div>
  );
}
