"use client";

import Link from "next/link";
import { useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Mail, MapPin, Phone } from "lucide-react";
import { Btn, Card, doAct, fmt$, fmtDate, KV, Loading, Menu, PageHead, Pill, run, StatusPill, Table, Tabs, toast, useBoot, useView, delRec, timeRange } from "@/components/crm/ui";
import { Activity, addr, ClientForm, PaymentDialog } from "@/components/crm/editors";

export default function ClientPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const isNew = id === "new";
  const { boot } = useBoot();
  const { data: d, reload } = useView<any>(isNew ? null : "client", { id });
  const [edit, setEdit] = useState(isNew);
  const [tab, setTab] = useState("work");
  const [pay, setPay] = useState(false);
  if (isNew) return <ClientForm open initial={{}} onClose={() => router.push("/crm/clients")} onSaved={(c) => router.replace(`/crm/clients/${c.id}`)} />;
  if (!d) return <Loading />;
  const c = d.client;
  const copyHub = async () => { const r = await doAct("client.hubLink", { id: c.id }); await navigator.clipboard.writeText(r.link).catch(() => {}); toast("Client hub link copied"); };
  const work = [
    ...d.requests.map((x: any) => ({ id: x.id, kind: "Request", href: `/crm/requests/${x.id}`, label: `#${x.num} ${x.title}`, date: x.createdAt.slice(0, 10), view: x.view, amount: undefined })),
    ...d.quotes.map((x: any) => ({ id: x.id, kind: "Quote", href: `/crm/quotes/${x.id}`, label: `#${x.num} ${x.title}`, date: x.createdAt.slice(0, 10), view: x.view, amount: x.total })),
    ...d.jobs.map((x: any) => ({ id: x.id, kind: "Job", href: `/crm/jobs/${x.id}`, label: `#${x.num} ${x.title}`, date: x.startDate || x.createdAt.slice(0, 10), view: x.view, amount: x.total })),
  ].sort((a, b) => b.date.localeCompare(a.date));
  return (
    <div>
      <PageHead back={{ href: "/crm/clients", label: "Clients" }} title={<span className="flex flex-wrap items-center gap-2">{c.name}{c.archived && <Pill>Archived</Pill>}{c.tags.map((t: string) => <Pill key={t} tone="blue">{t}</Pill>)}</span>}
        sub={c.companyName && !c.useCompany ? c.companyName : undefined}
        actions={<>
          <Btn onClick={() => setEdit(true)}>Edit</Btn>
          <Menu label="New" items={[
            { label: "Request", href: `/crm/requests/new?client=${c.id}` }, { label: "Quote", href: `/crm/quotes/new?client=${c.id}` }, { label: "Job", href: `/crm/jobs/new?client=${c.id}` },
            { label: "Invoice", href: `/crm/invoices/new?client=${c.id}` }, { label: "Payment or deposit", onClick: () => setPay(true) },
          ]} />
          <Menu label="More" items={[
            { label: "Copy client hub link", onClick: copyHub },
            { label: "Open client hub", onClick: async () => { const r = await doAct("client.hubLink", { id: c.id }); window.open(r.link, "_blank"); } },
            { label: "Make a new hub link (old one stops working)", onClick: async () => { await run(() => doAct("client.newHubLink", { id: c.id }), "New link made"); } },
            { label: c.archived ? "Unarchive" : "Archive", onClick: async () => { await run(() => doAct("client.archive", { id: c.id, undo: c.archived })); reload(); } },
            { label: "Delete client", danger: true, onClick: async () => { if (!confirm("Delete this client for good?")) return; const ok = await run(() => delRec("clients", c.id), "Client deleted"); if (ok) router.push("/crm/clients"); } },
          ]} />
        </>} />

      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card pad={false}>
            <div className="px-4 pt-3"><Tabs value={tab} onChange={setTab} tabs={[{ id: "work", label: "Work", count: work.length }, { id: "visits", label: "Visits", count: d.visits.length }, { id: "billing", label: "Invoices and payments", count: d.invoices.length + d.payments.length }]} /></div>
            {tab === "work" && <Table rows={work} href={(r) => r.href} empty="No requests, quotes or jobs yet." columns={[
              { key: "kind", label: "Type", render: (r) => <span className="text-[12px] font-bold uppercase text-slate-500">{r.kind}</span> },
              { key: "label", label: "Title", render: (r) => <span className="font-semibold text-slate-800">{r.label}</span> },
              { key: "date", label: "Date", render: (r) => fmtDate(r.date) },
              { key: "status", label: "Status", render: (r) => <StatusPill v={r.view} /> },
              { key: "amount", label: "Total", align: "right", render: (r) => (r.amount != null ? fmt$(r.amount) : "") },
            ]} />}
            {tab === "visits" && <Table rows={d.visits} href={(v: any) => (v.jobId ? `/crm/jobs/${v.jobId}` : "/crm/schedule")} empty="No visits yet." columns={[
              { key: "date", label: "Date", render: (v: any) => fmtDate(v.date) }, { key: "title", label: "Visit" },
              { key: "time", label: "Time", render: (v: any) => timeRange(v.startTime, v.endTime) },
              { key: "done", label: "", render: (v: any) => (v.completedAt ? <Pill tone="green">Done</Pill> : v.date < (boot?.today ?? "") ? <Pill tone="red">Late</Pill> : <Pill tone="blue">Upcoming</Pill>) },
            ]} />}
            {tab === "billing" && (
              <div>
                <Table rows={d.invoices} href={(i: any) => `/crm/invoices/${i.id}`} empty="No invoices yet." columns={[
                  { key: "num", label: "Invoice", render: (i: any) => <span className="font-semibold">#{i.num} {i.subject}</span> },
                  { key: "issueDate", label: "Issued", render: (i: any) => fmtDate(i.issueDate) }, { key: "status", label: "Status", render: (i: any) => <StatusPill v={i.view} /> },
                  { key: "total", label: "Total", align: "right", render: (i: any) => fmt$(i.total) }, { key: "balance", label: "Balance", align: "right", render: (i: any) => fmt$(i.balance) },
                ]} />
                <div className="border-t border-slate-100 px-4 py-2 text-[12px] font-bold uppercase text-slate-500">Payments</div>
                <Table rows={d.payments} empty="No payments yet." columns={[
                  { key: "date", label: "Date", render: (p: any) => fmtDate(p.date) }, { key: "method", label: "Method" },
                  { key: "for", label: "For", render: (p: any) => (p.invoiceId ? "Invoice" : p.quoteId ? "Deposit" : "Credit") },
                  { key: "amount", label: "Amount", align: "right", render: (p: any) => fmt$(p.amount) },
                ]} />
              </div>
            )}
          </Card>
          <Card title="Activity and notes"><Activity items={d.activity} clientId={c.id} onAdded={reload} /></Card>
        </div>
        <div className="space-y-5">
          <Card title="Contact">
            <div className="space-y-2 text-[14px]">
              {c.phone && <a href={`tel:${c.phone}`} className="flex items-center gap-2 text-slate-700 hover:underline"><Phone size={15} className="text-slate-400" />{c.phone}</a>}
              {c.phone2 && <a href={`tel:${c.phone2}`} className="flex items-center gap-2 text-slate-700 hover:underline"><Phone size={15} className="text-slate-400" />{c.phone2}</a>}
              {c.email && <a href={`mailto:${c.email}`} className="flex items-center gap-2 text-slate-700 hover:underline"><Mail size={15} className="text-slate-400" />{c.email}</a>}
              {c.email2 && <a href={`mailto:${c.email2}`} className="flex items-center gap-2 text-slate-700 hover:underline"><Mail size={15} className="text-slate-400" />{c.email2}</a>}
            </div>
            <KV rows={[["Lead source", c.source], ["Client since", fmtDate(c.createdAt.slice(0, 10), true)], ...(boot?.settings.customFields ?? []).filter((f) => f.entity === "client").map((f): [string, string] => [f.label, c.custom?.[f.id]])]} />
          </Card>
          <Card title={`Properties (${c.properties.length})`}>
            <ul className="space-y-3">
              {c.properties.map((p: any) => (
                <li key={p.id} className="text-[14px]">
                  <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr(p))}`} className="flex items-start gap-2 text-slate-700 hover:underline"><MapPin size={15} className="mt-0.5 shrink-0 text-slate-400" />{addr(p)}</a>
                  {p.notes && <div className="ml-6 text-[12.5px] text-slate-500">{p.notes}</div>}
                </li>
              ))}
            </ul>
          </Card>
          <Card title="Billing">
            <KV rows={[["Balance", <span key="b" className={d.balance > 0 ? "text-rose-600" : ""}>{fmt$(d.balance)}</span>], ["Lifetime paid", fmt$(d.lifetime)]]} />
            <div className="mt-3"><Btn small onClick={() => setPay(true)}>Record a payment</Btn></div>
          </Card>
          {c.notes && <Card title="Internal notes"><p className="whitespace-pre-line text-[14px] text-slate-700">{c.notes}</p></Card>}
          <Link href={`/crm/clients/${c.id}`} className="hidden" />
        </div>
      </div>
      <ClientForm open={edit} initial={c} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); reload(); }} />
      <PaymentDialog open={pay} onClose={() => setPay(false)} onSaved={reload} preset={{ clientId: c.id, label: `Payment from ${c.name}` }} />
    </div>
  );
}
