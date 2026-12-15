"use client";

import { useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Btn, Card, Chips, fmt$, fmtDate, Loading, PageHead, Pill, SearchBox, Stat, Table, useView } from "@/components/crm/ui";

export default function ClientsPage() {
  const { data } = useView<any[]>("clients");
  const sp = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [f, setF] = useState(sp.get("f") || "active");
  const [tag, setTag] = useState("");
  const rows = useMemo(() => {
    if (!data) return [];
    const t = q.toLowerCase();
    return data.filter((c) => (f === "archived" ? c.archived : !c.archived) && (f !== "leads" || c.lead) && (f !== "owing" || c.balance > 0.004) && (!tag || c.tags.includes(tag))
      && (!t || [c.name, c.email, c.phone, c.address, c.companyName, ...(c.tags ?? [])].some((x) => (x || "").toLowerCase().includes(t))));
  }, [data, q, f, tag]);
  if (!data) return <Loading />;
  const tags = [...new Set(data.flatMap((c) => c.tags))].sort();
  const newThisMonth = data.filter((c) => c.createdAt.slice(0, 7) === new Date().toISOString().slice(0, 7)).length;
  return (
    <div>
      <PageHead title="Clients" actions={<><Btn href="/crm/settings?tab=import">Import</Btn><Btn kind="primary" href="/crm/clients/new">New client</Btn></>} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3">
        <Stat label="Clients" value={data.filter((c) => !c.archived).length} sub={`${data.filter((c) => c.lead && !c.archived).length} leads`} />
        <Stat label="New this month" value={newThisMonth} />
        <Stat label="Owed by clients" value={fmt$(data.reduce((a, c) => a + Math.max(0, c.balance), 0), false)} href="/crm/clients?f=owing" tone="amber" />
      </div>
      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-3">
          <div className="w-full sm:w-72"><SearchBox value={q} onChange={setQ} placeholder="Name, email, phone, address, tag" /></div>
          <Chips value={f} onChange={(v) => { setF(v); router.replace(`/crm/clients?f=${v}`); }} options={[{ id: "active", label: "Active" }, { id: "leads", label: "Leads" }, { id: "owing", label: "Owe money" }, { id: "archived", label: "Archived" }]} />
          {tags.length > 0 && <select className="rounded-lg border border-slate-300 px-2 py-1.5 text-[13px]" value={tag} onChange={(e) => setTag(e.target.value)}><option value="">Any tag</option>{tags.map((t) => <option key={t}>{t}</option>)}</select>}
          <span className="ml-auto text-[13px] text-slate-500">{rows.length} shown</span>
        </div>
        <Table rows={rows} href={(c) => `/crm/clients/${c.id}`} empty="No clients match." columns={[
          { key: "name", label: "Name", render: (c) => <div><div className="font-semibold text-slate-800">{c.name}</div>{c.companyName && !c.useCompany && <div className="text-[12.5px] text-slate-500">{c.companyName}</div>}</div> },
          { key: "address", label: "Address", hideSm: true, render: (c) => <span className="text-slate-600">{c.address}</span> },
          { key: "contact", label: "Contact", hideSm: true, render: (c) => <div className="text-[13px] text-slate-600"><div>{c.phone}</div><div>{c.email}</div></div> },
          { key: "tags", label: "Tags", hideSm: true, render: (c) => <div className="flex flex-wrap gap-1">{c.lead && <Pill tone="amber">Lead</Pill>}{c.tags.map((t: string) => <Pill key={t}>{t}</Pill>)}</div> },
          { key: "balance", label: "Balance", align: "right", render: (c) => <span className={c.balance > 0.004 ? "font-semibold text-rose-600" : c.balance < -0.004 ? "text-emerald-600" : "text-slate-400"}>{fmt$(c.balance)}</span> },
          { key: "lastActivity", label: "Last activity", align: "right", hideSm: true, render: (c) => <span className="text-[13px] text-slate-500">{fmtDate(c.lastActivity?.slice(0, 10))}</span> },
        ]} />
      </Card>
    </div>
  );
}
