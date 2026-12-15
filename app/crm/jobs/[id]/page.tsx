"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { CheckCircle2, Circle, Plus, Trash2 } from "lucide-react";
import { Avatar, Btn, call, Card, delRec, doAct, Field, fmt$, fmtDate, hours, Input, KV, Loading, Menu, Modal, NumInput, PageHead, Pill, run, saveRec, Select, StatusPill, Table, Textarea, timeRange, Toggle, useBoot, useView } from "@/components/crm/ui";
import { TimeDialog } from "@/components/crm/TimeDialog";
import { Activity, addr, Assignees, ClientPicker, LineItemsEditor, MembersPicker, PaymentDialog, PropertyPicker, TotalsEditor } from "@/components/crm/editors";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export default function JobPage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const router = useRouter();
  const sp = useSearchParams();
  const { boot } = useBoot();
  const { data, reload } = useView<any>(isNew ? null : "job", { id });
  const [j, setJ] = useState<any>(null);
  const [client, setClient] = useState<any>(null);
  const [editing, setEditing] = useState(isNew);
  const [moving, setMoving] = useState<any>(null);
  const [timeOpen, setTimeOpen] = useState(false);
  const [pay, setPay] = useState(false);
  useEffect(() => {
    if (isNew) {
      setJ({ title: "", kind: "one_off", billing: "on_close", assignees: [], items: [{ id: "li_first", name: "", qty: 1, unitPrice: 0, taxable: true }], checklist: [], startDate: sp.get("date") || boot?.today, taxRateId: boot?.settings.taxRates.find((t) => t.isDefault)?.id ?? null });
      const cid = sp.get("client");
      if (cid) call(`/api/crm/rec?col=clients&id=${cid}`).then(setClient).catch(() => {});
    } else if (data) { setJ(data.job); setClient(data.client); }
  }, [isNew, data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!j || !boot || (!isNew && !data)) return <Loading />;
  const set = (p: any) => setJ((x: any) => ({ ...x, ...p }));
  const owner = boot.me.owner;
  const save = async () => {
    if (!client) { await run(async () => { throw new Error("Pick a client."); }); return; }
    const saved: any = await run(() => saveRec("jobs", { ...j, clientId: client.id, propertyId: j.propertyId || client.properties?.[0]?.id }), "Job saved");
    if (!saved) return;
    setEditing(false);
    if (isNew) router.replace(`/crm/jobs/${saved.id}`); else reload();
  };
  if (editing) {
    const rec = j.recurrence ?? { freq: "weekly", interval: 1, weekdays: [], count: 10 };
    return (
      <div className="mx-auto max-w-4xl">
        <PageHead back={{ href: "/crm/jobs", label: "Jobs" }} title={isNew ? "New job" : `Edit job #${j.num}`} />
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Client"><ClientPicker value={client?.id} onChange={(c) => { setClient(c); set({ propertyId: c?.properties?.[0]?.id }); }} /></Field>
            <Field label="Property">{client ? <PropertyPicker client={client} value={j.propertyId} onChange={(v) => set({ propertyId: v })} /> : <div className="pt-2 text-[13px] text-slate-400">Pick a client first.</div>}</Field>
            <Field label="Job title" className="sm:col-span-2"><Input value={j.title} onValue={(v) => set({ title: v })} /></Field>
            <Field label="Instructions for the crew" className="sm:col-span-2"><Textarea value={j.instructions ?? ""} onValue={(v) => set({ instructions: v })} /></Field>
          </div>
          <h3 className="mb-2 mt-6 text-[13px] font-bold uppercase tracking-wide text-slate-500">Schedule</h3>
          <div className="mb-3 flex gap-2">
            {[["one_off", "One-off job"], ["recurring", "Recurring job"]].map(([k, l]) => <button key={k} onClick={() => set({ kind: k, recurrence: k === "recurring" ? rec : null })} className={`rounded-lg border px-3 py-1.5 text-[14px] font-semibold ${j.kind === k ? "crm-accent-border crm-accent-soft crm-accent-text" : "border-slate-200"}`}>{l}</button>)}
          </div>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label={j.kind === "recurring" ? "First visit" : "Date"}><Input type="date" value={j.startDate ?? ""} onValue={(v) => set({ startDate: v })} /></Field>
            <Field label="Start time"><Input type="time" value={j.startTime ?? ""} onValue={(v) => set({ startTime: v })} /></Field>
            <Field label="End time"><Input type="time" value={j.endTime ?? ""} onValue={(v) => set({ endTime: v })} /></Field>
            {j.kind === "one_off" && <Field label="Ends (multi-day)"><Input type="date" value={j.endDate ?? ""} onValue={(v) => set({ endDate: v })} /></Field>}
          </div>
          {!j.startDate && <div className="mt-1 text-[12.5px] text-slate-500">Leave the date empty to schedule it later.</div>}
          {j.kind === "recurring" && (
            <div className="mt-3 grid gap-3 rounded-xl border border-slate-200 p-3 sm:grid-cols-4">
              <Field label="Repeats"><Select value={rec.freq} onValue={(v) => set({ recurrence: { ...rec, freq: v } })} options={[{ id: "daily", label: "Daily" }, { id: "weekly", label: "Weekly" }, { id: "monthly", label: "Monthly" }, { id: "yearly", label: "Yearly" }]} /></Field>
              <Field label="Every"><NumInput step="1" value={rec.interval} onValue={(v) => set({ recurrence: { ...rec, interval: Number(v) || 1 } })} /></Field>
              <Field label="Number of visits"><NumInput step="1" value={rec.count ?? ""} onValue={(v) => set({ recurrence: { ...rec, count: v === "" ? undefined : Number(v) } })} /></Field>
              <Field label="Or until"><Input type="date" value={rec.until ?? ""} onValue={(v) => set({ recurrence: { ...rec, until: v || undefined } })} /></Field>
              {rec.freq === "weekly" && <div className="flex flex-wrap gap-1.5 sm:col-span-4">{DAYS.map((d, i) => { const on = (rec.weekdays ?? []).includes(i); return <button key={d} onClick={() => set({ recurrence: { ...rec, weekdays: on ? rec.weekdays.filter((x: number) => x !== i) : [...(rec.weekdays ?? []), i] } })} className={`h-9 w-11 rounded-lg border text-[13px] font-semibold ${on ? "crm-accent-bg border-transparent text-white" : "border-slate-200"}`}>{d}</button>; })}</div>}
            </div>
          )}
          <Field label="Team" className="mt-4"><MembersPicker value={j.assignees} onChange={(v) => set({ assignees: v })} /></Field>
          <Field label="Invoicing" className="mt-4"><Select value={j.billing} onValue={(v) => set({ billing: v })} options={[{ id: "on_close", label: "One invoice when the job is done" }, { id: "per_visit", label: "Invoice each visit (the line items are per visit)" }, { id: "none", label: "Don't remind me to invoice" }]} /></Field>
          <h3 className="mb-2 mt-6 text-[13px] font-bold uppercase tracking-wide text-slate-500">Line items</h3>
          <LineItemsEditor items={j.items} onChange={(items) => set({ items })} showCost={owner} />
          <div className="mt-5"><TotalsEditor doc={j} onChange={set} showCost={owner} /></div>
          <h3 className="mb-2 mt-6 text-[13px] font-bold uppercase tracking-wide text-slate-500">Checklist</h3>
          <div className="space-y-2">
            {(j.checklist ?? []).map((c: any, i: number) => (
              <div key={c.id} className="flex gap-2"><Input value={c.text} onValue={(v) => set({ checklist: j.checklist.map((x: any, k: number) => (k === i ? { ...x, text: v } : x)) })} /><button className="rounded p-2 text-rose-500 hover:bg-rose-50" onClick={() => set({ checklist: j.checklist.filter((_: any, k: number) => k !== i) })}><Trash2 size={15} /></button></div>
            ))}
            <Btn small onClick={() => set({ checklist: [...(j.checklist ?? []), { id: `ck_${Math.random().toString(36).slice(2, 8)}`, text: "" }] })}><Plus size={14} /> Add a step</Btn>
          </div>
          <Field label="Internal notes" className="mt-5"><Textarea value={j.notes ?? ""} onValue={(v) => set({ notes: v })} /></Field>
          <div className="mt-6 flex justify-end gap-2"><Btn onClick={() => (isNew ? router.push("/crm/jobs") : (setEditing(false), setJ(data.job)))}>Cancel</Btn><Btn kind="primary" onClick={save}>Save job</Btn></div>
        </Card>
      </div>
    );
  }
  const st = data.view.key;
  const b = data.billing;
  const c = data.costing;
  const prop = client?.properties?.find((p: any) => p.id === j.propertyId) || client?.properties?.[0];
  return (
    <div>
      <PageHead back={{ href: "/crm/jobs", label: "Jobs" }} title={<span className="flex flex-wrap items-center gap-3">Job #{j.num}<StatusPill v={data.view} /></span>} sub={`${client?.name ?? ""} · ${j.title}`}
        actions={<>
          {j.status === "active" && <Btn kind="primary" onClick={async () => { const r = await run(() => doAct("job.close", { id: j.id, invoice: j.billing !== "none" && b.toInvoice > 0 })); if (r?.id) router.push(`/crm/invoices/${r.id}`); else reload(); }}>{j.billing !== "none" ? "Close and invoice" : "Close job"}</Btn>}
          {b.toInvoice > 0 && j.status !== "active" && <Btn kind="primary" onClick={async () => { const r = await run(() => doAct("invoice.fromJob", { jobId: j.id })); if (r) router.push(`/crm/invoices/${r.id}`); }}>Create invoice</Btn>}
          {j.billing === "per_visit" && j.status === "active" && b.toInvoice > 0 && <Btn onClick={async () => { const r = await run(() => doAct("invoice.fromJob", { jobId: j.id })); if (r) router.push(`/crm/invoices/${r.id}`); }}>Invoice done visits</Btn>}
          <Btn onClick={() => setEditing(true)}>Edit</Btn>
          <Menu label="More" items={[
            { label: "Record a deposit or payment", onClick: () => setPay(true) },
            { label: "Add time", onClick: () => setTimeOpen(true) },
            owner && { label: "Add an expense for this job", href: `/crm/books/expenses?new=1&job=${j.id}` },
            j.status !== "active" && { label: "Reopen job", onClick: async () => { await run(() => doAct("job.reopen", { id: j.id })); reload(); } },
            j.status === "closed" && { label: "Archive", onClick: async () => { await run(() => doAct("job.archive", { id: j.id })); reload(); } },
            j.status === "archived" && { label: "Unarchive", onClick: async () => { await run(() => doAct("job.archive", { id: j.id, undo: true })); reload(); } },
            { label: "Print job sheet", onClick: () => window.print() },
            { label: "Delete job", danger: true, onClick: async () => { if (confirm("Delete this job and its visits?") && (await run(() => delRec("jobs", j.id)))) router.push("/crm/jobs"); } },
          ]} />
        </>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="space-y-5 lg:col-span-2">
          <Card title={`Visits (${data.visits.length})`} pad={false} actions={<Btn small href={`/crm/schedule?date=${data.visits.find((v: any) => !v.completedAt)?.date ?? boot.today}`}>On the schedule</Btn>}>
            {!data.visits.length ? <div className="p-5 text-[14px] text-slate-500">Not scheduled yet. <button className="crm-accent-text font-semibold" onClick={() => setEditing(true)}>Pick a date</button></div> : (
              <ul className="divide-y divide-slate-100">
                {data.visits.map((v: any) => (
                  <li key={v.id} className="flex items-center gap-3 px-4 py-2.5">
                    <button onClick={async () => { await run(() => doAct("visit.complete", { id: v.id, undo: !!v.completedAt })); reload(); }}>{v.completedAt ? <CheckCircle2 size={22} className="text-emerald-600" /> : <Circle size={22} className="text-slate-300" />}</button>
                    <div className="min-w-0 flex-1">
                      <div className="text-[14px] font-semibold text-slate-800">{fmtDate(v.date, true)} · {timeRange(v.startTime, v.endTime)}</div>
                      <div className="text-[12.5px] text-slate-500">{v.completedAt ? `Done${v.completedBy ? ` by ${v.completedBy}` : ""}` : v.date < boot.today ? "Late" : "Upcoming"}{v.invoiceId ? " · invoiced" : ""}{v.notes ? ` · ${v.notes}` : ""}</div>
                    </div>
                    <Assignees ids={v.assignees} members={boot.members} />
                    {!v.completedAt && <Btn small kind="ghost" onClick={() => setMoving({ ...v })}>Reschedule</Btn>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Card title="Line items" pad={false}>
            <Table rows={j.items} columns={[
              { key: "name", label: "Item", render: (l: any) => <div><div className="font-semibold">{l.name}</div>{l.description && <div className="whitespace-pre-line text-[12.5px] text-slate-500">{l.description}</div>}</div> },
              { key: "qty", label: "Qty", align: "right" }, { key: "unitPrice", label: "Price", align: "right", render: (l: any) => fmt$(l.unitPrice) },
              ...(owner ? [{ key: "unitCost", label: "Cost", align: "right" as const, render: (l: any) => (l.unitCost != null ? fmt$(l.unitCost) : "") }] : []),
              { key: "t", label: "Total", align: "right", render: (l: any) => fmt$(l.qty * l.unitPrice) },
            ]} />
            <div className="border-t border-slate-100 px-4 py-3 text-right text-[15px] font-extrabold">Total {fmt$(b.total)}</div>
          </Card>
          <Card title={`Invoices (${data.invoices.length})`} pad={false}>
            <Table rows={data.invoices} href={(i: any) => `/crm/invoices/${i.id}`} empty={b.toInvoice > 0 ? `${fmt$(b.toInvoice)} still to invoice.` : "No invoices yet."} columns={[
              { key: "num", label: "Invoice", render: (i: any) => `#${i.num}` }, { key: "issueDate", label: "Issued", render: (i: any) => fmtDate(i.issueDate) },
              { key: "status", label: "Status", render: (i: any) => <StatusPill v={i.view} /> }, { key: "total", label: "Total", align: "right", render: (i: any) => fmt$(i.total) },
              { key: "balance", label: "Balance", align: "right", render: (i: any) => fmt$(i.balance) },
            ]} />
          </Card>
          <Card title={`Time (${hours(data.time.reduce((a: number, x: any) => a + x.minutes, 0))})`} pad={false} actions={<Btn small onClick={() => setTimeOpen(true)}>Add time</Btn>}>
            <Table rows={data.time} empty="No time logged." columns={[
              { key: "date", label: "Date", render: (x: any) => fmtDate(x.date) },
              { key: "memberId", label: "Who", render: (x: any) => boot.members.find((m) => m.id === x.memberId)?.name },
              { key: "minutes", label: "Time", align: "right", render: (x: any) => (x.end || !x.start ? hours(x.minutes) : <Pill tone="green">Running</Pill>) },
              { key: "notes", label: "Notes", hideSm: true },
              { key: "del", label: "", render: (x: any) => <button className="text-rose-500" onClick={async () => { if (confirm("Delete this time entry?")) { await run(() => delRec("time", x.id)); reload(); } }}><Trash2 size={14} /></button> },
            ]} />
          </Card>
          <Card title="Activity"><Activity items={data.activity} clientId={j.clientId} refId={j.id} refCol="jobs" onAdded={reload} /></Card>
        </div>
        <div className="space-y-5">
          <Card title="Client and property">
            <a href={`/crm/clients/${client?.id}`} className="text-[15px] font-bold text-slate-800 hover:underline">{client?.name}</a>
            <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addr(prop))}`} className="mt-1 block text-[14px] text-slate-600 hover:underline">{addr(prop)}</a>
            {prop?.notes && <div className="text-[13px] text-amber-700">{prop.notes}</div>}
            <div className="text-[14px] text-slate-600">{client?.phone}</div>
            {data.quote && <div className="mt-2"><Btn small href={`/crm/quotes/${data.quote.id}`}>Quote #{data.quote.num}</Btn></div>}
          </Card>
          <Card title="Details">
            <KV rows={[["Type", j.kind === "recurring" ? "Recurring" : "One-off"], ["Starts", fmtDate(j.startDate, true)], ["Ends", fmtDate(j.endDate, true)], ["Invoicing", j.billing === "per_visit" ? "Each visit" : j.billing === "none" ? "No reminder" : "When done"], ["Team", <span key="t" className="flex justify-end gap-1">{j.assignees.map((m: string) => <Avatar key={m} m={boot.members.find((x) => x.id === m)} />)}</span>], ["Invoiced", fmt$(b.invoiced)], ["Left to invoice", fmt$(b.toInvoice)], ["Deposits", fmt$(data.deposits.reduce((a: number, p: any) => a + p.amount, 0))]]} />
            {j.instructions && <div className="mt-3 rounded-lg bg-slate-50 p-3 text-[13.5px] text-slate-700"><b>Instructions:</b> {j.instructions}</div>}
          </Card>
          {(j.checklist ?? []).length > 0 && (
            <Card title="Checklist">
              <div className="space-y-1.5">{j.checklist.map((x: any) => <div key={x.id}><Toggle checked={!!x.done} onChange={async (v) => { await run(() => doAct("job.checklist", { id: j.id, itemId: x.id, done: v })); reload(); }} label={x.text} /></div>)}</div>
            </Card>
          )}
          {c && (
            <Card title="Job costing">
              <KV rows={[["Revenue", fmt$(c.revenue)], ["Line item cost", fmt$(c.lineCost)], ["Labor", `${fmt$(c.labor)} (${c.hours}h)`], ["Expenses", fmt$(c.expenses)], ["Profit", <b key="p" className={c.profit < 0 ? "text-rose-600" : "text-emerald-700"}>{fmt$(c.profit)}</b>], ["Margin", `${c.margin}%`]]} />
              {c.expLines.length > 0 && <ul className="mt-2 space-y-1 text-[12.5px] text-slate-500">{c.expLines.map((e: any, i: number) => <li key={i}>{fmtDate(e.date)} · {e.description} · {fmt$(e.amount)}</li>)}</ul>}
              <div className="mt-2 text-[12px] text-slate-400">Labor uses each person&apos;s hourly cost from Settings &gt; Team.</div>
            </Card>
          )}
          {j.notes && <Card title="Internal notes"><p className="whitespace-pre-line text-[14px] text-slate-700">{j.notes}</p></Card>}
        </div>
      </div>
      <Modal open={!!moving} onClose={() => setMoving(null)} title="Reschedule visit" footer={<><Btn onClick={() => setMoving(null)}>Cancel</Btn><Btn kind="primary" onClick={async () => { await run(() => doAct("visit.move", moving), "Visit moved"); setMoving(null); reload(); }}>Save</Btn></>}>
        {moving && <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Date"><Input type="date" value={moving.date} onValue={(v) => setMoving({ ...moving, date: v })} /></Field>
          <Field label="Start"><Input type="time" value={moving.startTime ?? ""} onValue={(v) => setMoving({ ...moving, startTime: v })} /></Field>
          <Field label="End"><Input type="time" value={moving.endTime ?? ""} onValue={(v) => setMoving({ ...moving, endTime: v })} /></Field>
          <Field label="Team" className="sm:col-span-3"><MembersPicker value={moving.assignees} onChange={(v) => setMoving({ ...moving, assignees: v })} /></Field>
        </div>}
      </Modal>
      <TimeDialog open={timeOpen} onClose={() => setTimeOpen(false)} jobId={j.id} onSaved={reload} />
      <PaymentDialog open={pay} onClose={() => setPay(false)} onSaved={reload} preset={{ clientId: j.clientId, jobId: j.id, quoteId: j.quoteId, label: `Deposit or payment for job #${j.num}` }} />
    </div>
  );
}

