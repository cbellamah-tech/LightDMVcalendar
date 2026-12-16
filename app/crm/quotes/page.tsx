"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Btn, fmt$, fmtDate, Loading, SearchBox, StatusPill, Table, useBoot, useView } from "@/components/crm/ui";
import { DATE_OPTS, downloadCsv, FigureCard, FilterPill, inDate, ListBar, ListHead, MoreBtn, Overview, Trend } from "@/components/crm/jb";
import { TemplatesDrawer } from "@/components/crm/Templates";

const STATUS = [
  { id: "all", label: "All" }, { id: "open", label: "Open (not converted)" }, { id: "draft", label: "Draft" }, { id: "sent", label: "Awaiting response" }, { id: "changes", label: "Changes requested" },
  { id: "approved", label: "Approved" }, { id: "converted", label: "Converted" }, { id: "expired", label: "Expired" }, { id: "archived", label: "Archived" },
];

export default function QuotesPage() {
  const { boot } = useBoot();
  const { data } = useView<any[]>("quotes");
  const sp = useSearchParams();
  const router = useRouter();
  const [f, setF] = useState(sp.get("f") || "all");
  const [date, setDate] = useState("all");
  const [sales, setSales] = useState("all");
  const [q, setQ] = useState("");
  const [tpl, setTpl] = useState(sp.get("templates") === "1");
  const today = boot?.today ?? "";
  const rows = useMemo(() => (data ?? []).filter((x) => {
    const k = x.view.key;
    const ok = f === "all" ? k !== "archived" : f === "open" ? ["draft", "sent", "changes", "approved", "expired"].includes(k) : k === f;
    return ok && inDate(date, x.createdAt, today) && (sales === "all" || (x.salespersonId || "") === (sales === "none" ? "" : sales))
      && (!q || `${x.title} ${x.clientName} ${x.address} #${x.num} ${x.num}`.toLowerCase().includes(q.toLowerCase()));
  }), [data, f, q, date, sales, today]);
  if (!data || !boot) return <Loading />;
  const by = (k: string) => data.filter((x) => x.view.key === k);
  const last30 = (x: any) => inDate("30", (x.sentAt || x.createdAt).slice(0, 10), today);
  const prev30 = (x: any) => { const d = (x.sentAt || x.createdAt).slice(0, 10); const a = new Date(today + "T12:00:00Z"); a.setUTCDate(a.getUTCDate() - 60); const b = new Date(today + "T12:00:00Z"); b.setUTCDate(b.getUTCDate() - 30); return d >= a.toISOString().slice(0, 10) && d < b.toISOString().slice(0, 10); };
  const sentNow = data.filter((x) => x.sentAt && last30(x));
  const sentPrev = data.filter((x) => x.sentAt && prev30(x));
  const won = (xs: any[]) => xs.filter((x) => ["approved", "converted"].includes(x.view.key));
  const conv = sentNow.length ? (won(sentNow).length / sentNow.length) * 100 : 0;
  const convPrev = sentPrev.length ? (won(sentPrev).length / sentPrev.length) * 100 : 0;
  const sum = (xs: any[]) => xs.reduce((a, x) => a + x.total, 0);
  const set = (v: string) => { setF(v); router.replace(`/crm/quotes?f=${v}`); };
  return (
    <div>
      <ListHead title="Quotes" actions={<>
        <Btn kind="primary" href="/crm/quotes/new">New Quote</Btn>
        <MoreBtn items={[
          { label: "Templates", onClick: () => setTpl(true) },
          { label: "Export to CSV", onClick: () => downloadCsv("quotes.csv", [["Quote", "Client", "Title", "Property", "Created", "Status", "Total"], ...rows.map((x) => [x.num, x.clientName, x.title, x.address, x.createdAt.slice(0, 10), x.view.label, x.total])]) },
        ]} />
      </>} />
      <Overview statuses={[
        { label: "Draft", tone: "gray", count: by("draft").length, onClick: () => set("draft") },
        { label: "Awaiting response", tone: "amber", count: by("sent").length, onClick: () => set("sent") },
        { label: "Changes requested", tone: "red", count: by("changes").length, onClick: () => set("changes") },
        { label: "Approved", tone: "green", count: by("approved").length, onClick: () => set("approved") },
      ]} cards={<>
        <FigureCard title="Conversion rate" sub="Past 30 days" value={<>{Math.round(conv)}%<Trend pct={sentPrev.length ? conv - convPrev : null} /></>} note={`${won(sentNow).length} of ${sentNow.length} sent`} />
        <FigureCard title="Sent" sub="Past 30 days" value={<>{sentNow.length}<Trend pct={sentPrev.length ? ((sentNow.length - sentPrev.length) / sentPrev.length) * 100 : null} /></>} note={fmt$(sum(sentNow), false)} />
        <FigureCard title="Converted" sub="Past 30 days" value={won(sentNow).length} note={fmt$(sum(won(sentNow)), false)} />
      </>} />
      <ListBar title={f === "all" ? "All quotes" : `${STATUS.find((s) => s.id === f)?.label} quotes`} count={rows.length}
        filters={<>
          <FilterPill label="Status" value={f} onChange={set} options={STATUS.map((s) => ({ ...s, count: s.id === "all" || s.id === "open" ? undefined : by(s.id).length }))} />
          <FilterPill label="Date" value={date} onChange={setDate} options={DATE_OPTS} />
          <FilterPill label="Salesperson" value={sales} onChange={setSales} options={[{ id: "all", label: "All" }, ...boot.members.map((m) => ({ id: m.id, label: m.name })), { id: "none", label: "Nobody" }]} />
        </>}
        search={<SearchBox value={q} onChange={setQ} placeholder="Search quotes…" />} />
      <div className="rounded-lg border border-[var(--crm-line)]">
        <Table rows={rows} href={(x) => `/crm/quotes/${x.id}`} empty="No quotes match." initialSort={{ key: "num", dir: -1 }} columns={[
          { key: "clientName", label: "Client", render: (x) => <span className="font-semibold text-slate-900">{x.clientName}</span> },
          { key: "num", label: "Quote number", sort: (x) => x.num, render: (x) => <div><div className="font-semibold">#{x.num}</div><div className="text-[13px] text-slate-500">{x.title}</div></div> },
          { key: "address", label: "Property", hideSm: true, render: (x) => <span className="text-slate-600">{x.address}</span> },
          { key: "createdAt", label: "Created", hideSm: true, render: (x) => fmtDate(x.createdAt.slice(0, 10)) },
          { key: "status", label: "Status", sort: (x) => x.view.label, render: (x) => <StatusPill v={x.view} /> },
          { key: "total", label: "Total", align: "right", sort: (x) => x.total, render: (x) => fmt$(x.total) },
        ]} />
      </div>
      <TemplatesDrawer open={tpl} onClose={() => setTpl(false)} />
    </div>
  );
}
