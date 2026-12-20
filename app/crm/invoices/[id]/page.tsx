"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Btn, call, delRec, doAct, fmt$, fmtDate, fmtWhen, Input, inputCls, Loading, Menu, Pill, run, saveRec, Select, StatusPill, Table, Textarea, toast, useBoot, useView } from "@/components/crm/ui";
import { addr, ClientPicker, DocPreview, Draft, LineItemsEditor, PropertyPicker, SendDialog, TotalsEditor } from "@/components/crm/editors";
import { ClientBlock, Float, FormPage, HistoryPanel, LinesView, METHOD_LABEL, MoreBtn, NotesPanel, RecordTop, Section, SubHead, Switch, TotalsView , CustomFieldInput, customText, liveFields } from "@/components/crm/jb";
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
  const [editing, setEditing] = useState(isNew || sp.get("edit") === "1");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [acct, setAcct] = useState<number | null>(null);
  useEffect(() => {
    if (!boot) return;
    if (isNew) {
      setInv({ subject: "For services rendered", items: [{ id: "li_first", name: "", qty: 1, unitPrice: 0, taxable: true, serviceDate: boot.today }], jobIds: [], terms: boot.settings.defaultTerms, message: boot.settings.invoiceMessage, taxRateId: boot.settings.taxRates.find((t) => t.isDefault)?.id ?? null, salespersonId: boot.me.memberId });
      const cid = sp.get("client");
      if (cid) call(`/api/crm/rec?col=clients&id=${cid}`).then((c: any) => { setClient({ ...c, name: [c.firstName, c.lastName].filter(Boolean).join(" ") || c.companyName }); if (c.paymentTerms) setInv((x: any) => ({ ...x, terms: c.paymentTerms })); }).catch(() => {});
    } else if (data) { setInv(data.rec); setClient(data.client); }
  }, [isNew, data, boot]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (data?.rec?.clientId) call(`/api/crm/view/client?id=${data.rec.clientId}`).then((d: any) => setAcct(d.balance)).catch(() => {}); }, [data]);
  const autoSent = useRef(false);
  useEffect(() => {
    if (isNew || !data || autoSent.current || sp.get("send") !== "1") return;
    autoSent.current = true;
    router.replace(`/crm/invoices/${id}`);
    run(() => doAct("invoice.send", { id })).then((r: any) => { if (r) { setDraft(r.draft); reload(); } });
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!inv || !boot || (!isNew && !data)) return <Loading />;
  const set = (p: any) => setInv((x: any) => ({ ...x, ...p }));
  const s = boot.settings;
  const save = async (then?: "send") => {
    if (!client) { await run(async () => { throw new Error("Select a client first."); }); return; }
    const saved: any = await run(() => saveRec("invoices", { ...inv, clientId: client.id, propertyId: inv.propertyId || client.properties?.[0]?.id }), "Invoice saved");
    if (!saved) return;
    if (isNew && then === "send") { router.replace(`/crm/invoices/${saved.id}?send=1`); return; }
    if (!isNew) setEditing(false);
    if (then === "send") { const r = await run(() => doAct("invoice.send", { id: saved.id })); if (r) setDraft(r.draft); }
    if (isNew) router.replace(`/crm/invoices/${saved.id}`); else reload();
  };

  if (editing) {
    return (
      <FormPage kind="invoice" title={isNew ? "New Invoice" : `Edit Invoice #${inv.num}`}
        footer={<>
          <Btn onClick={() => (isNew ? router.push("/crm/invoices") : (setEditing(false), setInv(data.rec)))}>Cancel</Btn>
          <Btn onClick={() => save("send")}>Save and Send</Btn>
          <Btn kind="primary" onClick={() => save()}>Save Invoice</Btn>
        </>}>
        <Float label="Subject"><Input value={inv.subject} onValue={(v) => set({ subject: v })} /></Float>
        <div className="mt-4 grid gap-6 md:grid-cols-2">
          <div className="rounded-lg border border-[var(--crm-line)] p-3">
            <div className="mb-1.5 text-[13px] font-bold text-[var(--crm-text)]">Client</div>
            <ClientPicker value={client?.id} onChange={(c) => { setClient(c); set({ propertyId: c?.properties?.[0]?.id, ...(c?.paymentTerms ? { terms: c.paymentTerms } : {}) }); }} />
            {client && <div className="mt-2"><div className="mb-1 text-[13px] font-bold text-[var(--crm-text)]">Property address</div><PropertyPicker client={client} value={inv.propertyId} onChange={(v) => set({ propertyId: v })} /></div>}
          </div>
          <div className="divide-y divide-[var(--crm-line)] border-y border-[var(--crm-line)] text-[14px]">
            <Row k="Invoice #">{inv.num ? `#${inv.num}` : <span className="text-[var(--crm-muted)]">Set when saved</span>}</Row>
            <Row k="Issued date"><input type="date" className={inputCls} value={inv.issueDate ?? ""} onChange={(e) => set({ issueDate: e.target.value || undefined })} /></Row>
            <Row k="Payment terms"><Select value={inv.terms} onValue={(v) => set({ terms: v })} options={TERMS.map((t) => ({ id: t.id, label: t.label }))} /></Row>
            {inv.terms === "custom" && <Row k="Due date"><input type="date" className={inputCls} value={inv.dueDate ?? ""} onChange={(e) => set({ dueDate: e.target.value })} /></Row>}
            <Row k="Salesperson"><Select value={inv.salespersonId} onValue={(v) => set({ salespersonId: v || undefined })} options={boot.members.filter((m) => m.active).map((m) => ({ id: m.id, label: m.name }))} placeholder="Nobody" /></Row>
            {liveFields(boot.settings.customFields, "invoice").map((f) => <Row key={f.id} k={f.label}><CustomFieldInput f={f} value={inv.custom?.[f.id]} onChange={(v) => set({ custom: { ...(inv.custom ?? {}), [f.id]: v } })} /></Row>)}
          </div>
        </div>
        {!inv.issueDate && <div className="mt-1 text-right text-[12px] text-[var(--crm-muted)]">Left empty, the issue date is the day you send it.</div>}
        <SubHead>Product / Service</SubHead>
        <LineItemsEditor items={inv.items} onChange={(items) => set({ items })} showCost={boot.me.owner} serviceDates />
        <div className="mt-4"><TotalsEditor doc={inv} onChange={set} /></div>
        <SubHead>Client message</SubHead>
        <Textarea value={inv.message ?? ""} onValue={(v) => set({ message: v })} />
        <SubHead>Contract / Disclaimer</SubHead>
        <Textarea rows={3} value={inv.contract ?? ""} onValue={(v) => set({ contract: v })} />
        <SubHead>Internal notes</SubHead>
        <Textarea rows={2} value={inv.notes ?? ""} onValue={(v) => set({ notes: v })} placeholder="Only your team sees these" />
      </FormPage>
    );
  }

  const t = data.totals;
  const st = data.view.key;
  const prop = client?.properties?.find((p: any) => p.id === inv.propertyId) || client?.properties?.[0];
  const sales = boot.members.find((m) => m.id === inv.salespersonId);
  const open = ["awaiting", "past_due"].includes(st);
  const pays = (data.payments as any[]);
  const toggle = async (patch: any) => { await run(() => saveRec("invoices", { id: inv.id, ...patch })); reload(); };
  const hubUrl = async () => { const r: any = await run(() => doAct("client.hubLink", { id: inv.clientId })); return r ? `${r.link}/invoice/${inv.id}` : null; };
  const send = async () => { const r = await run(() => doAct("invoice.send", { id: inv.id })); if (r) { setDraft(r.draft); reload(); } };
  return (
    <div>
      <div className="crm-rec crm-doc grid gap-5 print:hidden">
        <div className="min-w-0 space-y-5">
          <RecordTop extra={<>{st === "draft" && <Btn kind="primary" onClick={send}>Send Invoice</Btn>}
          {(open || st === "draft") && t.balance > 0 && <Btn kind={st === "draft" ? "secondary" : "primary"} href={`/crm/payments/collect?client=${inv.clientId}&invoice=${inv.id}`}>Collect Payment</Btn>}
          {st === "past_due" && <Btn onClick={async () => { const r = await run(() => doAct("invoice.remind", { id: inv.id })); if (r) { setDraft(r.draft); reload(); } }}>Send Reminder</Btn>}
          <MoreBtn items={[
            st !== "void" && { label: st === "draft" ? "Send as Email or Text" : "Resend as Email or Text", onClick: send },
            { label: "Create Similar Invoice", onClick: async () => { const r = await run(() => doAct("invoice.duplicate", { id: inv.id }), "Copied"); if (r) router.push(`/crm/invoices/${r.id}?edit=1`); } },
            { label: "Copy Invoice Link", onClick: async () => { const r: any = await run(() => doAct("doc.link", { kind: "invoice", id: inv.id })); if (r?.link) { await navigator.clipboard.writeText(r.link).catch(() => {}); toast("Link copied"); } } },
            { label: "Preview as Client", onClick: async () => { if (st === "draft") { alert("Send or mark it as sent first; drafts aren't in the client hub."); return; } const u = await hubUrl(); if (u) window.open(u, "_blank"); } },
            { label: "Print or Save PDF", onClick: () => window.print() },
            { divider: true, label: "" },
            st === "draft" && { label: "Mark as Sent", onClick: async () => { await run(() => doAct("invoice.status", { id: inv.id, status: "sent" })); reload(); } },
            open && { label: "Close Invoice (write off as bad debt)", onClick: async () => { if (confirm("Write off the balance as bad debt?")) { await run(() => doAct("invoice.status", { id: inv.id, status: "bad_debt" })); reload(); } } },
            st === "bad_debt" && { label: "Reopen Invoice", onClick: async () => { await run(() => doAct("invoice.status", { id: inv.id, status: "sent" })); reload(); } },
            st !== "void" ? { label: "Void Invoice", onClick: async () => { if (confirm("Void this invoice?")) { await run(() => doAct("invoice.status", { id: inv.id, status: "void" })); reload(); } } } : { label: "Restore as Draft", onClick: async () => { await run(() => doAct("invoice.status", { id: inv.id, status: "draft" })); reload(); } },
            { label: "Delete", danger: true, onClick: async () => { if (confirm("Delete this invoice?") && (await run(() => delRec("invoices", inv.id)))) router.push("/crm/invoices"); } },
          ]} /></>} onEdit={st !== "void" ? () => setEditing(true) : undefined} kind="invoice" status={<StatusPill v={data.view} />} title={inv.subject}
            left={<ClientBlock client={client} address={addr(prop)} />}
            facts={[
              ["Invoice #", `#${inv.num}`],
              ...liveFields(boot.settings.customFields, "invoice").map((f): [string, any] => [f.label, customText(f, inv.custom?.[f.id]) || undefined]),
              ["Invoice for", data.jobs.length ? <span>{data.jobs.map((j: any) => <a key={j.id} className="crm-link mr-2" href={`/crm/jobs/${j.id}`}>Job #{j.num}</a>)}</span> : undefined],
              ["Issued", inv.issueDate ? fmtDate(inv.issueDate, true) : "Not sent yet"],
              ["Payment terms", TERMS.find((x) => x.id === inv.terms)?.label],
              ["Due date", inv.dueDate ? fmtDate(inv.dueDate, true) : undefined],
              ["Salesperson", sales?.name],
              ["Sent", inv.sentAt ? fmtWhen(inv.sentAt) : undefined],
              ["Viewed", inv.viewedAt ? fmtWhen(inv.viewedAt) : undefined],
            ]} />
          <Section title="Product / Service" pad={false} actions={st !== "void" ? <Btn small onClick={() => setEditing(true)}>Edit</Btn> : undefined}>
            <LinesView items={inv.items} serviceDates={inv.items.some((l: any) => l.serviceDate)} />
            <TotalsView rows={[
              ["Subtotal", fmt$(t.subtotal)],
              t.discount > 0 && ["Discount", `-${fmt$(t.discount)}`],
              t.tax > 0 && [s.taxRates.find((r) => r.id === inv.taxRateId)?.name ?? "Tax", fmt$(t.tax)],
              ["Total", fmt$(t.total), "bold"],
              t.paid !== 0 && ["Payments and deposits", `-${fmt$(t.paid)}`, "muted"],
              ["Invoice balance", fmt$(t.balance), "shade"],
              acct != null && ["Account balance", fmt$(acct), "muted"],
            ]} />
          </Section>
          <Section title="Payments" pad={false} actions={t.balance > 0 && st !== "void" ? <Btn small href={`/crm/payments/collect?client=${inv.clientId}&invoice=${inv.id}`}>Collect Payment</Btn> : undefined}>
            <Table rows={pays} empty="No payments yet." columns={[
              { key: "date", label: "Date", render: (p: any) => fmtDate(p.date, true) },
              { key: "method", label: "Method", render: (p: any) => <span>{METHOD_LABEL[p.method] || p.method}{p.reference ? <span className="block text-[12px] text-[var(--crm-muted)]">{p.reference}</span> : null}</span> },
              { key: "status", label: "Status", render: (p: any) => p.amount < 0 ? <Pill>Refund</Pill> : p.status === "pending" ? <Pill tone="amber">Pending</Pill> : p.status === "failed" ? <Pill tone="red">Failed</Pill> : p.status === "refunded" ? <Pill>Refunded</Pill> : <Pill tone="green">Succeeded</Pill> },
              { key: "amount", label: "Amount", align: "right", render: (p: any) => <span>{fmt$(p.amount)}{p.fee ? <span className="block text-[12px] text-[var(--crm-muted)]">fee {fmt$(p.fee)}</span> : null}</span> },
              { key: "x", label: "", render: (p: any) => p.amount > 0 && p.status !== "refunded" && p.status !== "failed" && <Menu label="" items={[
                boot.me.owner && { label: p.stripe ? "Refund to the client's card or bank" : "Record a refund", onClick: async () => { const amt = prompt("Refund how much?", String(p.amount)); if (amt && confirm(p.stripe ? `Send ${fmt$(Number(amt))} back through Stripe? This can't be undone.` : `Record a ${fmt$(Number(amt))} refund?`)) { await run(() => doAct(p.stripe ? "stripe.refund" : "payment.refund", { id: p.id, amount: Number(amt) }), "Refund done"); reload(); } } },
                !p.stripe && { label: "Delete payment", danger: true, onClick: async () => { if (confirm("Delete this payment?")) { await run(() => delRec("payments", p.id)); reload(); } } },
              ]} /> },
            ]} />
          </Section>
          {inv.message && <Section title="Client message"><p className="whitespace-pre-line text-[14px] text-[var(--crm-text)]">{inv.message}</p></Section>}
          {inv.contract && <Section title="Contract / Disclaimer"><p className="whitespace-pre-line text-[14px] text-[var(--crm-text)]">{inv.contract}</p></Section>}
        </div>
        <div className="space-y-5">
          <Section title="Client hub payments">
            <Switch label="Card" checked={inv.allowCard ?? s.payments.invoiceCard} onChange={(v) => toggle({ allowCard: v })} />
            <Switch label="Bank payment (ACH)" checked={inv.allowAch ?? s.payments.invoiceAch} onChange={(v) => toggle({ allowAch: v })} />
            <Switch label="Partial payments" sub="The client can pay part of the balance" checked={!!inv.allowPartial} onChange={(v) => toggle({ allowPartial: v })} />
          </Section>
          <Section title="Client view">
            <p className="mb-1 text-[13px] text-[var(--crm-muted)]">What the client sees on this invoice.</p>
            {([["qty", "Quantities"], ["unitPrice", "Unit prices"], ["lineTotals", "Line item totals"], ["balance", "Account balance"], ["lateStamp", "Late stamp"]] as const).map(([k, label]) => (
              <Switch key={k} label={label} checked={k === "lateStamp" || k === "balance" ? !!inv.show?.[k] : inv.show?.[k] !== false} onChange={(v) => toggle({ show: { ...(inv.show ?? {}), [k]: v } })} />
            ))}
          </Section>
          {inv.notes && <Section title="Internal notes"><p className="whitespace-pre-line text-[14px] text-[var(--crm-text)]">{inv.notes}</p></Section>}
          <NotesPanel items={data.activity} clientId={inv.clientId} refCol="invoices" refId={inv.id} onAdded={reload} />
          <HistoryPanel items={data.activity} />
        </div>
      </div>
      <div className="hidden print:block">
        <DocPreview kind="Invoice" doc={inv} client={client ? { name: client.name, email: client.email, phone: client.phone, address: addr(prop) } : null} company={s.company} totals={t} taxRates={s.taxRates}
          extra={s.paymentInstructions ? <p className="mt-5 whitespace-pre-line border-t border-slate-100 pt-4 text-[13px] text-[var(--crm-text)]">{s.paymentInstructions}</p> : null} />
      </div>
      <SendDialog draft={draft} onClose={() => setDraft(null)} title={`Send invoice #${inv.num}`} />
    </div>
  );
}

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="grid grid-cols-[140px_1fr] items-center gap-3 py-2"><span className="font-semibold text-[var(--crm-text)]">{k}</span><div>{children}</div></div>;
