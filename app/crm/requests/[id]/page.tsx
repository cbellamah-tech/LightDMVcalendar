"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { ClipboardCheck, ImagePlus, Truck } from "lucide-react";
import { Avatar, Btn, call, delRec, doAct, fmtDate, Input, inputCls, Loading, Modal, run, saveRec, Select, StatusPill, Textarea, Toggle, useBoot, useView } from "@/components/crm/ui";
import { addr, ClientPicker, LineItemsEditor, MembersPicker, PropertyPicker, TotalsEditor } from "@/components/crm/editors";
import { ClientBlock, Dashed, Float, FormPage, HistoryPanel, LinesView, MoreBtn, NotesPanel, RecordTop, Section, SubHead, TotalsView , CustomFieldInput, customText, liveFields } from "@/components/crm/jb";
import { totals as calc } from "@/lib/crm/money";
import { answersText, collectAnswers, formsOf, pickForm } from "@/lib/crm/forms";
import { AnswersView, FormFields } from "@/components/crm/FormFields";

export default function RequestPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const router = useRouter();
  const sp = useSearchParams();
  const { boot } = useBoot();
  const { data, reload } = useView<any>(isNew ? null : "request", { id });
  const [r, setR] = useState<any>(null);
  const [client, setClient] = useState<any>(null);
  const [editing, setEditing] = useState(isNew);
  const [assess, setAssess] = useState<any>(null);
  const [ans, setAns] = useState<Record<string, any>>({});
  useEffect(() => {
    if (!boot) return;
    if (isNew) {
      setR({ title: "", details: "", status: "new", preferredTimes: [], items: [], images: [], salespersonId: boot.me.memberId, formId: pickForm(boot.settings)?.id });
      const cid = sp.get("client");
      if (cid) call(`/api/crm/rec?col=clients&id=${cid}`).then((c: any) => setClient({ ...c, name: [c.firstName, c.lastName].filter(Boolean).join(" ") || c.companyName })).catch(() => {});
    } else if (data) { setR(data.rec); setClient(data.client); }
  }, [isNew, data, boot]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!r || !boot || (!isNew && !data)) return <Loading />;
  const set = (p: any) => setR((x: any) => ({ ...x, ...p }));
  const save = async () => {
    if (!client) return run(async () => { throw new Error("Select a client first."); });
    const form = isNew ? pickForm(boot.settings, r.formId) : undefined;
    let answers = r.answers;
    if (form) { try { answers = collectAnswers(form, ans, false); } catch (e: any) { return run(async () => { throw e; }); } }
    const firstShort = answers?.find((x: any) => x.a.length <= 120)?.a;
    const saved = await run(() => saveRec("requests", { ...r, title: r.title || firstShort || form?.name || "", answers, clientId: client.id, propertyId: r.propertyId || client.properties?.[0]?.id }), "Request saved");
    if (saved) { if (isNew) router.replace(`/crm/requests/${(saved as any).id}`); else { setEditing(false); reload(); } }
  };
  const addImage = () => { const u = prompt("Image link (https://…)"); if (u && /^https?:\/\//.test(u.trim())) set({ images: [...(r.images ?? []), u.trim()].slice(0, 10) }); };
  const a = r.assessment;

  if (editing) {
    return (
      <FormPage kind="request" title={isNew ? "New Request" : `Edit Request #${r.num}`}
        footer={<><Btn onClick={() => (isNew ? router.push("/crm/requests") : (setEditing(false), setR(data.rec)))}>Cancel</Btn><Btn kind="primary" onClick={save}>Save Request</Btn></>}>
        <Float label="Title"><Input value={r.title} onValue={(v) => set({ title: v })} aria-label="Request title" /></Float>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <div className="rounded-lg border border-[var(--crm-line)] p-3">
            <div className="mb-1.5 text-[13px] font-bold text-[var(--crm-text)]">Client</div>
            <ClientPicker value={client?.id} onChange={(c) => { setClient(c); set({ propertyId: c?.properties?.[0]?.id }); }} />
            {client && <div className="mt-2"><div className="mb-1 text-[13px] font-bold text-[var(--crm-text)]">Property address</div><PropertyPicker client={client} value={r.propertyId} onChange={(v) => set({ propertyId: v })} /></div>}
          </div>
          <div className="divide-y divide-[var(--crm-line)] border-y border-[var(--crm-line)] text-[14px]">
            <Row k="Requested on">{fmtDate((r.createdAt || new Date().toISOString()).slice(0, 10), true)}</Row>
            <Row k="Salesperson"><Select value={r.salespersonId} onValue={(v) => set({ salespersonId: v || undefined })} options={boot.members.filter((m) => m.active).map((m) => ({ id: m.id, label: m.name }))} placeholder="Nobody" /></Row>
            <Row k="Lead source"><Select value={r.source} onValue={(v) => set({ source: v || undefined })} options={boot.settings.leadSources.map((x) => ({ id: x, label: x }))} placeholder="Choose" /></Row>
            {liveFields(boot.settings.customFields, "request").map((f) => <Row key={f.id} k={f.label}><CustomFieldInput f={f} value={r.custom?.[f.id]} onChange={(v) => set({ custom: { ...(r.custom ?? {}), [f.id]: v } })} /></Row>)}
          </div>
        </div>
        <SubHead>Overview</SubHead>
        {isNew && formsOf(boot.settings).length > 0 && (() => { const form = pickForm(boot.settings, r.formId)!; return (
          <div className="mb-4 space-y-4">
            {formsOf(boot.settings).length > 1 && <Float label="Form"><select className={inputCls} value={form.id} onChange={(e) => { set({ formId: e.target.value }); setAns({}); }} aria-label="Request form">{formsOf(boot.settings).map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}</select></Float>}
            <FormFields form={form} value={ans} onChange={setAns} />
          </div>
        ); })()}
        {!isNew && (r.answers ?? []).length > 0 && <div className="mb-4"><AnswersView answers={r.answers} /></div>}
        <Textarea rows={4} placeholder="Service details: what the client is asking for" value={r.details ?? ""} onValue={(v) => set({ details: v })} />
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Float label="Preferred day"><input type="date" className={inputCls} value={r.preferredDate ?? ""} onChange={(e) => set({ preferredDate: e.target.value })} /></Float>
          <Float label="Another day that works"><input type="date" className={inputCls} value={r.altDate ?? ""} onChange={(e) => set({ altDate: e.target.value })} /></Float>
        </div>
        <div className="mt-2 flex flex-wrap gap-4">{["morning", "afternoon", "evening", "any"].map((t) => <Toggle key={t} checked={(r.preferredTimes ?? []).includes(t)} onChange={(v) => set({ preferredTimes: v ? [...(r.preferredTimes ?? []), t] : r.preferredTimes.filter((x: string) => x !== t) })} label={t === "any" ? "Any time" : t[0].toUpperCase() + t.slice(1)} />)}</div>
        <div className="mt-4"><div className="mb-1 flex items-center justify-between text-[13px] font-bold text-[var(--crm-text)]"><span>Images</span><span className="font-normal text-[var(--crm-muted)]">{(r.images ?? []).length}/10</span></div>
          <div className="flex flex-wrap gap-2">{(r.images ?? []).map((u: string, i: number) => <span key={i} className="relative"><img src={u} alt="" className="h-20 w-20 rounded-md border object-cover" /><button type="button" aria-label="Remove image" className="absolute -right-1.5 -top-1.5 rounded-full bg-white px-1.5 text-[12px] font-bold text-rose-600 shadow" onClick={() => set({ images: r.images.filter((_: string, k: number) => k !== i) })}>×</button></span>)}
            <button type="button" onClick={addImage} className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-[#CFD3DA] text-[12px] text-[var(--crm-muted)] hover:bg-[#EEECE7]"><ImagePlus size={18} />Add images</button>
          </div>
        </div>
        <SubHead>On-site assessment</SubHead>
        <div className="rounded-lg border border-[var(--crm-line)] p-3">
          <Toggle checked={!!a} onChange={(v) => set({ assessment: v ? { start: `${boot.today}T09:00`, end: `${boot.today}T10:00`, assignees: [] } : null })} label="Visit the property to assess the job before you do the work" />
          {a && <AssessFields a={a} onChange={(x) => set({ assessment: x })} />}
        </div>
        <SubHead>Product / Service</SubHead>
        <LineItemsEditor items={r.items ?? []} onChange={(items) => set({ items })} />
        {(r.items ?? []).length > 0 && <div className="mt-4"><TotalsEditor doc={{ items: r.items, taxRateId: null }} onChange={() => {}} /></div>}
        <SubHead>Internal notes</SubHead>
        <Textarea rows={2} value={r.notes ?? ""} onValue={(v) => set({ notes: v })} placeholder="Only your team sees these" />
      </FormPage>
    );
  }

  const prop = client?.properties?.find((p: any) => p.id === r.propertyId) || client?.properties?.[0];
  const t = calc({ items: r.items ?? [] }, boot.settings);
  const sales = boot.members.find((m) => m.id === r.salespersonId);
  const toQuote = async () => { const x = await run(() => doAct("request.toQuote", { id: r.id })); if (x) router.push(`/crm/quotes/${x.id}?edit=1`); };
  const toJob = async () => { const x = await run(() => doAct("request.toJob", { id: r.id })); if (x) router.push(`/crm/jobs/${x.id}?edit=1`); };
  return (
    <div>
      <div className="crm-rec crm-doc grid gap-5">
        <div className="min-w-0 space-y-5">
          <RecordTop extra={<>{!a && !r.quoteId && !r.jobId && <Btn kind="primary" onClick={() => setAssess({ start: `${boot.today}T09:00`, end: `${boot.today}T10:00`, assignees: [] })}>Schedule Assessment</Btn>}
          {!r.quoteId && <Btn kind={a ? "primary" : "secondary"} onClick={toQuote}>Convert to Quote</Btn>}
          <MoreBtn items={[
            !r.jobId && { label: "Convert to Job", onClick: toJob },
            !r.quoteId && { label: "Convert to Quote", onClick: toQuote },
            a && { label: a.completedAt ? "Mark assessment not done" : "Mark assessment complete", onClick: async () => { await run(() => doAct("request.completeAssessment", { id: r.id, undo: !!a.completedAt })); reload(); } },
            a && { label: "Reschedule assessment", onClick: () => setAssess({ ...a }) },
            { divider: true, label: "" },
            { label: r.status === "archived" ? "Unarchive" : "Archive", onClick: async () => { await run(() => saveRec("requests", { ...r, status: r.status === "archived" ? "new" : "archived" })); reload(); } },
            { label: "Delete", danger: true, onClick: async () => { if (confirm("Delete this request?") && (await run(() => delRec("requests", r.id)))) router.push("/crm/requests"); } },
          ]} /></>} onEdit={() => setEditing(true)} kind="request" status={<StatusPill v={data.view} />} title={`Request for ${client?.name ?? ""}`}
            left={<ClientBlock client={client} address={addr(prop)} />}
            facts={[
              ["Request #", `#${r.num}`],
              ...liveFields(boot.settings.customFields, "request").map((f): [string, any] => [f.label, customText(f, r.custom?.[f.id]) || undefined]),
              ["Requested on", fmtDate(r.createdAt.slice(0, 10), true)],
              ["Salesperson", sales?.name],
              ["Lead source", r.source],
              ["Came from", r.fromHub ? "Online request form or client hub" : "Entered by the office"],
              ["Converted to", r.quoteId || r.jobId ? <span>{r.quoteId && <a className="crm-link mr-2" href={`/crm/quotes/${r.quoteId}`}>Quote</a>}{r.jobId && <a className="crm-link" href={`/crm/jobs/${r.jobId}`}>Job</a>}</span> : undefined],
            ]} />
          {r.needsApproval && r.status === "new" && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[#E2B026] bg-[#F5F0D1] p-4 text-[14px] text-[#645916]">
              <span className="min-w-0 flex-1"><b>Needs approval.</b> This request came in online from someone new. Approve it to add them as a client and start working it.</span>
              <Btn small kind="primary" onClick={async () => { await run(() => saveRec("requests", { id: r.id, needsApproval: false }), "Request approved"); reload(); }}>Approve</Btn>
              <Btn small onClick={async () => { await run(() => saveRec("requests", { id: r.id, needsApproval: false, status: "archived" }), "Request archived"); reload(); }}>Archive</Btn>
            </div>
          )}
          <Section title="Overview">
            {(r.answers ?? []).length > 0 && <div className="mb-4"><AnswersView answers={r.answers} /></div>}
            <div className="text-[13px] font-bold text-[var(--crm-text)]">{r.title}</div>
            {!((r.answers ?? []).length && r.details === answersText(r.answers)) && <p className="mt-1 whitespace-pre-line text-[14px] text-[var(--crm-text)]">{r.details || <span className="text-[var(--crm-muted)]">No service details.</span>}</p>}
            {(r.preferredDate || r.altDate || (r.preferredTimes ?? []).length > 0) && (
              <div className="mt-3 grid gap-2 text-[14px] sm:grid-cols-3">
                {r.preferredDate && <div><div className="font-bold text-[var(--crm-text)]">Preferred day</div>{fmtDate(r.preferredDate, true)}</div>}
                {r.altDate && <div><div className="font-bold text-[var(--crm-text)]">Another day</div>{fmtDate(r.altDate, true)}</div>}
                {(r.preferredTimes ?? []).length > 0 && <div><div className="font-bold text-[var(--crm-text)]">Times</div>{r.preferredTimes.join(", ")}</div>}
              </div>
            )}
            <div className="mt-4 text-[13px] font-bold text-[var(--crm-text)]">Images</div>
            {(r.images ?? []).length ? <div className="mt-1 flex flex-wrap gap-2">{r.images.map((u: string, i: number) => <a key={i} href={u} target="_blank" rel="noreferrer"><img src={u} alt="" className="h-24 w-24 rounded-md border object-cover" /></a>)}</div> : <div className="mt-1"><Dashed icon={<ImagePlus size={18} />} text="Share images of the work to be done" onClick={() => setEditing(true)} /></div>}
          </Section>
          <Section title="On-site assessment" actions={a ? <Btn small onClick={() => setAssess({ ...a })}>Edit</Btn> : undefined}>
            {!a ? <Dashed icon={<Truck size={18} />} text="Visit the property to assess the job before you do the work" action={<Btn small kind="primary" onClick={() => setAssess({ start: `${boot.today}T09:00`, end: `${boot.today}T10:00`, assignees: [] })}>Schedule Assessment</Btn>} /> : (
              <div className="flex flex-wrap items-center gap-4 rounded-lg border border-[var(--crm-line)] p-3 text-[14px]">
                <ClipboardCheck className={a.completedAt ? "text-emerald-600" : "text-[#C25E0A]"} />
                <div className="min-w-0 flex-1">
                  <div className="font-bold">{fmtDate(a.start.slice(0, 10), true)} · {a.start.slice(11, 16)}{a.end ? `–${a.end.slice(11, 16)}` : ""}</div>
                  <div className="text-[var(--crm-text)]">{a.completedAt ? "Completed" : "Scheduled"}{a.notes ? ` · ${a.notes}` : ""}</div>
                </div>
                <span className="flex -space-x-1.5">{a.assignees.map((x: string) => <Avatar key={x} m={boot.members.find((m) => m.id === x)} />)}</span>
                <Btn small onClick={async () => { await run(() => doAct("request.completeAssessment", { id: r.id, undo: !!a.completedAt })); reload(); }}>{a.completedAt ? "Mark not done" : "Mark complete"}</Btn>
              </div>
            )}
            {a && (a.checklist ?? []).length > 0 && (
              <div className="mt-4">
                <div className="mb-2 text-[14px] font-bold text-[var(--crm-ink)]">{a.checklistName || "Checklist"} <span className="font-normal text-[var(--crm-muted)]">{a.checklist.filter((x: any) => x.done).length}/{a.checklist.length}</span></div>
                <ul className="space-y-2">{a.checklist.map((x: any, i: number) => (
                  <li key={i}><Toggle checked={!!x.done} label={x.text} onChange={async (v) => { const checklist = a.checklist.map((y: any, k: number) => (k === i ? { ...y, done: v } : y)); set({ assessment: { ...a, checklist } }); await run(() => saveRec("requests", { id: r.id, assessment: { ...a, checklist } })); }} /></li>
                ))}</ul>
              </div>
            )}
          </Section>
          <Section title="Product / Service" pad={(r.items ?? []).length === 0} actions={<Btn small onClick={() => setEditing(true)}>{(r.items ?? []).length ? "Edit" : "Add Line Item"}</Btn>}>
            {(r.items ?? []).length ? <><LinesView items={r.items} /><TotalsView rows={[["Subtotal", `$${t.subtotal.toFixed(2)}`], ["Total", `$${t.total.toFixed(2)}`, "bold"]]} /></> : <p className="text-[14px] text-[var(--crm-muted)]">Keep everything on track by adding the products and services they asked about. They carry over when you convert to a quote.</p>}
          </Section>
        </div>
        <div className="space-y-5">
          {r.notes && <Section title="Internal notes"><p className="whitespace-pre-line text-[14px] text-[var(--crm-text)]">{r.notes}</p></Section>}
          <NotesPanel items={data.activity} clientId={r.clientId} refCol="requests" refId={r.id} onAdded={reload} />
          <HistoryPanel items={data.activity} />
        </div>
      </div>
      <Modal open={!!assess} onClose={() => setAssess(null)} title="On-site assessment" footer={<><Btn onClick={() => setAssess(null)}>Cancel</Btn><Btn kind="primary" onClick={async () => { const ok = await run(() => saveRec("requests", { id: r.id, assessment: assess }), "Assessment scheduled"); if (ok) { setAssess(null); reload(); } }}>Save</Btn></>}>
        {assess && <AssessFields a={assess} onChange={setAssess} />}
      </Modal>
    </div>
  );
}

function AssessFields({ a, onChange }: { a: any; onChange: (a: any) => void }) {
  const { boot } = useBoot();
  const lists = (boot?.settings.checklists ?? []).filter((l) => l.useFor !== "job");
  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-3">
      <Float label="Date"><input type="date" className={inputCls} value={a.start.slice(0, 10)} onChange={(e) => onChange({ ...a, start: `${e.target.value}T${a.start.slice(11, 16) || "09:00"}`, end: a.end ? `${e.target.value}T${a.end.slice(11, 16)}` : undefined })} /></Float>
      <Float label="Start time"><input type="time" className={inputCls} value={a.start.slice(11, 16)} onChange={(e) => onChange({ ...a, start: `${a.start.slice(0, 10)}T${e.target.value}` })} /></Float>
      <Float label="End time"><input type="time" className={inputCls} value={a.end?.slice(11, 16) ?? ""} onChange={(e) => onChange({ ...a, end: `${a.start.slice(0, 10)}T${e.target.value}` })} /></Float>
      <div className="sm:col-span-3"><div className="mb-1 text-[13px] font-bold text-[var(--crm-text)]">Assign</div><MembersPicker value={a.assignees ?? []} onChange={(v) => onChange({ ...a, assignees: v })} /></div>
      <Textarea className="sm:col-span-3" rows={2} placeholder="Instructions for the assessment" value={a.notes ?? ""} onValue={(v) => onChange({ ...a, notes: v })} />
      {lists.length > 0 && <Float label="Checklist" className="sm:col-span-3"><select className={inputCls} aria-label="Assessment checklist" value={lists.find((l) => l.name === a.checklistName)?.id ?? ""} onChange={(e) => { const l = lists.find((x) => x.id === e.target.value); onChange({ ...a, checklistName: l?.name, checklist: l ? l.items.map((text) => ({ text, done: false })) : [] }); }}><option value="">No checklist</option>{lists.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></Float>}
    </div>
  );
}

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="grid grid-cols-[140px_1fr] items-center gap-3 py-2"><span className="font-semibold text-[var(--crm-text)]">{k}</span><div>{children}</div></div>;
