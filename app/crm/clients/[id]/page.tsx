"use client";

import { dur } from "@/lib/takedown/times";
import { PhotosPanel } from "@/components/crm/Photos";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Archive, Mail, MapPin, MessageSquare, Plus, Star } from "lucide-react";
import { Btn, delRec, doAct, fmt$, fmtDate, fmtWhen, Loading, Menu, Pill, run, StatusPill, Table, Tabs, timeRange, toast, useBoot, useView } from "@/components/crm/ui";
import { addr } from "@/components/crm/editors";
import { ClientEditor } from "@/components/crm/ClientEditor";
import { customText, Dashed, Facts, FilterPill, IconBtn, KIND, KindIcon, liveFields, Tag, METHOD_LABEL, MoreBtn, NotesPanel, RecordTop, Section } from "@/components/crm/jb";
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
          <RecordTop extra={<>{c.email && <a href={`mailto:${c.email}`} title="Email client" aria-label="Email client" className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--crm-line)] bg-white text-[var(--crm-accent)] hover:bg-[#EEECE7]"><Mail size={18} /></a>}
          {c.phone && <a href={`sms:${c.phone.replace(/[^\d+]/g, "")}`} title="Text client" aria-label="Text client" className="flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--crm-line)] bg-white text-[var(--crm-accent)] hover:bg-[#EEECE7]"><MessageSquare size={18} /></a>}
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
            { label: "Warranty / repair call", icon: <KindIcon plain kind="job" size={20} />, onClick: async () => {
              const what = prompt("What needs fixing? (books a visit for the next workday)");
              if (!what?.trim()) return;
              const r: any = await run(() => doAct("client.serviceCall", { id: c.id, details: what }));
              if (r?.jobId) { toast(`${r.warranty ? "Warranty" : "Service"} visit booked for ${r.date}`); router.push(`/crm/jobs/${r.jobId}`); }
            } },
          ]} /></>} onEdit={() => setEdit(true)} kind="client" status={<>{c.archived ? <Pill>Archived</Pill> : d.lead ? <Pill tone="amber">Lead</Pill> : <Pill tone="green">Active</Pill>}{c.tags.map((t: string) => <Pill key={t} tone="blue">{t}</Pill>)}</>}
            title={<>{c.title ? `${c.title} ` : ""}{c.name}<button title={c.starred ? "Priority client (goes first on routes). Tap to unstar" : "Star as a priority client (goes first on routes)"} className="ml-2 inline-flex align-middle" onClick={async () => { if (await run(() => doAct("client.star", { id: c.id, undo: !!c.starred }))) reload(); }}><Star size={22} className={c.starred ? "fill-amber-400 text-amber-400" : "text-[#C3C9CD] hover:text-amber-400"} /></button>{c.companyName && !c.useCompany && <span className="block text-[16px] font-semibold text-[var(--crm-muted)]">{c.companyName}</span>}<span className="mt-1 block text-[16px] font-bold text-[var(--crm-text)]">{bins.bin ? <>Bin <span className="text-[var(--crm-ink)]">{bins.bin}</span>{bins.bins.length > 1 ? <span className="font-normal text-[var(--crm-muted)]"> (also {bins.bins.filter((b: string) => b !== bins.bin).join(", ")})</span> : null}</> : <button className="crm-link text-[14px] font-semibold" onClick={() => setEdit(true)}>Add bin number</button>}</span></>}
            left={<Facts rows={[
              ["Main phone", c.phone ? <a href={`tel:${c.phone}`} className="text-[#1D4380] underline">{c.phone}</a> : "—"],
              ["Other phone", c.phone2],
              ["Email", c.email ? <a href={`mailto:${c.email}`} className="break-all text-[#1D4380] underline">{c.email}</a> : "—"],
              ["Other email", c.email2],
              ["Bin number", bins.bin ? <span className="font-bold">{bins.bin}{bins.bins.length > 1 ? <span className="font-normal text-[var(--crm-muted)]"> (also {bins.bins.filter((b: string) => b !== bins.bin).join(", ")})</span> : null}</span> : <button className="crm-link" onClick={() => setEdit(true)}>Add bin</button>],
            ]} />}
            facts={[
              ...(d.household && boot.me.owner ? [["Customer history", <Link key="h" href={`/customers/${d.household}`} className="crm-link">Every season, text and note</Link>] as [string, any]] : []),
              ["Payment terms", TERMS.find((t) => t.id === (c.paymentTerms || boot.settings.defaultTerms))?.label + (c.paymentTerms ? "" : " (default)")],
              ["Lead source", c.source],
              ["Lifetime value", fmt$(d.referrals?.lifetime ?? 0)],
              ...(d.referrals?.by ? [["Referred by", <span key="rb"><Link className="crm-link" href={`/crm/clients/${d.referrals.by.id}`}>{d.referrals.by.name}</Link>{d.referrals.via === "link" ? " (link)" : ""}</span>] as [string, any]] : []),
              ...(d.referrals?.count ? [["Referrals", `${d.referrals.count} client${d.referrals.count === 1 ? "" : "s"} · ${fmt$(d.referrals.value)} paid`] as [string, any]] : []),
              ["Ask for a review", c.askReview ? "Yes" : "No"],
              ["Client since", fmtDate(c.createdAt.slice(0, 10), true)],
              ...liveFields(boot.settings.customFields, "client").map((f): [string, string] => [f.label, customText(f, c.custom?.[f.id])]),
            ]} />

          <div>
            <Tabs value={tab} onChange={setTab} tabs={[{ id: "info", label: "Client information" }, { id: "comms", label: "Communication", count: comms.length }, { id: "files", label: "Files and media", count: media.length }]} />
            {tab === "comms" && (!comms.length ? <div className="pb-5 text-[14px] text-[var(--crm-muted)]">Quotes and invoices you send, and what the client does with them, show here.</div> : (
              <ul className="space-y-2.5 pb-5">{comms.map((a: any) => <li key={a.id} className="text-[14px]"><div className="text-[var(--crm-ink)]">{a.text}</div><div className="text-[12px] text-[var(--crm-muted)]">{fmtWhen(a.at)}{a.who ? ` · ${a.who}` : ""}</div></li>)}</ul>
            ))}
            {tab === "files" && (!media.length ? <div className="pb-5 text-[14px] text-[var(--crm-muted)]">Images on this client&apos;s requests and quotes show here.</div> : (
              <div className="flex flex-wrap gap-3 pb-5">{media.map((m: any) => <Link key={m.url} href={m.href} className="block w-28 text-[12px] text-[var(--crm-muted)]"><img src={m.url} alt="" className="h-28 w-28 rounded-md border object-cover" />{m.label}</Link>)}</div>
            ))}
            {tab === "info" && (
              <div className="space-y-6 pb-5">
                <Section title="Properties" pad={false} actions={<IconBtn label="Add property" onClick={() => setEdit(true)}><Plus size={20} /></IconBtn>}>
                  {c.properties.length ? c.properties.map((p: any, i: number) => (
                    <div key={p.id} className="border-t border-[var(--crm-line)] px-4 py-3 text-[14px] leading-[18px]">
                      <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr(p))}`} className="font-bold text-[var(--crm-ink)] underline">{addr(p)}</a>
                      <div className="text-[var(--crm-muted)]">{i === 0 ? "Primary address" : "Property"}</div>
                      {p.notes && <div className="mt-1 text-[13px] text-amber-800">{p.notes}</div>}
                    </div>
                  )) : <div className="px-4 pb-4 text-[14px] text-[var(--crm-muted)]">No properties yet. <button className="crm-link" onClick={() => setEdit(true)}>Add a property</button></div>}
                  {c.billing?.street1 && <div className="border-t border-[var(--crm-line)] px-4 py-3 text-[14px] leading-[18px]"><div className="font-bold text-[var(--crm-ink)]">{addr(c.billing)}</div><div className="text-[var(--crm-muted)]">Billing address</div></div>}
                </Section>
                {(c.contacts ?? []).length > 0 && (
                  <div><h3 className="mb-2 text-[16px] font-extrabold text-[var(--crm-ink)]">Contacts</h3>
                    <ul className="divide-y divide-[var(--crm-line)] rounded-lg border border-[var(--crm-line)]">{c.contacts.map((x: any) => <li key={x.id} className="flex flex-wrap gap-x-4 px-3 py-2 text-[14px]"><b>{x.name}</b>{x.role && <span className="text-[var(--crm-muted)]">{x.role}</span>}{x.phone && <a href={`tel:${x.phone}`} className="hover:underline">{x.phone}</a>}{x.email && <a href={`mailto:${x.email}`} className="hover:underline">{x.email}</a>}</li>)}</ul>
                  </div>
                )}
                <Section title="Work overview" pad={false} actions={<IconBtn label="Add a new work item" href={`/crm/quotes/new?client=${c.id}`}><Plus size={20} /></IconBtn>}>
                  <div className="px-4 pb-4"><div className="flex flex-wrap gap-2">
                      <FilterPill label="Status" value={workStatus} onChange={setWorkStatus} options={[{ id: "active", label: "Active" }, { id: "all", label: "All" }]} />
                      {(["request", "quote", "job", "invoice"] as const).map((k) => { const I = KIND[k].icon; return <button key={k} onClick={() => setWork(work === k ? "all" : k)} title={`${count(k)}`} className={`inline-flex h-10 items-center gap-2 rounded-[20px] border border-[var(--crm-line)] px-4 text-[14px] leading-[18px] text-[var(--crm-ink)] ${work === k ? "bg-[#DCDAD5]" : "bg-white hover:border-[#B8BFC3]"}`}><I size={24} strokeWidth={1.5} style={{ color: KIND[k].color }} />{KIND[k].label}s</button>; })}
                    </div></div>
                  <Table headBold rows={items} href={(x) => x.href} empty={workStatus === "active" ? "Nothing open. Switch Status to All to see past work." : "No work yet."} columns={[
                      { key: "label", label: "Item", render: (x) => <span className="flex items-start gap-2"><KindIcon kind={x.kind} size={24} plain /><span><span className="block font-bold">{x.label}</span><span className="block leading-[18px] text-[var(--crm-muted)]">{x.sub}</span></span></span> },
                      { key: "date", label: "Date", render: (x) => fmtDate(x.date) },
                      { key: "status", label: "Status", render: (x) => <StatusPill v={x.view} /> },
                      { key: "amount", label: "Amount", align: "right", render: (x) => (x.amount != null ? fmt$(x.amount) : "") },
                    ]} />
                </Section>
                <Section title="Billing history" pad={false} actions={<Btn href={`/crm/payments/collect?client=${c.id}`}>Collect Payment</Btn>}>
                  <div>
                    <Table headBold rows={[...d.invoices.map((i: any) => ({ ...i, _k: "inv", _date: i.issueDate || i.createdAt.slice(0, 10) })), ...d.payments.map((p: any) => ({ ...p, _k: "pay", _date: p.date }))].sort((a, b) => b._date.localeCompare(a._date))} empty="No invoices or payments yet."
                      href={(x: any) => (x._k === "inv" ? `/crm/invoices/${x.id}` : x.invoiceId ? `/crm/invoices/${x.invoiceId}` : "/crm/payments")} columns={[
                      { key: "_date", label: "Date", render: (x: any) => fmtDate(x._date) },
                      { key: "type", label: "Type", render: (x: any) => x._k === "inv" ? <span>Invoice #{x.num} <span className="text-[var(--crm-muted)]">{x.subject}</span></span> : <span>{x.amount < 0 ? "Refund" : "Payment"} <span className="text-[var(--crm-muted)]">{METHOD_LABEL[x.method] || x.method}{x.status === "pending" ? " · pending" : x.status === "failed" ? " · failed" : ""}</span></span> },
                      { key: "status", label: "", render: (x: any) => (x._k === "inv" ? <StatusPill v={x.view} /> : null) },
                      { key: "amount", label: "Total", align: "right", render: (x: any) => (x._k === "inv" ? fmt$(x.total) : <span className="text-emerald-700">-{fmt$(x.amount)}</span>) },
                    ]} />
                  </div>
                </Section>
                <PhotosPanel target={{ clientId: c.id }} title="Photos" defaultPhase="takedown" markupTitle={[bins.bin, c.lastName || c.name.split(" ").pop()].filter(Boolean).join("-")} extra={(d.drivePhotos ?? []).map((x: any) => ({ id: `drive_${x.fileId}`, drive: true, url: x.link, thumb: x.thumb, kind: "photo", phase: "takedown", label: `${x.year || ""} takedown${x.sure ? "" : " (possible)"}`.trim(), caption: x.title.replace(/\.[a-z0-9]{2,5}$/i, ""), year: x.year }))} />
                <Section title="Client schedule" pad={!upcoming.length} actions={<IconBtn label="Add scheduled item" href={`/crm/jobs/new?client=${c.id}`}><Plus size={20} /></IconBtn>}>
                  {!upcoming.length ? <Dashed text="No upcoming visits for this client." /> : (
                    <ul className="divide-y divide-[var(--crm-line)] border-t border-[var(--crm-line)]">{upcoming.slice(0, 10).map((v: any) => <li key={v.id}><Link href={v.jobId ? `/crm/jobs/${v.jobId}` : "/crm/schedule"} className="flex justify-between gap-3 px-4 py-3 text-[14px] hover:bg-[#EEECE7]"><span className="font-bold">{v.title}</span><span>{fmtDate(v.date, true)} · {timeRange(v.startTime, v.endTime)}</span></Link></li>)}</ul>
                  )}
                </Section>
              </div>
            )}
          </div>
        </div>

        <div className="space-y-5">
          <article className="rounded-lg border border-[var(--crm-line)] bg-white p-4">
            <div className="text-[16px] font-bold leading-[21px] text-[var(--crm-ink)]">Overview</div>
            {([["Lifetime value", d.lifetime, ""], ["Total paid", d.paid, ""], ["Current balance", d.balance, `/crm/clients/${c.id}/statement`]] as [string, number, string][]).map(([k, v, h]) => (
              <div key={k} className="mt-4">
                {h ? <Link href={h} className={`block text-[24px] font-bold leading-[27px] hover:underline ${v > 0.004 && k === "Current balance" ? "text-[#D24232]" : "text-[var(--crm-ink)]"}`}>{fmt$(v)}</Link> : <div className="text-[24px] font-bold leading-[27px] text-[var(--crm-ink)]">{fmt$(v)}</div>}
                <div className="text-[12px] leading-[14px] text-[var(--crm-muted)]">{k}</div>
              </div>
            ))}
          </article>
          <Section title="Bin">
            {bins.bin ? (
              <div>
                <div className="crm-display text-[34px] font-extrabold leading-none text-[var(--crm-ink)]">{bins.bin}</div>
                <div className="mt-1 text-[12px] text-[var(--crm-muted)]">{bins.source === "typed" ? "Typed on this client" : "From the app's customer records"}{bins.bins.length > 1 ? ` · also listed: ${bins.bins.filter((b: string) => b !== bins.bin).join(", ")}` : ""}</div>
              </div>
            ) : <Dashed text="No bin on file." action={<Btn small onClick={() => setEdit(true)}>Add bin number</Btn>} />}
          </Section>
          <TakedownData clientId={c.id} name={c.name} addresses={c.properties.map((p: any) => addr(p)).filter(Boolean)} />
          <NextYearNotes name={c.name} addresses={c.properties.map((p: any) => addr(p)).filter(Boolean)} />
          <Section title="Tags" actions={<IconBtn label="Add tag" onClick={() => setEdit(true)}><Plus size={20} /></IconBtn>}>
            {c.tags.length ? <div className="flex flex-wrap gap-1.5">{c.tags.map((t: string) => <Tag key={t}>{t}</Tag>)}</div> : <div className="text-[14px] leading-[18px] text-[var(--crm-muted)]">This client has no tags</div>}
          </Section>
          {c.notes && <Section title="Internal notes"><p className="whitespace-pre-line text-[14px] text-[var(--crm-text)]">{c.notes}</p></Section>}
          <NotesPanel items={d.activity} clientId={c.id} onAdded={reload} />
        </div>
      </div>
    </div>
  );
}

/** What the takedown crew saved for next year at this client's houses (outlet photo and spot, power, access, notes). */
function NextYearNotes({ name, addresses }: { name: string; addresses: string[] }) {
  const [h, setH] = useState<{ address: string; notes: { outlet?: string; outletPhotos: string[]; power?: string; access?: string; notes?: string; by?: string; at?: number } }[] | null>(null);
  const key = addresses.join("|");
  useEffect(() => {
    if (!addresses.length) { setH([]); return; }
    fetch("/api/crm/house", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, addresses }) }).then((r) => r.json()).then((j) => setH(j.houses ?? [])).catch(() => setH([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, key]);
  if (!h?.length) return null;
  return (
    <Section title="For next year">
      {h.map(({ address, notes: n }) => (
        <div key={address} className="space-y-1 text-[14px]">
          {h.length > 1 && <div className="font-bold text-[var(--crm-ink)]">{address}</div>}
          {n.outletPhotos.length > 0 && <div className="flex flex-wrap gap-2">{n.outletPhotos.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="Outlet" className="h-16 w-16 rounded object-cover" /></a>)}</div>}
          {n.outlet && <div><b>Outlet:</b> {n.outlet}</div>}
          {n.power && <div><b>Timer and power:</b> {n.power}</div>}
          {n.access && <div><b>Access:</b> {n.access}</div>}
          {n.notes && <div><b>Notes:</b> {n.notes}</div>}
          {n.at && <div className="text-[12px] text-[var(--crm-muted)]">{n.by ? `${n.by}, ` : ""}{new Date(n.at).toLocaleDateString()}</div>}
        </div>
      ))}
    </Section>
  );
}

type TD = { id: string; title: string; address: string; bin: string | null; jobNumber: number | null; arrivedAt: number | null; completedAt: number | null; minutes?: number | null; gps?: boolean; completedBy: string | null;
  lines: { name: string; qty: number; down: number; leave: boolean }[]; items: { id: string; text: string; done: boolean; by: string | null; photos: string[]; note: string | null }[] };

/** This season's takedown as the crew filled it in: pieces down, photos and markups, notes, who and when. */
function TakedownData({ clientId, name, addresses }: { clientId: string; name: string; addresses: string[] }) {
  const [t, setT] = useState<TD[] | null>(null);
  const key = addresses.join("|");
  useEffect(() => {
    fetch("/api/crm/takedown-data", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ clientId, name, addresses }) }).then((r) => r.json()).then((j) => setT(j.takedowns ?? [])).catch(() => setT([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clientId, name, key]);
  if (!t?.length) return null;
  const when = (n: number | null) => (n ? new Date(n).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
  return (
    <Section title="Takedown">
      {t.map((x) => {
        const photos = x.items.flatMap((i) => i.photos);
        return (
          <div key={x.id} className="space-y-2 text-[14px]">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-[var(--crm-ink)]">{x.completedAt ? `Done ${when(x.completedAt)}${x.completedBy ? ` by ${x.completedBy}` : ""}` : x.arrivedAt ? `Started ${when(x.arrivedAt)}` : "Not started"}</span>
              {x.arrivedAt && <span className="text-[13px] text-[var(--crm-muted)]">Arrived {when(x.arrivedAt)}{x.completedAt ? ` · Done ${when(x.completedAt)}` : ""}{x.minutes != null ? ` · Takedown ${dur(x.minutes)}` : ""}{x.gps ? " (GPS)" : ""}</span>}
              <Link href={`/jobs/${x.id}`} className="crm-link text-[13px] font-semibold">Open the checklist</Link>
            </div>
            {x.lines.length > 0 && (
              <ul className="divide-y divide-[var(--crm-line)] rounded border border-[var(--crm-line)]">
                {x.lines.map((l, i) => (
                  <li key={i} className="flex justify-between gap-2 px-2 py-1"><span className="truncate">{l.name}{l.leave ? " (leave at house)" : ""}</span><span className={l.down >= l.qty ? "font-bold text-emerald-700" : "text-[var(--crm-muted)]"}>{l.down}/{l.qty}</span></li>
                ))}
              </ul>
            )}
            {photos.length > 0 && <div className="flex flex-wrap gap-2">{photos.map((u) => <a key={u} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" className="h-16 w-16 rounded object-cover" /></a>)}</div>}
            {x.items.filter((i) => i.note).map((i) => <div key={i.id}><b>{i.text}:</b> {i.note}</div>)}
            {x.items.length > 0 && <div className="text-[12px] text-[var(--crm-muted)]">Checked: {x.items.filter((i) => i.done).map((i) => i.text).join(", ") || "none yet"}</div>}
          </div>
        );
      })}
    </Section>
  );
}
