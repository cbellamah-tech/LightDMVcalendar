"use client";

import { useMemo, useState } from "react";
import { BulkBar } from "@/components/crm/Bulk";
import { useRouter, useSearchParams } from "next/navigation";
import { Btn, Loading, Pill, SearchBox, Table, delRec, doAct, fmt$, fmtDate, useBoot, useView } from "@/components/crm/ui";
import { downloadCsv, FigureCard, FilterPill, ListBar, ListHead, MoreBtn, Tag } from "@/components/crm/jb";

const ago = (today: string, days: number) => { const d = new Date(today + "T12:00:00"); d.setDate(d.getDate() - days); return d.toISOString().slice(0, 10); };

export default function ClientsPage() {
  const { boot } = useBoot();
  const { data, reload } = useView<any[]>("clients");
  const [pick, setPick] = useState<Set<string>>(new Set());
  const sp = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [f, setF] = useState(sp.get("f") || "all");
  const [tag, setTag] = useState("all");
  const today = boot?.today ?? new Date().toISOString().slice(0, 10);
  const rows = useMemo(() => {
    if (!data) return [];
    const t = q.toLowerCase();
    return data.filter((c) => (f === "archived" ? c.archived : !c.archived) && (f !== "leads" || c.lead) && (f !== "active" || !c.lead) && (f !== "owing" || c.balance > 0.004) && (tag === "all" || c.tags.includes(tag))
      && (!t || [c.name, c.email, c.phone, c.address, c.companyName, c.binNo, ...(c.tags ?? [])].some((x) => String(x || "").toLowerCase().includes(t))));
  }, [data, q, f, tag]);
  if (!data) return <Loading />;
  const tags = [...new Set(data.flatMap((c) => c.tags as string[]))].sort();
  const since = ago(today, 30);
  const prev = ago(today, 60);
  const recent = data.filter((c) => c.createdAt.slice(0, 10) >= since);
  const before = data.filter((c) => c.createdAt.slice(0, 10) >= prev && c.createdAt.slice(0, 10) < since);
  const trend = (a: number, b: number) => (b ? <span className={`inline-flex h-6 items-center rounded-2xl px-2.5 text-[12px] leading-3 ${a >= b ? "bg-[#E7F0E5] text-[#1A430F]" : "bg-[#FAECEA] text-[#7A0C00]"}`}>{a >= b ? "↑" : "↓"} {Math.round(Math.abs(a - b) / b * 100)}%</span> : null);
  const owing = data.filter((c) => c.balance > 0.004);
  return (
    <div>
      <ListHead title="Clients" actions={<>
        <Btn kind="primary" href="/crm/clients/new">New Client</Btn>
        <MoreBtn label="More Actions" items={[
          { label: "Import clients", href: "/crm/settings?tab=import" },
          { label: "Export CSV", onClick: () => downloadCsv("clients", [["Name", "Company", "Phone", "Email", "Address", "Bin", "Tags", "Status", "Balance"], ...rows.map((c) => [c.name, c.companyName, c.phone, c.email, c.address, c.binNo, c.tags.join("; "), c.lead ? "Lead" : "Active", c.balance])]) },
        ]} />
      </>} />
      <div className="mb-6 grid gap-2 sm:grid-cols-2 lg:grid-cols-[repeat(4,minmax(0,411px))]">
        <FigureCard title="New leads" sub="Past 30 days" value={recent.filter((c) => c.lead).length} note={trend(recent.filter((c) => c.lead).length, before.filter((c) => c.lead).length)} />
        <FigureCard title="New clients" sub="Past 30 days" value={recent.filter((c) => !c.lead).length} note={trend(recent.filter((c) => !c.lead).length, before.filter((c) => !c.lead).length)} />
        <FigureCard title="Total new clients" sub="Past 30 days" value={recent.length} note={trend(recent.length, before.length)} />
        <FigureCard title="Clients owing" sub={`${owing.length} with a balance`} value={fmt$(owing.reduce((a, c) => a + c.balance, 0), false)} href="/crm/clients?f=owing" />
      </div>
      <ListBar title={f === "leads" ? "Leads" : f === "archived" ? "Archived clients" : "Filtered clients"} count={rows.length}
        filters={<>
          {tags.length > 0 && <FilterPill label="Filter by tag" value={tag} onChange={setTag} options={[{ id: "all", label: "All tags" }, ...tags.map((t) => ({ id: t, label: t }))]} />}
          <FilterPill label="Status" value={f} onChange={(v) => { setF(v); router.replace(`/crm/clients?f=${v}`); }} options={[{ id: "all", label: "Leads and Active" }, { id: "leads", label: "Leads" }, { id: "active", label: "Active" }, { id: "owing", label: "Owe money" }, { id: "archived", label: "Archived" }]} />
        </>}
        search={<SearchBox value={q} onChange={setQ} placeholder="Search clients..." />} />
      <div>
        <BulkBar noun="client" selected={pick} onClear={() => setPick(new Set())} onDone={reload} ops={[
          { label: "Archive", run: (id) => doAct("client.archive", { id }) },
          { label: "Unarchive", run: (id) => doAct("client.archive", { id, undo: true }) },
          { label: "Delete", danger: true, confirm: "Delete {n} clients? Clients with work on file are skipped; archive those instead.", run: (id) => delRec("clients", id) },
        ]} />
        <Table selectable={{ selected: pick, onChange: setPick }} rows={rows} href={(c) => `/crm/clients/${c.id}`} empty="No clients match." columns={[
          { key: "name", label: "Name", render: (c) => <div><div className="font-bold">{c.name}</div>{c.companyName && !c.useCompany && <div className="text-[12px] text-[var(--crm-muted)]">{c.companyName}</div>}</div> },
          { key: "address", label: "Address", hideSm: true, render: (c) => <span>{c.propertyCount > 1 ? `${c.propertyCount} properties` : c.address}</span> },
          { key: "binNo", label: "Bin", render: (c) => c.binNo ? <span className="font-semibold">{c.binNo}</span> : <span className="text-slate-300">-</span> },
          { key: "tags", label: "Tags", hideSm: true, render: (c) => <div className="flex flex-wrap gap-1">{c.tags.map((t: string) => <Tag key={t}>{t}</Tag>)}</div> },
          { key: "status", label: "Status", render: (c) => (c.archived ? <Pill>Archived</Pill> : c.lead ? <Pill tone="blue">Lead</Pill> : <Pill tone="green">Active</Pill>) },
          { key: "balance", label: "Balance", align: "right", hideSm: true, render: (c) => <span className={c.balance > 0.004 ? "text-[#D24232]" : ""}>{fmt$(c.balance)}</span> },
          { key: "lastActivity", label: "Last Activity", hideSm: true, render: (c) => <span>{fmtDate(c.lastActivity?.slice(0, 10))}</span> },
        ]} />
      </div>
    </div>
  );
}
