"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Btn, call, Card, delRec, doAct, Field, fmt$, fmtDate, fmtWhen, Input, Loading, Menu, PageHead, run, saveRec, Select, StatusPill, Table, Textarea, useBoot, useView } from "@/components/crm/ui";
import { Activity, addr, ClientPicker, DocPreview, Draft, LineItemsEditor, PaymentDialog, PropertyPicker, SendDialog, TotalsEditor } from "@/components/crm/editors";
import { TERMS } from "@/lib/crm/money";

export default function InvoicePage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const router = useRouter();
  const sp = useSearchParams();
  const { boot } = useBoot();
  const { data, reload } = useView<any>(isNew ? null : "invoice", { id });
  const [inv, setInv] = useState<any>(null);
  const [client, setClient] = useState<any>(null);
  const [editing, setEditing] = useState(isNew);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [pay, setPay] = useState(false);
  useEffect(() => {
    if (isNew) {
      setInv({ subject: "For services rendered", items: [{ id: "li_first", name: "", qty: 1, unitPrice: 0, taxable: true }], jobIds: [], terms: boot?.settings.defaultTerms, message: boot?.settings.invoiceMessage, taxRateId: boot?.settings.taxRates.find((t) => t.isDefault)?.id ?? null });
      const cid = sp.get("client");
      if (cid) call(`/api/crm/rec?col=clients&id=${cid}`).then(setClient).catch(() => {});
    } else if (data) { setInv(data.rec); setClient(data.client); }
  }, [isNew, data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!inv || !boot || (!isNew && !data)) return <Loading />;
  const set = (p: any) => setInv((x: any) => ({ ...x, ...p }));
  const save = async (then?: "send") => {
    if (!client) { await run(async () => { throw new Error("Pick a client."); }); return; }
    const saved: any = await run(() => saveRec("invoices", { ...inv, clientId: client.id, propertyId: inv.propertyId || client.properties?.[0]?.id }), "Invoice saved");
    if (!saved) return;
    setEditing(false);
    if (then === "send") { const r = await run(() => doAct("invoice.send", { id: saved.id })); if (r) setDraft(r.draft); }
    if (isNew) router.replace(`/crm/invoices/${saved.id}`); else reload();
  };
  if (editing) {
    return (
      <div className="mx-auto max-w-4xl">
        <PageHead back={{ href: "/crm/invoices", label: "Invoices" }} title={isNew ? "New invoice" : `Edit invoice #${inv.num}`} />
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Client"><ClientPicker value={client?.id} onChange={(c) => { setClient(c); set({ propertyId: c?.properties?.[0]?.id }); }} /></Field>
            <Field label="Property">{client ? <PropertyPicker client={client} value={inv.propertyId} onChange={(v) => set({ propertyId: v })} /> : <div className="pt-2 text-[13px] text-slate-400">Pick a client first.</div>}</Field>
            <Field label="Subject" className="sm:col-span-2"><Input value={inv.subject} onValue={(v) => set({ subject: v })} /></Field>
            <Field label="Issue date" hint="Empty = the day you send it"><Input type="date" value={inv.issueDate ?? ""} onValue={(v) => set({ issueDate: v || undefined })} /></Field>
            <Field label="Payment terms"><Select value={inv.terms} onValue={(v) => set({ terms: v })} options={TERMS.map((t) => ({ id: t.id, label: t.label }))} /></Field>
            {inv.terms === "custom" && <Field label="Due date"><Input type="date" value={inv.dueDate ?? ""} onValue={(v) => set({ dueDate: v })} /></Field>}
          </div>
          <h3 className="mb-2 mt-6 text-[13px] font-bold uppercase tracking-wide text-slate-500">Line items</h3>
          <LineItemsEditor items={inv.items} onChange={(items) => set({ items })} showCost={boot.me.owner} />
          <div className="mt-5"><TotalsEditor doc={inv} onChange={set} /></div>
          <div className="mt-6 grid gap-4">
            <Field label="Message to the client"><Textarea value={inv.message ?? ""} onValue={(v) => set({ message: v })} /></Field>
            <Field label="Internal notes"><Textarea rows={2} value={inv.notes ?? ""} onValue={(v) => set({ notes: v })} /></Field>
          </div>
          <div className="mt-6 flex justify-end gap-2">
            <Btn onClick={() => (isNew ? router.push("/crm/invoices") : (setEditing(false), setInv(data.rec)))}>Cancel</Btn>
            <Btn onClick={() => save()}>Save draft</Btn>
            <Btn kind="primary" onClick={() => save("send")}>Save and send</Btn>
          </div>
        </Card>
      </div>
    );
  }
  const t = data.totals;
  const st = data.view.key;
  return (
    <div>
      <PageHead back={{ href: "/crm/invoices", label: "Invoices" }} title={<span className="flex flex-wrap items-center gap-3">Invoice #{inv.num}<StatusPill v={data.view} /></span>} sub={`${client?.name ?? ""} · ${fmt$(t.total)}${t.paid ? ` · balance ${fmt$(t.balance)}` : ""}`}
        actions={<>
          {["draft"].includes(st) && <Btn kind="primary" onClick={async () => { const r = await run(() => doAct("invoice.send", { id: inv.id })); if (r) { setDraft(r.draft); reload(); } }}>Send</Btn>}
          {["awaiting", "past_due", "draft"].includes(st) && <Btn kind={st === "draft" ? "secondary" : "primary"} onClick={() => setPay(true)}>Record payment</Btn>}
          {st === "past_due" && <Btn onClick={async () => { const r = await run(() => doAct("invoice.remind", { id: inv.id })); if (r) { setDraft(r.draft); reload(); } }}>Send a reminder</Btn>}
          {!["void"].includes(st) && <Btn onClick={() => setEditing(true)}>Edit</Btn>}
          <Menu label="More" items={[
            st !== "draft" && st !== "void" && { label: "Resend", onClick: async () => { const r = await run(() => doAct("invoice.send", { id: inv.id })); if (r) setDraft(r.draft); } },
            st === "draft" && { label: "Mark as sent (sent another way)", onClick: async () => { await run(() => doAct("invoice.status", { id: inv.id, status: "sent" })); reload(); } },
            ["awaiting", "past_due"].includes(st) && { label: "Mark as bad debt", onClick: async () => { if (confirm("Write off the balance as bad debt?")) { await run(() => doAct("invoice.status", { id: inv.id, status: "bad_debt" })); reload(); } } },
            st === "bad_debt" && { label: "Undo bad debt", onClick: async () => { await run(() => doAct("invoice.status", { id: inv.id, status: "sent" })); reload(); } },
            st !== "void" && { label: "Void", onClick: async () => { if (confirm("Void this invoice?")) { await run(() => doAct("invoice.status", { id: inv.id, status: "void" })); reload(); } } },
            st === "void" && { label: "Restore as draft", onClick: async () => { await run(() => doAct("invoice.status", { id: inv.id, status: "draft" })); reload(); } },
            { label: "Print or save as PDF", onClick: () => window.print() },
            { label: "Delete", danger: true, onClick: async () => { if (confirm("Delete this invoice?") && (await run(() => delRec("invoices", inv.id)))) router.push("/crm/invoices"); } },
          ]} />
        </>} />
      <div className="grid gap-5 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <DocPreview kind="Invoice" doc={inv} client={client ? { name: client.name, email: client.email, phone: client.phone, address: addr(client.properties?.find((p: any) => p.id === inv.propertyId) || client.properties?.[0]) } : null} company={boot.settings.company} totals={t} taxRates={boot.settings.taxRates}
            extra={boot.settings.paymentInstructions ? <p className="mt-5 whitespace-pre-line border-t border-slate-100 pt-4 text-[13px] text-slate-600">{boot.settings.paymentInstructions}</p> : null} />
        </div>
        <div className="space-y-5 print:hidden">
          <Card title="Payments" pad={false} actions={["awaiting", "past_due", "draft"].includes(st) ? <Btn small onClick={() => setPay(true)}>Add</Btn> : undefined}>
            <Table rows={data.payments} empty="No payments yet." columns={[
              { key: "date", label: "Date", render: (p: any) => fmtDate(p.date) }, { key: "method", label: "How", render: (p: any) => <span>{p.method}{p.reference ? <span className="block text-[12px] text-slate-400">{p.reference}</span> : null}</span> },
              { key: "amount", label: "Amount", align: "right", render: (p: any) => fmt$(p.amount) },
              { key: "x", label: "", render: (p: any) => p.amount > 0 && <Menu label="" items={[{ label: "Refund", onClick: async () => { const amt = prompt("Refund how much?", String(p.amount)); if (amt) { await run(() => doAct("payment.refund", { id: p.id, amount: Number(amt) }), "Refund recorded"); reload(); } } }, { label: "Delete payment", danger: true, onClick: async () => { if (confirm("Delete this payment?")) { await run(() => delRec("payments", p.id)); reload(); } } }]} /> },
            ]} />
            <div className="space-y-1 border-t border-slate-100 px-4 py-3 text-[14px]">
              <div className="flex justify-between"><span className="text-slate-500">Total</span><span>{fmt$(t.total)}</span></div>
              <div className="flex justify-between"><span className="text-slate-500">Paid</span><span>{fmt$(t.paid)}</span></div>
              {t.tips > 0 && <div className="flex justify-between"><span className="text-slate-500">Tips</span><span>{fmt$(t.tips)}</span></div>}
              <div className="flex justify-between font-bold"><span>Balance</span><span>{fmt$(t.balance)}</span></div>
            </div>
          </Card>
          <Card title="Details">
            <ul className="space-y-1.5 text-[13.5px] text-slate-600">
              {data.jobs.map((j: any) => <li key={j.id}><a className="crm-accent-text font-semibold hover:underline" href={`/crm/jobs/${j.id}`}>Job #{j.num} {j.title}</a></li>)}
              <li>Terms: {TERMS.find((x) => x.id === inv.terms)?.label}</li>
              {inv.sentAt && <li>Sent {fmtWhen(inv.sentAt)}</li>}
              {inv.viewedAt && <li>Viewed by the client {fmtWhen(inv.viewedAt)}</li>}
            </ul>
          </Card>
          {inv.notes && <Card title="Internal notes"><p className="whitespace-pre-line text-[14px] text-slate-700">{inv.notes}</p></Card>}
          <Card title="Activity"><Activity items={data.activity} clientId={inv.clientId} refId={inv.id} refCol="invoices" onAdded={reload} /></Card>
        </div>
      </div>
      <SendDialog draft={draft} onClose={() => setDraft(null)} title={`Send invoice #${inv.num}`} />
      <PaymentDialog open={pay} onClose={() => setPay(false)} onSaved={reload} preset={{ invoiceId: inv.id, clientId: inv.clientId, amount: t.balance > 0 ? t.balance : undefined, label: `Payment on invoice #${inv.num}` }} />
    </div>
  );
}
