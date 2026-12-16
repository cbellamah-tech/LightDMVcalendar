"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Archive, Mail, MapPin, MessageSquare, Plus } from "lucide-react";
import { Btn, delRec, doAct, fmt$, fmtDate, fmtWhen, Loading, Menu, Pill, run, StatusPill, Table, Tabs, timeRange, toast, useBoot, useView } from "@/components/crm/ui";
import { addr } from "@/components/crm/editors";
import { ClientEditor } from "@/components/crm/ClientEditor";
import { customText, Dashed, Facts, FilterPill, KIND, KindIcon, liveFields, METHOD_LABEL, MoreBtn, NotesPanel, RecordTop, Section } from "@/components/crm/jb";
import { TERMS } from "@/lib/crm/money";

export default function ClientPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const sp = useSearchParams();
  const isNew = id === "new";
  const { boot } = useBoot();
  const { data: d, reload } = useView<any>(isNew ? null : "client", { id });
  const [edit, setEdit] = useState(isNew || sp.get("edit") === "1");
  const [tab, setTab] = useState("info");
  const [work, setWork] = useState("all");
  const [workStatus, setWorkStatus] = useState("active");
  const [key, setKey] = useState(0);
  useEffect(() => { setEdit(isNew || sp.get("edit") === "1"); }, [isNew, sp]);
  if (isNew || (edit && d)) {
    return <ClientEditor key={key} initial={isNew ? { firstName: sp.get("name")?.split(" ")[0], lastName: sp.get("name")?.split(" ").slice(1).join(" ") } : d.client}
      onCancel={() => (isNew ? router.push("/crm/clients") : (setEdit(false), router.replace(`/crm/clients/${id}`)))}
      onSaved={(c, again) => { if (again) { setKey((k) => k + 1); return; } if (isNew) router.replace(`/crm/clients/${c.id}`); else { setEdit(false); router.replace(`/crm/clients/${id}`); reload(); } }} />;
  }
  if (!d || !boot) return <Loading />;
  const c = d.client;
  const bins = d.bins;
  const copyHub = async () => { const r = await doAct("client.hubLink", { id: c.id }); await navigator.clipboard.writeText(r.link).catch(() => {}); toast("Client hub link copied"); };
  const done = (v: any) => ["converted", "archived", "completed", "paid", "void"].includes(v.key);
  const items = [
    ...d.requests.map((x: any) => ({ id: x.id, kind: "request", href: `/crm/requests/${x.id}`, label: `Request #${x.num}`, sub: x.title, date: x.createdAt.slice(0, 10), view: x.view, amount: undefined })),
    ...d.quotes.map((x: any) => ({ id: x.id, kind: "quote", href: `/crm/quotes/${x.id}`, label: `Quote #${x.num}`, sub: x.title, date: x.createdAt.slice(0, 10), view: x.view, amount: x.total })),
    ...d.jobs.map((x: any) => ({ id: x.id, kind: "job", href: `/crm/jobs/${x.id}`, label: `Job #${x.num}`, sub: x.title, date: x.startDate || x.createdAt.slice(0, 10), view: x.view, amount: x.total })),
    ...d.invoices.map((x: any) => ({ id: x.id, kind: "invoice", href: `/crm/invoices/${x.id}`, label: `Invoice #${x.num}`, sub: x.subject, date: x.issueDate || x.createdAt.slice(0, 10), view: x.view, amount: x.total })),
  ].filter((x) => (work === "all" || x.kind === work) && (workStatus === "all" || !done(x.view))).sort((a, b) => b.date.localeCompare(a.date));
  const count = (k: string) => (d[k + "s"] as any[]).length;
  const upcoming = d.visits.filter((v: any) => !v.completedAt && v.date >= boot.today).sort((a: any, b: any) => a.date.localeCompare(b.date));
  const media = [
    ...d.requests.flatMap((r: any) => (r.images ?? []).map((u: string) => ({ url: u, label: `Request #${r.num}`, href: `/crm/requests/${r.id}` }))),
    ...d.quotes.flatMap((q: any) => [q.introImage, ...q.items.map((l: any) => l.imageUrl)].filter(Boolean).map((u: string) => ({ url: u, label: `Quote #${q.num}`, href: `/crm/quotes/${q.id}` }))),
  ].filter((x, i, a) => a.findIndex((y) => y.url === x.url) === i);
  const comms = d.activity.filter((a: any) => ["sent", "viewed", "approved", "changes", "payment", "refund", "reminder"].includes(a.kind));
  return (
    <div>
      <div className="crm-rec grid gap-5">
        <div className="min-w-0 space-y-5">
          <RecordTop extra={<>{c.email && <a href={`mailto:${c.email}`} title="Email client" aria-label="Email client" className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--crm-line)] bg-white text-[var(--crm-accent)] hover:bg-[#F7F6F3]"><Mail size={18} /></a>}
          {c.phone && <a href={`sms:${c.phone.replace(/[^\d+]/g, "")}`} title="Text client" aria-label="Text client" className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--crm-line)] bg-white text-[var(--crm-accent)] hover:bg-[#F7F6F3]"><MessageSquare size={18} /></a>}
          <MoreBtn items={[
            { label: "Client statement", href: `/crm/clients/${c.id}/statement` },
            { label: "Copy client hub link", onClick: copyHub },
            { label: "Log in as client (open client hub)", onClick: async () => { const r = await doAct("client.hubLink", { id: c.id }); window.open(r.link, "_blank"); } },
            { label: "Make a new hub link (old one stops working)", onClick: async () => { if (confirm("The old link will stop working. Make a new one?")) await run(() => doAct("client.newHubLink", { id: c.id }), "New link made"); } },
            { divider: true, label: "" },
            { label: c.archived ? "Unarchive client" : "Archive client", onClick: async () => { await run(() => doAct("client.archive", { id: c.id, undo: c.archived })); reload(); } },
            { label: "Delete client", danger: true, onClick: async () => { if (!confirm("Delete this client for good?")) return; const ok = await run(() => delRec("clients", c.id), "Client deleted"); if (ok) router.push("/crm/clients"); } },
          ]} />
          <Menu primary label={<><Plus size={18} /> Create</>} items={[
            { label: "Request", href: `/crm/requests/new?client=${c.id}`, icon: <KindIcon plain kind="request" size={20} /> },
            { label: "Quote", href: `/crm/quotes/new?client=${c.id}`, icon: <KindIcon plain kind="quote" size={20} /> },
            { label: "Job", href: `/crm/jobs/new?client=${c.id}`, icon: <KindIcon plain kind="job" size={20} /> },
            { label: "Invoice", href: `/crm/invoices/new?client=${c.id}`, icon: <KindIcon plain kind="invoice" size={20} /> },
            { label: "Collect Payment", href: `/crm/payments/collect?client=${c.id}`, icon: <KindIcon plain kind="payment" size={20} /> },
          ]} /></>} onEdit={() => setEdit(true)} kind="client" status={<>{c.archived ? <Pill>Archived</Pill> : d.lead ? <Pill tone="amber">Lead</Pill> : <Pill tone="green">Active</Pill>}{c.tags.map((t: string) => <Pill key={t} tone="blue">{t}</Pill>)}</>}
            title={<>{c.title ? `${c.title} ` : ""}{c.name}{c.companyName && !c.useCompany && <span className="block text-[16px] font-semibold text-slate-500">{c.companyName}</span>}</>}
            left={<Facts rows={[
              ["Main phone", c.phone ? <a href={`tel:${c.phone}`} className="text-[#1D4380] underline">{c.phone}</a> : "—"],
              ["Other phone", c.phone2],
              ["Email", c.email ? <a href={`mailto:${c.email}`} className="break-all text-[#1D4380] underline">{c.email}</a> : "—"],
              ["Other email", c.email2],
              ["Bin number", bins.bin ? <span className="font-bold">{bins.bin}{bins.bins.length > 1 ? <span className="font-normal text-slate-500"> (also {bins.bins.filter((b: string) => b !== bins.bin).join(", ")})</span> : null}</span> : <button className="crm-link" onClick={() => setEdit(true)}>Add bin</button>],
            ]} />}
            facts={[
              ["Payment terms", TERMS.find((t) => t.id === (c.paymentTerms || boot.settings.defaultTerms))?.label + (c.paymentTerms ? "" : " (default)")],
              ["Lead source", c.source],
              ["Ask for a review", c.askReview ? "Yes" : "No"],
              ["Client since", fmtDate(c.createdAt.slice(0, 10), true)],
              ...liveFields(boot.settings.customFields, "client").map((f): [string, string] => [f.label, customText(f, c.custom?.[f.id])]),
            ]} />

          <div>
            <Tabs value={tab} onChange={setTab} tabs={[{ id: "info", label: "Client information" }, { id: "comms", label: "Communication", count: comms.length }, { id: "files", label: "Files and media", count: media.length }]} />
            {tab === "comms" && (!comms.length ? <div className="pb-5 text-[14px] text-slate-500">Quotes and invoices you send, and what the client does with them, show here.</div> : (
              <ul className="space-y-2.5 pb-5">{comms.map((a: any) => <li key={a.id} className="text-[14px]"><div className="text-slate-800">{a.text}</div><div className="text-[12px] text-slate-500">{fmtWhen(a.at)}{a.who ? ` · ${a.who}` : ""}</div></li>)}</ul>
            ))}
            {tab === "files" && (!media.length ? <div className="pb-5 text-[14px] text-slate-500">Images on this client&apos;s requests and quotes show here.</div> : (
              <div className="flex flex-wrap gap-3 pb-5">{media.map((m: any) => <Link key={m.url} href={m.href} className="block w-28 text-[12px] text-slate-500"><img src={m.url} alt="" className="h-28 w-28 rounded-md border object-cover" />{m.label}</Link>)}</div>
            ))}
            {tab === "info" && (
              <div className="space-y-6 pb-5">
                <Section title="Properties" pad={false} actions={<button onClick={() => setEdit(true)} title="Add or change properties" aria-label="Add property" className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--crm-line)] text-[var(--crm-accent)] hover:bg-[#EEECE7]"><Plus size={18} /></button>}>
                  {c.properties.length ? c.properties.map((p: any, i: number) => (
                    <div key={p.id} className="border-t border-[var(--crm-line)] px-4 py-3 text-[14px] first:border-t-0 sm:px-6">
                      <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr(p))}`} className="font-semibold text-[var(--crm-ink)] underline">{addr(p)}</a>
                      <div className="text-[var(--crm-muted)]">{i === 0 ? "Primary address" : "Property"}</div>
                      {p.notes && <div className="mt-1 text-[13px] text-amber-800">{p.notes}</div>}
                    </div>
                  )) : <div className="px-4 pb-4 text-[14px] text-[var(--crm-muted)] sm:px-6">No properties yet. <button className="crm-link" onClick={() => setEdit(true)}>Add a property</button></div>}
                  {c.billing?.street1 && <div className="border-t border-[var(--crm-line)] px-4 py-3 text-[14px] sm:px-6"><div className="font-semibold text-[var(--crm-ink)]">{addr(c.billing)}</div><div className="text-[var(--crm-muted)]">Billing address</div></div>}
                </Section>
                {(c.contacts ?? []).length > 0 && (
                  <div><h3 className="mb-2 text-[16px] font-extrabold text-[var(--crm-ink)]">Contacts</h3>
                    <ul className="divide-y divide-[var(--crm-line)] rounded-lg border border-[var(--crm-line)]">{c.contacts.map((x: any) => <li key={x.id} className="flex flex-wrap gap-x-4 px-3 py-2 text-[14px]"><b>{x.name}</b>{x.role && <span className="text-slate-500">{x.role}</span>}{x.phone && <a href={`tel:${x.phone}`} className="hover:underline">{x.phone}</a>}{x.email && <a href={`mailto:${x.email}`} className="hover:underline">{x.email}</a>}</li>)}</ul>
                  </div>
                )}
                <div>
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="text-[16px] font-extrabold text-[var(--crm-ink)]">Work overview</h3>
                    <div className="flex flex-wrap gap-2">
                      <FilterPill label="Status" value={workStatus} onChange={setWorkStatus} options={[{ id: "active", label: "Active" }, { id: "all", label: "All" }]} />
                      {(["all", "request", "quote", "job", "invoice"] as const).map((k) => <button key={k} onClick={() => setWork(k)} className={`rounded-full border px-3 py-1.5 text-[13px] font-semibold ${work === k ? "border-[#1D4380] bg-[#E6ECF6] text-[#0B1F3D]" : "border-[#CFD3DA] text-slate-600"}`}>{k === "all" ? "All" : `${KIND[k].label}s (${count(k)})`}</button>)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-[var(--crm-line)]">
                    <Table rows={items} href={(x) => x.href} empty={workStatus === "active" ? "Nothing open. Switch Status to All to see past work." : "No work yet."} columns={[
                      { key: "label", label: "Item", render: (x) => <span className="flex items-center gap-2.5"><KindIcon kind={x.kind} size={26} /><span><span className="block font-semibold text-slate-900">{x.label}</span><span className="text-[12.5px] text-slate-500">{x.sub}</span></span></span> },
                      { key: "date", label: "Date", render: (x) => fmtDate(x.date) },
                      { key: "status", label: "Status", render: (x) => <StatusPill v={x.view} /> },
                      { key: "amount", label: "Amount", align: "right", render: (x) => (x.amount != null ? fmt$(x.amount) : "") },
                    ]} />
                  </div>
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between"><h3 className="text-[16px] font-extrabold text-[var(--crm-ink)]">Billing history</h3><Btn small href={`/crm/payments/collect?client=${c.id}`}>Collect Payment</Btn></div>
                  <div className="rounded-lg border border-[var(--crm-line)]">
                    <Table rows={[...d.invoices.map((i: any) => ({ ...i, _k: "inv", _date: i.issueDate || i.createdAt.slice(0, 10) })), ...d.payments.map((p: any) => ({ ...p, _k: "pay", _date: p.date }))].sort((a, b) => b._date.localeCompare(a._date))} empty="No invoices or payments yet."
                      href={(x: any) => (x._k === "inv" ? `/crm/invoices/${x.id}` : x.invoiceId ? `/crm/invoices/${x.invoiceId}` : "/crm/payments")} columns={[
                      { key: "_date", label: "Date", render: (x: any) => fmtDate(x._date) },
                      { key: "type", label: "Type", render: (x: any) => x._k === "inv" ? <span>Invoice #{x.num} <span className="text-slate-500">{x.subject}</span></span> : <span>{x.amount < 0 ? "Refund" : "Payment"} <span className="text-slate-500">{METHOD_LABEL[x.method] || x.method}{x.status === "pending" ? " · pending" : x.status === "failed" ? " · failed" : ""}</span></span> },
                      { key: "status", label: "", render: (x: any) => (x._k === "inv" ? <StatusPill v={x.view} /> : null) },
                      { key: "amount", label: "Total", align: "right", render: (x: any) => (x._k === "inv" ? fmt$(x.total) : <span className="text-emerald-700">-{fmt$(x.amount)}</span>) },
                    ]} />
                  </div>
                </div>
                <div>
                  <div className="mb-2 flex items-center justify-between"><h3 className="text-[16px] font-extrabold text-[var(--crm-ink)]">Schedule</h3><Btn small href={`/crm/jobs/new?client=${c.id}`}>New Job</Btn></div>
                  {!upcoming.length ? <Dashed text="No upcoming visits for this client." /> : (
                    <ul className="divide-y divide-[var(--crm-line)] rounded-lg border border-[var(--crm-line)]">{upcoming.slice(0, 10).map((v: any) => <li key={v.id}><Link href={v.jobId ? `/crm/jobs/${v.jobId}` : "/crm/schedule"} className="flex justify-between gap-3 px-3 py-2 text-[14px] hover:bg-slate-50"><span className="font-semibold">{v.title}</span><span className="text-slate-600">{fmtDate(v.date, true)} · {timeRange(v.startTime, v.endTime)}</span></Link></li>)}</ul>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-5">
          <Section title="Overview">
            <dl className="text-[14px]">
              <div className="flex justify-between border-b border-[var(--crm-line)] py-2"><dt className="text-slate-600">Lifetime value</dt><dd className="font-bold">{fmt$(d.lifetime)}</dd></div>
              <div className="flex justify-between border-b border-[var(--crm-line)] py-2"><dt className="text-slate-600">Total paid</dt><dd className="font-bold">{fmt$(d.paid)}</dd></div>
              <div className="flex justify-between py-2"><dt className="text-slate-600">Current balance</dt><dd className={`font-bold ${d.balance > 0.004 ? "text-rose-600" : ""}`}>{fmt$(d.balance)}</dd></div>
            </dl>
          </Section>
          <Section title="Bin">
            {bins.bin ? (
              <div>
                <div className="crm-display text-[34px] font-extrabold leading-none text-[var(--crm-ink)]">{bins.bin}</div>
                <div className="mt-1 text-[12.5px] text-slate-500">{bins.source === "typed" ? "Typed on this client" : "From the app's customer records"}{bins.bins.length > 1 ? ` · also listed: ${bins.bins.filter((b: string) => b !== bins.bin).join(", ")}` : ""}</div>
              </div>
            ) : <Dashed text="No bin on file." action={<Btn small onClick={() => setEdit(true)}>Add bin number</Btn>} />}
          </Section>
          <Section title="Tags" actions={<Btn small onClick={() => setEdit(true)}>Edit</Btn>}>
            {c.tags.length ? <div className="flex flex-wrap gap-1.5">{c.tags.map((t: string) => <Pill key={t} tone="blue">{t}</Pill>)}</div> : <div className="text-[14px] text-slate-500">No tags.</div>}
          </Section>
          {c.notes && <Section title="Internal notes"><p className="whitespace-pre-line text-[14px] text-slate-700">{c.notes}</p></Section>}
          <NotesPanel items={d.activity} clientId={c.id} onAdded={reload} />
        </div>
      </div>
    </div>
  );
}
