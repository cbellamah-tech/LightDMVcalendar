"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Btn, call, Card, delRec, doAct, Field, fmt$, fmtWhen, Input, Loading, Menu, PageHead, run, saveRec, Select, StatusPill, Textarea, useBoot, useView } from "@/components/crm/ui";
import { Activity, addr, ClientPicker, DocPreview, Draft, LineItemsEditor, PaymentDialog, PropertyPicker, SendDialog, TotalsEditor } from "@/components/crm/editors";
import { totals as calc } from "@/lib/crm/money";

export default function QuotePage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const router = useRouter();
  const sp = useSearchParams();
  const { boot } = useBoot();
  const { data, reload } = useView<any>(isNew ? null : "quote", { id });
  const [q, setQ] = useState<any>(null);
  const [client, setClient] = useState<any>(null);
  const [editing, setEditing] = useState(isNew);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pay, setPay] = useState(false);
  useEffect(() => {
    if (isNew) {
      setQ({ title: "", items: [{ id: "li_first", name: "", qty: 1, unitPrice: 0, taxable: true }], message: boot?.settings.quoteMessage, taxRateId: boot?.settings.taxRates.find((t) => t.isDefault)?.id ?? null });
      const cid = sp.get("client");
      if (cid) call(`/api/crm/rec?col=clients&id=${cid}`).then(setClient).catch(() => {});
    } else if (data) { setQ(data.rec); setClient(data.client); if (data.rec.status === "draft" && !data.rec.items.length) setEditing(true); }
  }, [isNew, data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!q || !boot || (!isNew && !data)) return <Loading />;
  const set = (p: any) => setQ((x: any) => ({ ...x, ...p }));
  const save = async (then?: "send") => {
    if (!client) { await run(async () => { throw new Error("Pick a client."); }); return; }
    const saved: any = await run(() => saveRec("quotes", { ...q, clientId: client.id, propertyId: q.propertyId || client.properties?.[0]?.id }), "Quote saved");
    if (!saved) return;
    setEditing(false);
    if (then === "send") { const r = await run(() => doAct("quote.send", { id: saved.id })); if (r) setDraft(r.draft); }
    if (isNew) router.replace(`/crm/quotes/${saved.id}`); else reload();
  };
  const owner = boot.me.owner;
  if (editing) {
    return (
      <div className="mx-auto max-w-4xl">
        <PageHead back={{ href: "/crm/quotes", label: "Quotes" }} title={isNew ? "New quote" : `Edit quote #${q.num}`} />
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Client"><ClientPicker value={client?.id} onChange={(c) => { setClient(c); set({ propertyId: c?.properties?.[0]?.id }); }} /></Field>
            <Field label="Property">{client ? <PropertyPicker client={client} value={q.propertyId} onChange={(v) => set({ propertyId: v })} /> : <div className="pt-2 text-[13px] text-slate-400">Pick a client first.</div>}</Field>
            <Field label="Quote title" className="sm:col-span-2"><Input value={q.title} onValue={(v) => set({ title: v })} placeholder="e.g. Front of house package" /></Field>
          </div>
          <h3 className="mb-2 mt-6 text-[13px] font-bold uppercase tracking-wide text-slate-500">Line items</h3>
          <LineItemsEditor quote items={q.items} onChange={(items) => set({ items })} showCost={owner} />
          <div className="mt-5"><TotalsEditor doc={q} onChange={set} deposit showCost={owner} /></div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <Field label="Message to the client" className="sm:col-span-2"><Textarea rows={3} value={q.message ?? ""} onValue={(v) => set({ message: v })} /></Field>
            <Field label="Internal notes (the client never sees these)" className="sm:col-span-2"><Textarea rows={2} value={q.notes ?? ""} onValue={(v) => set({ notes: v })} /></Field>
            <Field label="Good until"><Input type="date" value={q.expiresAt ?? ""} onValue={(v) => set({ expiresAt: v })} /></Field>
            <Field label="Salesperson"><Select value={q.salespersonId} onValue={(v) => set({ salespersonId: v || undefined })} options={boot.members.map((m) => ({ id: m.id, label: m.name }))} placeholder="Nobody" /></Field>
          </div>
          <div className="mt-6 flex flex-wrap justify-end gap-2">
            <Btn onClick={() => (isNew ? router.push("/crm/quotes") : (setEditing(false), setQ(data.rec)))}>Cancel</Btn>
            <Btn onClick={() => save()}>Save</Btn>
            <Btn kind="primary" onClick={() => save("send")}>Save and send</Btn>
          </div>
        </Card>
      </div>
    );
  }
  const t = data.totals;
  const st = data.view.key;
  const depositPaid = data.deposits.reduce((a: number, p: any) => a + p.amount, 0);
  return (
    <div>
      <PageHead back={{ href: "/crm/quotes", label: "Quotes" }} title={<span className="flex flex-wrap items-center gap-3">Quote #{q.num}<StatusPill v={data.view} /></span>} sub={`${client?.name ?? ""} · ${fmt$(t.total)}`}
        actions={<>
          {["draft", "sent", "changes", "expired"].includes(st) && <Btn kind="primary" onClick={async () => { const r = await run(() => doAct("quote.send", { id: q.id })); if (r) { setDraft(r.draft); reload(); } }}>{st === "draft" ? "Send" : "Resend"}</Btn>}
          {st === "approved" && <Btn kind="primary" onClick={async () => { const r = await run(() => doAct("quote.convert", { id: q.id }), "Job created"); if (r) router.push(`/crm/jobs/${r.id}`); }}>Convert to job</Btn>}
          {q.jobId && <Btn href={`/crm/jobs/${q.jobId}`}>Open job</Btn>}
          {!["converted"].includes(st) && <Btn onClick={() => setEditing(true)}>Edit</Btn>}
          <Menu label="More" items={[
            ["sent", "changes", "draft", "expired"].includes(st) && { label: "Mark approved (client said yes)", onClick: async () => { await run(() => doAct("quote.approve", { id: q.id }), "Marked approved"); reload(); } },
            ["sent", "changes", "draft", "expired"].includes(st) && { label: "Convert to job now", onClick: async () => { const r = await run(() => doAct("quote.convert", { id: q.id })); if (r) router.push(`/crm/jobs/${r.id}`); } },
            t.deposit > 0 && { label: "Record the deposit", onClick: () => setPay(true) },
            { label: "Copy to a new quote", onClick: async () => { const r = await run(() => doAct("quote.duplicate", { id: q.id }), "Copied"); if (r) router.push(`/crm/quotes/${r.id}`); } },
            { label: "Print or save as PDF", onClick: () => window.print() },
            st === "draft" && { label: "Mark as sent (sent another way)", onClick: async () => { await run(() => doAct("quote.status", { id: q.id, status: "sent" })); reload(); } },
            st !== "archived" && { label: "Archive", onClick: async () => { await run(() => doAct("quote.status", { id: q.id, status: "archived" })); reload(); } },
            st === "archived" && { label: "Unarchive", onClick: async () => { await run(() => doAct("quote.status", { id: q.id, status: "draft" })); reload(); } },
            { label: "Delete", danger: true, onClick: async () => { if (confirm("Delete this quote?") && (await run(() => delRec("quotes", q.id)))) router.push("/crm/quotes"); } },
          ]} />
        </>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {st === "changes" && q.changesNote && <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50 p-4 text-[14px] text-violet-900"><b>The client asked for changes:</b> {q.changesNote}</div>}
          <DocPreview kind="Quote" doc={q} client={client ? { name: client.name, email: client.email, phone: client.phone, address: addr(client.properties?.find((p: any) => p.id === q.propertyId) || client.properties?.[0]) } : null} company={boot.settings.company} totals={t} taxRates={boot.settings.taxRates} />
        </div>
        <div className="space-y-5 print:hidden">
          <Card title="Status">
            <ul className="space-y-1.5 text-[13.5px] text-slate-600">
              <li>Created {fmtWhen(q.createdAt)}</li>
              {q.sentAt && <li>Sent {fmtWhen(q.sentAt)}</li>}
              {q.viewedAt && <li>Viewed by the client {fmtWhen(q.viewedAt)}</li>}
              {q.approvedAt && <li className="font-semibold text-emerald-700">Approved {fmtWhen(q.approvedAt)}{q.approvedBy ? ` by ${q.approvedBy}` : ""}</li>}
            </ul>
            {t.deposit > 0 && <div className="mt-3 rounded-lg bg-slate-50 p-3 text-[13.5px]">Deposit {fmt$(t.deposit)} · paid {fmt$(depositPaid)} {depositPaid < t.deposit && <Btn small className="ml-2" onClick={() => setPay(true)}>Record</Btn>}</div>}
            {owner && t.cost > 0 && <div className="mt-3 text-[13px] text-slate-500">Item cost {fmt$(t.cost)} · margin {Math.round(((t.subtotal - t.discount - t.cost) / ((t.subtotal - t.discount) || 1)) * 100)}%</div>}
          </Card>
          {q.notes && <Card title="Internal notes"><p className="whitespace-pre-line text-[14px] text-slate-700">{q.notes}</p></Card>}
          <Card title="Activity"><Activity items={data.activity} clientId={q.clientId} refId={q.id} refCol="quotes" onAdded={reload} /></Card>
        </div>
      </div>
      <SendDialog draft={draft} onClose={() => setDraft(null)} title={`Send quote #${q.num}`} />
      <PaymentDialog open={pay} onClose={() => setPay(false)} onSaved={reload} preset={{ clientId: q.clientId, quoteId: q.id, jobId: q.jobId, amount: Math.max(0, calc(q, boot.settings).deposit - depositPaid), label: `Deposit for quote #${q.num}` }} />
    </div>
  );
}
