"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Btn, Card, Chips, fmt$, fmtDate, Loading, PageHead, SearchBox, Stat, StatusPill, Table, useView } from "@/components/crm/ui";

export default function QuotesPage() {
  const { data } = useView<any[]>("quotes");
  const sp = useSearchParams();
  const [f, setF] = useState(sp.get("f") || "open");
  const [q, setQ] = useState("");
  const rows = useMemo(() => (data ?? []).filter((x) => {
    const k = x.view.key;
    const ok = f === "all" || (f === "open" ? ["draft", "sent", "changes", "approved", "expired"].includes(k) : k === f);
    return ok && (!q || `${x.title} ${x.clientName} ${x.address} #${x.num}`.toLowerCase().includes(q.toLowerCase()));
  }), [data, f, q]);
  if (!data) return <Loading />;
  const by = (k: string) => data.filter((x) => x.view.key === k);
  const sum = (xs: any[]) => xs.reduce((a, x) => a + x.total, 0);
  const sent = data.filter((x) => x.sentAt || ["sent", "changes", "approved", "converted", "expired"].includes(x.view.key));
  const won = data.filter((x) => ["approved", "converted"].includes(x.view.key));
  return (
    <div>
      <PageHead title="Quotes" actions={<Btn kind="primary" href="/crm/quotes/new">New quote</Btn>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label="Awaiting response" value={by("sent").length} sub={fmt$(sum(by("sent")), false)} href="/crm/quotes?f=sent" />
        <Stat label="Changes requested" value={by("changes").length} href="/crm/quotes?f=changes" tone={by("changes").length ? "amber" : undefined} />
        <Stat label="Approved, not scheduled" value={by("approved").length} sub={fmt$(sum(by("approved")), false)} href="/crm/quotes?f=approved" tone="green" />
        <Stat label="Conversion rate" value={sent.length ? `${Math.round((won.length / sent.length) * 100)}%` : "–"} sub={`${won.length} of ${sent.length} sent`} href="/crm/reports?r=quotes" />
      </div>
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
          <div className="w-full sm:w-64"><SearchBox value={q} onChange={setQ} /></div>
          <Chips value={f} onChange={setF} options={[{ id: "open", label: "Open" }, { id: "draft", label: "Draft", count: by("draft").length }, { id: "sent", label: "Awaiting response", count: by("sent").length }, { id: "changes", label: "Changes requested", count: by("changes").length }, { id: "approved", label: "Approved", count: by("approved").length }, { id: "expired", label: "Expired" }, { id: "converted", label: "Converted" }, { id: "archived", label: "Archived" }, { id: "all", label: "All" }]} />
        </div>
        <Table rows={rows} href={(x) => `/crm/quotes/${x.id}`} empty="No quotes here." columns={[
          { key: "num", label: "#", sort: (x) => x.num, render: (x) => <span className="text-slate-500">#{x.num}</span> },
          { key: "clientName", label: "Client", render: (x) => <div><div className="font-semibold text-slate-800">{x.clientName}</div><div className="text-[12.5px] text-slate-500">{x.address}</div></div> },
          { key: "title", label: "Title", hideSm: true },
          { key: "createdAt", label: "Created", hideSm: true, render: (x) => fmtDate(x.createdAt.slice(0, 10)) },
          { key: "status", label: "Status", sort: (x) => x.view.label, render: (x) => <StatusPill v={x.view} /> },
          { key: "total", label: "Total", align: "right", render: (x) => fmt$(x.total) },
        ]} />
      </Card>
    </div>
  );
}
