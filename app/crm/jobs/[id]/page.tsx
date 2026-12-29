"use client";

import { PhotosPanel } from "@/components/crm/Photos";
import { useEffect, useState } from "react";
import { arrivalText, renderMessage } from "@/lib/crm/messages";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Circle, Pencil, Plus, Trash2 } from "lucide-react";
import { Avatar, Btn, call, delRec, doAct, fmt$, fmtDate, hours, Input, inputCls, Loading, Modal, NumInput, Pill, run, saveRec, Select, StatusPill, Table, Tabs, Textarea, timeRange, Toggle, useBoot, useView } from "@/components/crm/ui";
import { TimeDialog } from "@/components/crm/TimeDialog";
import { addr, Assignees, ClientPicker, Draft, LineItemsEditor, MembersPicker, PropertyPicker, SendDialog, TotalsEditor } from "@/components/crm/editors";
import { ClientBlock, Dashed, Float, FormPage, HistoryPanel, LinesView, MoreBtn, NotesPanel, RecordTop, Section, SubHead, TotalsView, downloadCsv , CustomFieldInput, customText, liveFields } from "@/components/crm/jb";
import { totals as calc } from "@/lib/crm/money";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const uid = () => Math.random().toString(36).slice(2, 9);

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const router = useRouter();
  const sp = useSearchParams();
  const { boot } = useBoot();
  const { data, reload } = useView<any>(isNew ? null : "job", { id });
  const [j, setJ] = useState<any>(null);
  const [client, setClient] = useState<any>(null);
  const [editing, setEditing] = useState(isNew || sp.get("edit") === "1");
  const [extra, setExtra] = useState<any[]>([]);
  const [visit, setVisit] = useState<any>(null);
  const [timeOpen, setTimeOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [billTab, setBillTab] = useState("invoicing");
  useEffect(() => {
    if (!boot) return;
    if (isNew) {
      setJ({ title: "", kind: "one_off", billing: "on_close", assignees: [], items: [{ id: "li_first", name: "", qty: 1, unitPrice: 0, taxable: true }], checklist: [], startDate: sp.get("date") || boot.today, taxRateId: boot.settings.taxRates.find((t) => t.isDefault)?.id ?? null, salespersonId: boot.me.memberId });
      const cid = sp.get("client");
      if (cid) call(`/api/crm/rec?col=clients&id=${cid}`).then((c: any) => setClient({ ...c, name: [c.firstName, c.lastName].filter(Boolean).join(" ") || c.companyName })).catch(() => {});
    } else if (data) { setJ(data.job); setClient(data.client); }
  }, [isNew, data, boot]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!j || !boot || (!isNew && !data)) return <Loading />;
  const set = (p: any) => setJ((x: any) => ({ ...x, ...p }));
  const owner = boot.me.owner;
  const s = boot.settings;
  const save = async () => {
    if (!client) { await run(async () => { throw new Error("Select a client first."); }); return; }
    const saved: any = await run(() => saveRec("jobs", { ...j, clientId: client.id, propertyId: j.propertyId || client.properties?.[0]?.id }), "Job saved");
    if (!saved) return;
    for (const v of extra.filter((x) => x.date)) await run(() => saveRec("visits", { ...v, id: undefined, jobId: saved.id, clientId: client.id, title: v.title || saved.title, manual: true, kind: "visit" }));
    setExtra([]);
    if (isNew) { router.replace(`/crm/jobs/${saved.id}`); return; }
    setEditing(false);
    reload();
  };

  if (editing) {
    const rec = j.recurrence ?? { freq: "weekly", interval: 1, weekdays: [], count: 10 };
    const later = !j.startDate;
    return (
      <FormPage kind="job" title={isNew ? "New Job" : `Edit Job #${j.num}`}
        footer={<>
          <Btn onClick={() => (isNew ? router.push("/crm/jobs") : (setEditing(false), setJ(data.job)))}>Cancel</Btn>
          <Btn kind="primary" onClick={save}>Save Job</Btn>
        </>}>
        <Float label="Title"><Input value={j.title} onValue={(v) => set({ title: v })} aria-label="Job title" /></Float>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <div className="rounded-lg border border-[var(--crm-line)] p-3">
            <div className="mb-1.5 text-[13px] font-bold text-[var(--crm-text)]">Client</div>
            <ClientPicker value={client?.id} onChange={(c) => { setClient(c); set({ propertyId: c?.properties?.[0]?.id }); }} />
            {client && <div className="mt-2"><div className="mb-1 text-[13px] font-bold text-[var(--crm-text)]">Property address</div><PropertyPicker client={client} value={j.propertyId} onChange={(v) => set({ propertyId: v })} /></div>}
          </div>
          <div className="divide-y divide-[var(--crm-line)] border-y border-[var(--crm-line)] text-[14px]">
            <Row k="Job #">{j.num ? `#${j.num}` : <span className="text-[var(--crm-muted)]">Set when saved</span>}</Row>
            <Row k="Salesperson"><Select value={j.salespersonId} onValue={(v) => set({ salespersonId: v || undefined })} options={boot.members.filter((m) => m.active).map((m) => ({ id: m.id, label: m.name }))} placeholder="Nobody" /></Row>
            {liveFields(boot.settings.customFields, "job").map((f) => <Row key={f.id} k={f.label}><CustomFieldInput f={f} value={j.custom?.[f.id]} onChange={(v) => set({ custom: { ...(j.custom ?? {}), [f.id]: v } })} /></Row>)}
          </div>
        </div>

        <div className="mt-6 rounded-lg border border-[var(--crm-line)] p-4">
          <div className="mb-3 flex flex-wrap items-center gap-3">
            <span className="text-[12px] font-bold uppercase tracking-wide text-[var(--crm-muted)]">Schedule</span>
            <div className="flex rounded-lg border border-[#CFD3DA] p-0.5 text-[14px] font-bold">
              {[["one_off", "One-off"], ["recurring", "Recurring"]].map(([k, l]) => <button key={k} type="button" onClick={() => set({ kind: k, recurrence: k === "recurring" ? rec : null })} className={`rounded-md px-3.5 py-1 ${j.kind === k ? "bg-[#E1F1E6] text-[#1E5B32]" : "text-[var(--crm-muted)]"}`}>{l}</button>)}
            </div>
            <span className="text-[13px] text-[var(--crm-muted)]">{j.kind === "recurring" ? "Visits repeat on a schedule" : `${later ? 0 : 1 + extra.length} visit${!later && extra.length === 0 ? "" : "s"}`}</span>
          </div>
          <div className="rounded-lg border border-[var(--crm-line)] p-3">
            <div className="grid gap-3 sm:grid-cols-4">
              <Float label={j.kind === "recurring" ? "First visit" : "Date"}><input type="date" disabled={later} className={inputCls} value={j.startDate ?? ""} onChange={(e) => set({ startDate: e.target.value })} /></Float>
              <Float label="Start time"><input type="time" className={inputCls} value={j.startTime ?? ""} onChange={(e) => set({ startTime: e.target.value })} /></Float>
              <Float label="End time"><input type="time" className={inputCls} value={j.endTime ?? ""} onChange={(e) => set({ endTime: e.target.value })} /></Float>
              {j.kind === "one_off" ? <Float label="Ends (multi-day)"><input type="date" className={inputCls} value={j.endDate ?? ""} onChange={(e) => set({ endDate: e.target.value })} /></Float> : <div />}
            </div>
            <div className="mt-2 flex flex-wrap gap-4">
              <Toggle checked={later} onChange={(v) => set({ startDate: v ? undefined : boot.today })} label="Schedule later" />
              <Toggle checked={!j.startTime} onChange={(v) => set(v ? { startTime: undefined, endTime: undefined } : { startTime: "09:00", endTime: "12:00" })} label="Anytime" />
            </div>
            {j.kind === "recurring" && (
              <div className="mt-3 grid gap-3 rounded-lg bg-[#F7F7F4] p-3 sm:grid-cols-4">
                <Float label="Repeats"><select className={inputCls} value={rec.freq} onChange={(e) => set({ recurrence: { ...rec, freq: e.target.value } })}><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select></Float>
                <Float label="Every"><input type="number" min={1} className={inputCls} value={rec.interval} onChange={(e) => set({ recurrence: { ...rec, interval: Number(e.target.value) || 1 } })} /></Float>
                <Float label="Number of visits"><input type="number" min={1} className={inputCls} value={rec.count ?? ""} onChange={(e) => set({ recurrence: { ...rec, count: e.target.value === "" ? undefined : Number(e.target.value) } })} /></Float>
                <Float label="Or until"><input type="date" className={inputCls} value={rec.until ?? ""} onChange={(e) => set({ recurrence: { ...rec, until: e.target.value || undefined } })} /></Float>
                {rec.freq === "weekly" && <div className="flex flex-wrap gap-1.5 sm:col-span-4">{DAYS.map((d, i) => { const on = (rec.weekdays ?? []).includes(i); return <button type="button" key={d} onClick={() => set({ recurrence: { ...rec, weekdays: on ? rec.weekdays.filter((x: number) => x !== i) : [...(rec.weekdays ?? []), i] } })} className={`h-9 w-11 rounded-lg border text-[13px] font-semibold ${on ? "crm-accent-bg border-transparent text-white" : "border-slate-200 bg-white"}`}>{d}</button>; })}</div>}
              </div>
            )}
            <div className="mt-3"><div className="mb-1 text-[13px] font-bold text-[var(--crm-text)]">Assign</div><MembersPicker value={j.assignees} onChange={(v) => set({ assignees: v })} /></div>
            <div className="mt-3"><Textarea rows={2} placeholder="Visit instructions" value={j.instructions ?? ""} onValue={(v) => set({ instructions: v })} /></div>
          </div>
          {j.kind === "one_off" && extra.map((v, i) => (
            <div key={v.key} className="mt-3 grid gap-3 rounded-lg border border-[var(--crm-line)] p-3 sm:grid-cols-4">
              <Float label="Date"><input type="date" className={inputCls} value={v.date} onChange={(e) => setExtra(extra.map((x, k) => (k === i ? { ...x, date: e.target.value } : x)))} /></Float>
              <Float label="Start time"><input type="time" className={inputCls} value={v.startTime ?? ""} onChange={(e) => setExtra(extra.map((x, k) => (k === i ? { ...x, startTime: e.target.value } : x)))} /></Float>
              <Float label="End time"><input type="time" className={inputCls} value={v.endTime ?? ""} onChange={(e) => setExtra(extra.map((x, k) => (k === i ? { ...x, endTime: e.target.value } : x)))} /></Float>
              <button type="button" className="text-left text-[13px] font-semibold text-rose-600" onClick={() => setExtra(extra.filter((_, k) => k !== i))}>Remove visit</button>
              <Float label="Visit title" className="sm:col-span-4"><input className={inputCls} value={v.title ?? ""} onChange={(e) => setExtra(extra.map((x, k) => (k === i ? { ...x, title: e.target.value } : x)))} placeholder="e.g. Takedown" /></Float>
            </div>
          ))}
          {j.kind === "one_off" && !later && <div className="mt-3"><Btn small onClick={() => setExtra([...extra, { key: uid(), date: "", assignees: j.assignees }])}><Plus size={14} /> Add a Visit</Btn></div>}
        </div>

        <SubHead>Billing</SubHead>
        <div className="space-y-2 rounded-lg border border-[var(--crm-line)] p-4">
          <Toggle checked={j.billing !== "none"} onChange={(v) => set({ billing: v ? "on_close" : "none" })} label="Remind me to invoice when I close the job" />
          {j.billing !== "none" && <Toggle checked={j.billing === "per_visit"} onChange={(v) => set({ billing: v ? "per_visit" : "on_close" })} label="Invoice after each visit (the line items are per visit)" />}
        </div>
        <SubHead>Product / Service</SubHead>
        <LineItemsEditor items={j.items} onChange={(items) => set({ items })} showCost={owner} />
        <div className="mt-4"><TotalsEditor doc={j} onChange={set} showCost={owner} /></div>
        <SubHead>Checklist</SubHead>
        <div className="space-y-2">
          {(j.checklist ?? []).map((c: any, i: number) => (
            <div key={c.id} className="flex gap-2"><Input value={c.text} onValue={(v) => set({ checklist: j.checklist.map((x: any, k: number) => (k === i ? { ...x, text: v } : x)) })} /><button type="button" aria-label="Remove step" className="rounded p-2 text-rose-500 hover:bg-rose-50" onClick={() => set({ checklist: j.checklist.filter((_: any, k: number) => k !== i) })}><Trash2 size={15} /></button></div>
          ))}
          <Btn small onClick={() => set({ checklist: [...(j.checklist ?? []), { id: `ck_${uid()}`, text: "" }] })}><Plus size={14} /> Add a step</Btn>
        </div>
        <SubHead>Internal notes</SubHead>
        <Textarea rows={2} value={j.notes ?? ""} onValue={(v) => set({ notes: v })} placeholder="Only your team sees these" />
      </FormPage>
    );
  }

  const b = data.billing;
  const c = data.costing;
  const prop = client?.properties?.find((p: any) => p.id === j.propertyId) || client?.properties?.[0];
  const t = calc(j, s);
  const sales = boot.members.find((m) => m.id === j.salespersonId);
  const deposits = data.deposits.filter((p: any) => p.status !== "failed");
  const depTotal = deposits.reduce((a: number, p: any) => a + p.amount, 0);
  const jobLists = (s.checklists ?? []).filter((x: any) => x.useFor === "job" || x.useFor === "both");
  const hubLink = async () => { const r: any = await run(() => doAct("client.hubLink", { id: j.clientId })); return r?.link || ""; };
  const compose = async (kind: "followup" | "booking") => {
    const link = await hubLink();
    const next = data.visits.find((v: any) => !v.completedAt);
    const r = renderMessage(s, kind === "followup" ? "job_followup" : "job_booked", {
      client_first_name: client?.firstName || client?.name || "", client_name: client?.name, link,
      visit_date: next ? fmtDate(next.date, true) : "", visit_time: next ? arrivalText(s, next.startTime, next.endTime) : "", property_address: prop ? addr(prop) : "",
    });
    setDraft({ to: client?.email, phone: client?.phone, subject: r.subject, body: r.body, sms: r.sms, link });
  };
  const close = async (invoice: boolean) => { const r = await run(() => doAct("job.close", { id: j.id, invoice }), invoice ? "Job closed, invoice drafted" : "Job closed"); if (r?.id) router.push(`/crm/invoices/${r.id}?edit=1`); else reload(); };
  return (
    <div>
      <div className="crm-rec crm-doc grid gap-5">
        <div className="min-w-0 space-y-5">
          <RecordTop extra={<>{j.status === "active" && <Btn kind="primary" onClick={() => close(j.billing !== "none" && b.toInvoice > 0)}>{j.billing !== "none" && b.toInvoice > 0 ? "Close Job and Invoice" : "Close Job"}</Btn>}
          {b.toInvoice > 0 && j.status !== "active" && <Btn kind="primary" onClick={async () => { const r = await run(() => doAct("invoice.fromJob", { jobId: j.id })); if (r) router.push(`/crm/invoices/${r.id}?edit=1`); }}>Create Invoice</Btn>}
          <MoreBtn items={[
            j.status === "active" && { label: "Close Job", onClick: () => close(false) },
            j.status !== "active" && { label: "Reopen Job", onClick: async () => { await run(() => doAct("job.reopen", { id: j.id })); reload(); } },
            { label: "Create Similar Job", onClick: async () => { const r = await run(() => doAct("job.duplicate", { id: j.id }), "Copied"); if (r) router.push(`/crm/jobs/${r.id}?edit=1`); } },
            { divider: true, label: "" },
            { label: "Send Job Follow-up Email", onClick: () => compose("followup") },
            { label: "Send Booking Confirmation", onClick: () => compose("booking") },
            { divider: true, label: "" },
            { label: "Create Invoice", onClick: async () => { const r = await run(() => doAct("invoice.fromJob", { jobId: j.id })); if (r) router.push(`/crm/invoices/${r.id}?edit=1`); } },
            { label: "Collect Deposit or Payment", href: `/crm/payments/collect?client=${j.clientId}${j.quoteId ? `&quote=${j.quoteId}` : ""}` },
            { label: "Add Time Entry", onClick: () => setTimeOpen(true) },
            owner && { label: "Add Expense", href: `/crm/books/expenses?new=1&job=${j.id}` },
            owner && c && { label: "Download Job Costs CSV", onClick: () => downloadCsv(`job-${j.num}-costs.csv`, [["Type", "Date", "Description", "Amount"], ["Revenue", "", j.title, c.revenue], ["Line item cost", "", "", c.lineCost], ["Labor", "", `${c.hours} hours`, c.labor], ...c.expLines.map((e: any) => [e.kind, e.date, e.description, e.amount]), ["Profit", "", "", c.profit]]) },
            { label: "Print Job Sheet", onClick: () => window.print() },
            { divider: true, label: "" },
            j.status === "closed" && { label: "Archive", onClick: async () => { await run(() => doAct("job.archive", { id: j.id })); reload(); } },
            j.status === "archived" && { label: "Unarchive", onClick: async () => { await run(() => doAct("job.archive", { id: j.id, undo: true })); reload(); } },
            { label: "Delete", danger: true, onClick: async () => { if (confirm("Delete this job and its visits?") && (await run(() => delRec("jobs", j.id)))) router.push("/crm/jobs"); } },
          ]} /></>} onEdit={() => setEditing(true)} kind="job" status={<StatusPill v={data.view} />} title={j.title || `Job #${j.num}`}
            left={<ClientBlock client={client} address={addr(prop)} />}
            facts={[
              ["Job #", `#${j.num}`],
              ...liveFields(boot.settings.customFields, "job").map((f): [string, any] => [f.label, customText(f, j.custom?.[f.id]) || undefined]),
              ["Job type", j.kind === "recurring" ? "Recurring job" : "One-off job"],
              ["Started on", j.startDate ? fmtDate(j.startDate, true) : "Not scheduled"],
              ["Ends on", j.endDate ? fmtDate(j.endDate, true) : undefined],
              ["Billing frequency", j.billing === "per_visit" ? "After each visit" : j.billing === "none" ? "No invoice reminder" : "Upon job completion"],
              ["Salesperson", sales?.name],
              ["Team", j.assignees.length ? <span className="inline-flex items-center gap-1">{j.assignees.map((m: string) => <Avatar key={m} m={boot.members.find((x) => x.id === m)} size={22} />)}</span> : undefined],
              ["From quote", data.quote ? <a className="crm-link" href={`/crm/quotes/${data.quote.id}`}>Quote #{data.quote.num}</a> : undefined],
              ["From request", j.requestId ? <a className="crm-link" href={`/crm/requests/${j.requestId}`}>View request</a> : undefined],
            ]}>
            {prop?.notes && <div className="mt-4 rounded-lg bg-amber-50 px-3 py-2 text-[14px] text-amber-900"><b>Property notes:</b> {prop.notes}</div>}
            {j.instructions && <div className="mt-3 rounded-lg bg-[#F7F7F4] px-3 py-2 text-[14px] text-[var(--crm-text)]"><b>Instructions:</b> {j.instructions}</div>}
          </RecordTop>

          <Section title="Product / Service" pad={false} actions={<Btn small onClick={() => setEditing(true)}>Edit</Btn>}>
            <LinesView items={j.items} showCost={owner} />
            <TotalsView rows={[
              ["Subtotal", fmt$(t.subtotal)], t.discount > 0 && ["Discount", `-${fmt$(t.discount)}`], t.tax > 0 && ["Tax", fmt$(t.tax)], ["Total price", fmt$(t.total), "bold"],
              ...deposits.map((p: any) => [`Deposit collected • ${fmtDate(p.date)}`, `-${fmt$(p.amount)}`, "muted"] as [string, string, "muted"]),
              depTotal > 0 && ["Left to collect", fmt$(Math.max(0, t.total - depTotal)), "shade"],
            ]} />
          </Section>

          {data.crew?.length > 0 && (
            <Section title="Crew checklists" pad={false}>
              <div className="px-5 pb-2 text-[13px] text-[var(--crm-muted)]">The crew's install, takedown and fix visits for this job in the app: checklist, required photos and receipts.</div>
              <Table rows={data.crew} href={(v: any) => `/jobs/${v.id}`} columns={[
                { key: "visit", label: "Visit", render: (v: any) => <span className="crm-link">{v.kind === "install" ? "Install" : v.kind === "takedown" ? "Takedown" : "Fix"} · {fmtDate(v.start.slice(0, 10))}</span> },
                { key: "crew", label: "Crew", render: (v: any) => (v.crew ? v.crew.replace("crew", "Crew ") : "—") },
                { key: "status", label: "Status", render: (v: any) => (v.done ? "Done" : "Not done") },
                { key: "photos", label: "Photos", render: (v: any) => v.photos, align: "right" },
                { key: "receipts", label: "Receipts", render: (v: any) => (v.receipts ? `${v.receipts} · ${fmt$(v.receiptTotal)}` : "—"), align: "right" },
              ]} />
            </Section>
          )}
          <TakedownCard jobId={j.id} />
          <PhotosPanel target={{ jobId: j.id }} title="Job photos" defaultPhase={/take\s?-?down/i.test(j.title) ? "takedown" : "during"} markupTitle={[data.bin, data.client?.lastName].filter(Boolean).join("-")} />

          <Section title="Visits" pad={false} actions={<Btn small onClick={() => setVisit({ date: boot.today, assignees: j.assignees, title: j.title, isNew: true })}><Plus size={14} /> New Visit</Btn>}>
            {!data.visits.length ? <div className="px-5 pb-5"><Dashed text="Not scheduled yet." action={<Btn small onClick={() => setEditing(true)}>Schedule it</Btn>} /></div> : (
              <Table rows={data.visits} columns={[
                { key: "done", label: "", render: (v: any) => <button aria-label={v.completedAt ? "Mark not done" : "Mark done"} onClick={async () => { await run(() => doAct("visit.complete", { id: v.id, undo: !!v.completedAt })); reload(); }}>{v.completedAt ? <CheckCircle2 size={22} className="text-emerald-600" /> : <Circle size={22} className="text-slate-300" />}</button> },
                { key: "date", label: "Date and time", render: (v: any) => <div><div className="font-semibold">{fmtDate(v.date, true)}</div><div className="text-[12px] text-[var(--crm-muted)]">{timeRange(v.startTime, v.endTime)}</div></div> },
                { key: "title", label: "Title and instructions", hideSm: true, render: (v: any) => <div><div>{v.title}</div>{(v.instructions || v.notes) && <div className="text-[12px] text-[var(--crm-muted)]">{v.notes || v.instructions}</div>}</div> },
                { key: "status", label: "Status", render: (v: any) => v.completedAt ? <Pill tone="green">Completed</Pill> : v.date < boot.today ? <Pill tone="red">Late</Pill> : v.date === boot.today ? <Pill tone="blue">Today</Pill> : <Pill tone="teal">Upcoming</Pill> },
                { key: "assigned", label: "Assigned", hideSm: true, render: (v: any) => <Assignees ids={v.assignees} members={boot.members} /> },
                { key: "x", label: "", render: (v: any) => <span className="flex gap-1">
                  {!v.completedAt && <button aria-label="Edit visit" className="rounded p-1 text-[var(--crm-muted)] hover:bg-[#EEECE7]" onClick={() => setVisit({ ...v })}><Pencil size={15} /></button>}
                  {v.manual && !v.completedAt && <button aria-label="Delete visit" className="rounded p-1 text-rose-500 hover:bg-rose-50" onClick={async () => { if (confirm("Delete this visit?")) { await run(() => delRec("visits", v.id)); reload(); } }}><Trash2 size={15} /></button>}
                </span> },
              ]} />
            )}
          </Section>

          <Section title="Labor" pad={false} actions={<Btn small onClick={() => setTimeOpen(true)}><Plus size={14} /> Add Time Entry</Btn>}>
            <Table rows={data.time} empty="Time tracked on this job shows here." columns={[
              { key: "memberId", label: "Team member", render: (x: any) => <span className="flex items-center gap-2"><Avatar m={boot.members.find((m) => m.id === x.memberId)} size={22} />{boot.members.find((m) => m.id === x.memberId)?.name}</span> },
              { key: "date", label: "Date", render: (x: any) => fmtDate(x.date) },
              { key: "minutes", label: "Hours", align: "right", render: (x: any) => (x.end || !x.start ? hours(x.minutes) : <Pill tone="green">Running</Pill>) },
              ...(owner ? [{ key: "cost", label: "Cost", align: "right" as const, render: (x: any) => fmt$((x.minutes / 60) * (boot.members.find((m) => m.id === x.memberId)?.costRate ?? 0)) }] : []),
              { key: "del", label: "", render: (x: any) => <button aria-label="Delete time entry" className="text-rose-500" onClick={async () => { if (confirm("Delete this time entry?")) { await run(() => delRec("time", x.id)); reload(); } }}><Trash2 size={14} /></button> },
            ]} />
          </Section>

          {owner && c && (
            <Section title="Expenses" pad={false} actions={<Btn small href={`/crm/books/expenses?new=1&job=${j.id}`}><Plus size={14} /> Add Expense</Btn>}>
              <Table rows={c.expLines.map((e: any, i: number) => ({ ...e, id: `${e.id}${i}` }))} empty="Receipts and bills for this job show here." columns={[
                { key: "date", label: "Date", render: (e: any) => fmtDate(e.date) },
                { key: "description", label: "Item" },
                { key: "kind", label: "From", render: (e: any) => (e.kind === "bill" ? "Bill" : "Expense") },
                { key: "amount", label: "Total", align: "right", render: (e: any) => fmt$(e.amount) },
              ]} />
            </Section>
          )}

          <Section title="Billing" pad={false}>
            <div className="px-5"><Tabs value={billTab} onChange={setBillTab} tabs={[{ id: "invoicing", label: "Invoicing" }, { id: "payments", label: "Deposits" }]} /></div>
            {billTab === "invoicing" ? (
              <Table rows={data.invoices} href={(i: any) => `/crm/invoices/${i.id}`} empty={b.toInvoice > 0 ? `${fmt$(b.toInvoice)} still to invoice.` : j.billing === "none" ? "No invoice reminder on this job." : "No invoices yet."} columns={[
                { key: "num", label: "Invoice", render: (i: any) => <span className="font-semibold">#{i.num}</span> }, { key: "issueDate", label: "Issued", render: (i: any) => fmtDate(i.issueDate) },
                { key: "status", label: "Status", render: (i: any) => <StatusPill v={i.view} /> }, { key: "total", label: "Total", align: "right", render: (i: any) => fmt$(i.total) },
                { key: "balance", label: "Balance", align: "right", render: (i: any) => fmt$(i.balance) },
              ]} />
            ) : (
              <Table rows={deposits} empty="No deposits taken." columns={[{ key: "date", label: "Date", render: (p: any) => fmtDate(p.date) }, { key: "method", label: "Method" }, { key: "amount", label: "Amount", align: "right", render: (p: any) => fmt$(p.amount) }]} />
            )}
          </Section>

          {((j.checklist ?? []).length > 0 || jobLists.length > 0) && (
            <Section title={j.checklistName ? `Checklist: ${j.checklistName}` : "Checklist"} actions={jobLists.length > 0 ? <select aria-label="Add a checklist" className="h-10 rounded-lg border border-[#CFD3DA] bg-white px-3 text-[14px] font-semibold" value="" onChange={async (e) => { if (e.target.value && (await run(() => doAct("job.addChecklist", { id: j.id, checklistId: e.target.value })))) reload(); }}><option value="">Add a checklist</option>{jobLists.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select> : undefined}>
              {(j.checklist ?? []).length === 0 ? <div className="text-[14px] text-[var(--crm-muted)]">No checklist on this job. Crews tick checklist items off in the app.</div> :
              <div className="space-y-1.5">{j.checklist.map((x: any) => <div key={x.id} className="flex items-center gap-2"><Toggle checked={!!x.done} onChange={async (v) => { await run(() => doAct("job.checklist", { id: j.id, itemId: x.id, done: v })); reload(); }} label={<span>{x.text}{x.required && <span className="ml-1.5 text-[12px] font-bold text-[#D24232]">Required</span>}{x.photo && <span className="ml-1.5 text-[12px] font-semibold text-[var(--crm-muted)]">Photo{x.photoIds?.length ? ` (${x.photoIds.length})` : ""}</span>}{x.doneBy && x.done && <span className="ml-1.5 text-[12px] text-[var(--crm-muted)]">· {x.doneBy}</span>}</span>} /></div>)}</div>}
            </Section>
          )}
        </div>
        <div className="space-y-5">
          {c && (
            <Section title="Profitability">
              <div className="text-[13px] text-[var(--crm-muted)]">Total price</div>
              <div className="crm-display text-[24px] font-extrabold text-[var(--crm-ink)]">{fmt$(c.revenue)}</div>
              <div className="mt-3 flex h-3 overflow-hidden rounded-full bg-slate-100">
                {[["#9F2849", c.lineCost], ["#C25E0A", c.labor], ["#1F5FAD", c.expenses], ["#2E7D46", Math.max(0, c.profit)]].map(([col, v], i) => <div key={i} style={{ width: `${c.revenue ? (Number(v) / Math.max(c.revenue, c.cost)) * 100 : 0}%`, background: col as string }} />)}
              </div>
              <div className="mt-3 space-y-1 text-[14px]">
                {[["#9F2849", "Line item cost", c.lineCost], ["#C25E0A", `Labor (${c.hours}h)`, c.labor], ["#1F5FAD", "Expenses", c.expenses]].map(([col, l, v]) => <div key={l as string} className="flex items-center gap-2"><span className="h-2.5 w-2.5 rounded-full" style={{ background: col as string }} /><span className="flex-1 text-[var(--crm-text)]">{l}</span><span className="tabular-nums">{fmt$(Number(v))}</span></div>)}
                <div className="flex items-center gap-2 border-t border-[var(--crm-line)] pt-1.5 font-bold"><span className="h-2.5 w-2.5 rounded-full bg-[#2E7D46]" /><span className="flex-1">Profit</span><span className={`tabular-nums ${c.profit < 0 ? "text-rose-600" : "text-emerald-700"}`}>{fmt$(c.profit)} ({c.margin}%)</span></div>
              </div>
            </Section>
          )}
          {j.notes && <Section title="Internal notes"><p className="whitespace-pre-line text-[14px] text-[var(--crm-text)]">{j.notes}</p></Section>}
          <NotesPanel items={data.activity} clientId={j.clientId} refCol="jobs" refId={j.id} onAdded={reload} />
          <HistoryPanel items={data.activity} />
        </div>
      </div>

      <Modal open={!!visit} onClose={() => setVisit(null)} title={visit?.isNew ? "New visit" : "Edit visit"} footer={<><Btn onClick={() => setVisit(null)}>Cancel</Btn><Btn kind="primary" onClick={async () => {
        const ok = visit.isNew ? await run(() => saveRec("visits", { jobId: j.id, clientId: j.clientId, title: visit.title || j.title, date: visit.date, startTime: visit.startTime || undefined, endTime: visit.endTime || undefined, assignees: visit.assignees, instructions: visit.instructions, manual: true, kind: "visit" }), "Visit added")
          : await run(() => doAct("visit.move", visit), "Visit saved");
        if (ok) { setVisit(null); reload(); }
      }}>Save</Btn></>}>
        {visit && <div className="grid gap-3 sm:grid-cols-3">
          {visit.isNew && <Float label="Title" className="sm:col-span-3"><input className={inputCls} value={visit.title ?? ""} onChange={(e) => setVisit({ ...visit, title: e.target.value })} /></Float>}
          <Float label="Date"><input type="date" className={inputCls} value={visit.date} onChange={(e) => setVisit({ ...visit, date: e.target.value })} /></Float>
          <Float label="Start"><input type="time" className={inputCls} value={visit.startTime ?? ""} onChange={(e) => setVisit({ ...visit, startTime: e.target.value })} /></Float>
          <Float label="End"><input type="time" className={inputCls} value={visit.endTime ?? ""} onChange={(e) => setVisit({ ...visit, endTime: e.target.value })} /></Float>
          <div className="sm:col-span-3"><div className="mb-1 text-[13px] font-bold text-[var(--crm-text)]">Assign</div><MembersPicker value={visit.assignees ?? []} onChange={(v) => setVisit({ ...visit, assignees: v })} /></div>
          {visit.isNew && <Textarea className="sm:col-span-3" rows={2} placeholder="Visit instructions" value={visit.instructions ?? ""} onValue={(v) => setVisit({ ...visit, instructions: v })} />}
        </div>}
      </Modal>
      <TimeDialog open={timeOpen} onClose={() => setTimeOpen(false)} jobId={j.id} onSaved={reload} />
      <SendDialog draft={draft} onClose={() => setDraft(null)} />
    </div>
  );
}

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="grid grid-cols-[140px_1fr] items-center gap-3 py-2"><span className="font-semibold text-[var(--crm-text)]">{k}</span><div>{children}</div></div>;

/** What we put up at this house, ours vs the client's: on every job, so the office can fix a guess before the takedown. */
function TakedownCard({ jobId }: { jobId: string }) {
  const [t, setT] = useState<any>(null);
  const load = () => doAct("job.takedownList", { id: jobId }).then(setT).catch(() => setT(null));
  useEffect(() => { load(); }, [jobId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t?.lines?.length) return null;
  const flip = async (l: any) => { const [col, num] = l.from.split(" #"); const src = t.sources?.[l.from]; await run(() => doAct("job.lineOwner", { col: col === "quote" ? "quotes" : "jobs", id: src, lineId: l.id, owner: l.owner === "ours" ? "customer" : "ours" })); load(); void num; };
  return (
    <Section title="Takedown list" pad={false}>
      <div className="px-5 pb-2 text-[13px] text-[var(--crm-muted)]">What we put up (from {t.source}). Crews see this on the takedown. Tap a tag to switch it.</div>
      <ul className="divide-y divide-[var(--crm-line)] border-t border-[var(--crm-line)]">
        {t.lines.map((l: any) => (
          <li key={l.id} className="flex items-center gap-3 px-5 py-2.5 text-[14px]">
            <span className="min-w-0 flex-1"><b>{l.qty} × {l.name}</b>{l.description && <span className="block truncate text-[12px] text-[var(--crm-muted)]">{l.description}</span>}</span>
            <button onClick={() => flip(l)} title={l.guessed ? "Read from the wording. Tap to switch." : "Set by hand. Tap to switch."}><Pill tone={l.owner === "ours" ? "green" : "red"}>{l.owner === "ours" ? "Bring back" : "Client's: leave it"}{l.guessed ? "" : " ✓"}</Pill></button>
          </li>
        ))}
      </ul>
    </Section>
  );
}
