"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Btn, call, delRec, doAct, fmt$, fmtDate, fmtWhen, Input, inputCls, Loading, run, saveRec, Select, StatusPill, Textarea, Toggle, toast, useBoot, useView } from "@/components/crm/ui";
import { addr, ClientPicker, DocPreview, Draft, LineItemsEditor, PropertyPicker, SendDialog, TotalsEditor } from "@/components/crm/editors";
import { ClientBlock, Float, FormPage, HistoryPanel, LinesView, MoreBtn, NotesPanel, RecordTop, Section, SubHead, Switch, TotalsView , CustomFieldInput, customText, liveFields } from "@/components/crm/jb";
import { TemplatesDrawer } from "@/components/crm/Templates";
import { totals as calc } from "@/lib/crm/money";

export default function QuotePage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const router = useRouter();
  const sp = useSearchParams();
  const { boot, reload: reloadBoot } = useBoot();
  const { data, reload } = useView<any>(isNew ? null : "quote", { id });
  const [q, setQ] = useState<any>(null);
  const [client, setClient] = useState<any>(null);
  const [editing, setEditing] = useState(isNew || sp.get("edit") === "1");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [tpl, setTpl] = useState(false);
  const [applyMsg, setApplyMsg] = useState(false);
  const [applyContract, setApplyContract] = useState(false);
  const applyTemplate = async (tid: string) => {
    const t: any = await run(() => call(`/api/crm/rec?col=templates&id=${tid}`));
    if (!t) return;
    setQ((x: any) => ({ ...x, templateId: t.id, title: x.title || t.title || t.name, intro: t.intro ?? x.intro, introImage: t.introImage ?? x.introImage, items: t.items.map((l: any) => ({ ...l, id: `li_${Math.random().toString(36).slice(2, 9)}` })), discount: t.discount ?? null, deposit: t.deposit ?? x.deposit, message: t.message || x.message, contract: t.contract || x.contract }));
  };
  useEffect(() => {
    if (!boot) return;
    if (isNew) {
      const s = boot.settings;
      setQ({ title: "", items: [{ id: "li_first", name: "", qty: 1, unitPrice: 0, taxable: true }], message: s.quoteMessage, contract: s.defaultContract, deposit: s.defaultDepositPct ? { kind: "pct", value: s.defaultDepositPct } : null, taxRateId: s.taxRates.find((t) => t.isDefault)?.id ?? null, salespersonId: boot.me.memberId });
      const cid = sp.get("client");
      if (cid) call(`/api/crm/rec?col=clients&id=${cid}`).then((c: any) => setClient({ ...c, name: [c.firstName, c.lastName].filter(Boolean).join(" ") || c.companyName })).catch(() => {});
      const tid = sp.get("template");
      if (tid) setTimeout(() => applyTemplate(tid), 0);
    } else if (data) { setQ(data.rec); setClient(data.client); }
  }, [isNew, data, boot]); // eslint-disable-line react-hooks/exhaustive-deps
  const autoSent = useRef(false);
  useEffect(() => {
    if (isNew || !data || autoSent.current || sp.get("send") !== "1") return;
    autoSent.current = true;
    router.replace(`/crm/quotes/${id}`);
    run(() => doAct("quote.send", { id })).then((r: any) => { if (r) { setDraft(r.draft); reload(); } });
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!q || !boot || (!isNew && !data)) return <Loading />;
  const set = (p: any) => setQ((x: any) => ({ ...x, ...p }));
  const owner = boot.me.owner;
  const s = boot.settings;
  const hubUrl = async (path = "") => { const r: any = await run(() => doAct("client.hubLink", { id: q.clientId })); return r ? `${r.link}${path}` : null; };

  const save = async (then?: "send" | "convert") => {
    if (!client) { await run(async () => { throw new Error("Select a client first."); }); return; }
    const saved: any = await run(() => saveRec("quotes", { ...q, clientId: client.id, propertyId: q.propertyId || client.properties?.[0]?.id }), "Quote saved");
    if (!saved) return;
    if (owner && (applyMsg || applyContract)) {
      await run(() => doAct("settings.save", { settings: { ...(applyMsg ? { quoteMessage: q.message } : {}), ...(applyContract ? { defaultContract: q.contract } : {}) } }));
      reloadBoot();
    }
    if (isNew && then === "send") { router.replace(`/crm/quotes/${saved.id}?send=1`); return; }
    if (!isNew) setEditing(false);
    if (then === "send") { const r = await run(() => doAct("quote.send", { id: saved.id })); if (r) setDraft(r.draft); }
    if (then === "convert") { const r = await run(() => doAct("quote.convert", { id: saved.id }), "Job created"); if (r) { router.push(`/crm/jobs/${r.id}`); return; } }
    if (isNew) router.replace(`/crm/quotes/${saved.id}`); else reload();
  };

  if (editing) {
    const t = calc(q, s);
    return (
      <>
        <FormPage kind="quote" title={isNew ? "New Quote" : `Edit Quote #${q.num}`} top={<Btn small onClick={() => setTpl(true)}>Use a template</Btn>}
          footer={<>
            <Btn onClick={() => (isNew ? router.push("/crm/quotes") : (setEditing(false), setQ(data.rec)))}>Cancel</Btn>
            <Btn onClick={() => save("convert")}>Save and Convert to Job</Btn>
            <Btn onClick={() => save("send")}>Save and Send</Btn>
            <Btn kind="primary" onClick={() => save()}>Save Quote</Btn>
          </>}>
          <Float label="Job title"><Input value={q.title} onValue={(v) => set({ title: v })} placeholder="" aria-label="Quote title" /></Float>
          <div className="mt-4 grid gap-6 md:grid-cols-2">
            <div className="space-y-3">
              <div className="rounded-lg border border-[var(--crm-line)] p-3">
                <div className="mb-1.5 text-[13px] font-bold text-[var(--crm-text)]">Client</div>
                <ClientPicker value={client?.id} onChange={(c) => { setClient(c); set({ propertyId: c?.properties?.[0]?.id }); }} />
                {client && <div className="mt-2"><div className="mb-1 text-[13px] font-bold text-[var(--crm-text)]">Property address</div><PropertyPicker client={client} value={q.propertyId} onChange={(v) => set({ propertyId: v })} /></div>}
              </div>
            </div>
            <div className="divide-y divide-[var(--crm-line)] border-y border-[var(--crm-line)] text-[14px]">
              <Row k="Quote #">{q.num ? `#${q.num}` : <span className="text-[var(--crm-muted)]">Set when saved</span>}</Row>
              <Row k="Salesperson"><Select value={q.salespersonId} onValue={(v) => set({ salespersonId: v || undefined })} options={boot.members.filter((m) => m.active).map((m) => ({ id: m.id, label: m.name }))} placeholder="Nobody" /></Row>
              <Row k="Good until"><input type="date" className={inputCls} value={q.expiresAt ?? ""} onChange={(e) => set({ expiresAt: e.target.value || undefined })} /></Row>
            {liveFields(boot.settings.customFields, "quote").map((f) => <Row key={f.id} k={f.label}><CustomFieldInput f={f} value={q.custom?.[f.id]} onChange={(v) => set({ custom: { ...(q.custom ?? {}), [f.id]: v } })} /></Row>)}
            </div>
          </div>

          <SubHead>Introduction</SubHead>
          <div className="grid gap-3 md:grid-cols-[1fr_260px]">
            <Textarea rows={3} placeholder="Project summary shown at the top of the quote (optional)" value={q.intro ?? ""} onValue={(v) => set({ intro: v })} />
            <Float label="Cover image link"><input className={inputCls} value={q.introImage ?? ""} onChange={(e) => set({ introImage: e.target.value || undefined })} placeholder="https://…" /></Float>
          </div>

          <SubHead>Product / Service</SubHead>
          <LineItemsEditor quote items={q.items} onChange={(items) => set({ items })} showCost={owner} />
          <div className="mt-4"><TotalsEditor doc={q} onChange={set} deposit showCost={owner} /></div>
          {t.deposit > 0 && <div className="mt-1 text-right text-[12px] text-[var(--crm-muted)]">The client pays {fmt$(t.deposit)} to book when they approve.</div>}

          <SubHead>Client message</SubHead>
          <Textarea rows={3} value={q.message ?? ""} onValue={(v) => set({ message: v })} />
          {owner && <div className="mt-1.5"><Toggle checked={applyMsg} onChange={setApplyMsg} label="Apply to all future quotes" /></div>}
          <SubHead>Contract / Disclaimer</SubHead>
          <Textarea rows={4} value={q.contract ?? ""} onValue={(v) => set({ contract: v })} placeholder="Terms printed at the bottom of the quote" />
          {owner && <div className="mt-1.5"><Toggle checked={applyContract} onChange={setApplyContract} label="Apply to all future quotes" /></div>}
          <SubHead>Internal notes</SubHead>
          <Textarea rows={2} value={q.notes ?? ""} onValue={(v) => set({ notes: v })} placeholder="Only your team sees these" />
        </FormPage>
        <TemplatesDrawer open={tpl} onClose={() => setTpl(false)} onPick={applyTemplate} />
      </>
    );
  }

  const t = data.totals;
  const st = data.view.key;
  const deps = (data.deposits as any[]).filter((p) => p.status !== "failed");
  const depositPaid = deps.reduce((a, p) => a + p.amount, 0);
  const prop = client?.properties?.find((p: any) => p.id === q.propertyId) || client?.properties?.[0];
  const sales = boot.members.find((m) => m.id === q.salespersonId);
  const canSend = ["draft", "sent", "changes", "expired"].includes(st);
  const collect = () => router.push(`/crm/payments/collect?client=${q.clientId}&quote=${q.id}`);
  return (
    <div>
      <div className="crm-rec crm-doc crm-full grid gap-5 print:hidden">
        <div className="min-w-0 space-y-5">
          {st === "changes" && q.changesNote && <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-[14px] text-rose-900"><b>The client asked for changes:</b> {q.changesNote}</div>}
          <RecordTop extra={<>{canSend && <Btn kind={st === "approved" ? "secondary" : "primary"} onClick={async () => { const r = await run(() => doAct("quote.send", { id: q.id })); if (r) { setDraft(r.draft); reload(); } }}>{st === "draft" ? "Send Quote" : "Resend"}</Btn>}
          {st === "approved" && <Btn kind="primary" onClick={async () => { const r = await run(() => doAct("quote.convert", { id: q.id }), "Job created"); if (r) router.push(`/crm/jobs/${r.id}`); }}>Convert to Job</Btn>}
          {t.deposit > 0 && depositPaid < t.deposit && <Btn onClick={collect}>Collect Deposit</Btn>}
          {q.jobId && <Btn href={`/crm/jobs/${q.jobId}`}>View Job</Btn>}
          <MoreBtn items={[
            st !== "converted" && { label: "Convert to Job", onClick: async () => { const r = await run(() => doAct("quote.convert", { id: q.id }), "Job created"); if (r) router.push(`/crm/jobs/${r.id}`); } },
            { label: "Create Similar Quote", onClick: async () => { const r = await run(() => doAct("quote.duplicate", { id: q.id }), "Copied"); if (r) router.push(`/crm/quotes/${r.id}?edit=1`); } },
            { label: "Save as Template", onClick: async () => { const name = prompt("Template name", q.title); if (name) { const r = await run(() => doAct("quote.toTemplate", { id: q.id, name }), "Template saved"); if (r) router.push(`/crm/quotes/templates/${r.id}`); } } },
            { divider: true, label: "" },
            canSend && { label: "Send as Email or Text", onClick: async () => { const r = await run(() => doAct("quote.send", { id: q.id })); if (r) { setDraft(r.draft); reload(); } } },
            ["sent", "changes", "draft", "expired"].includes(st) && { label: "Mark as Approved", onClick: async () => { await run(() => doAct("quote.approve", { id: q.id }), "Marked approved"); reload(); } },
            st === "draft" && { label: "Mark as Awaiting Response", onClick: async () => { await run(() => doAct("quote.status", { id: q.id, status: "sent" })); reload(); } },
            { label: "Collect Deposit", onClick: collect },
            { divider: true, label: "" },
            { label: "Copy Quote Link", onClick: async () => { const r: any = await run(() => doAct("doc.link", { kind: "quote", id: q.id })); if (r?.link) { await navigator.clipboard.writeText(r.link).catch(() => {}); toast("Link copied"); } } },
            { label: "Preview as Client", onClick: async () => { const u = await hubUrl(`/quote/${q.id}`); if (u) window.open(u, "_blank"); } },
            ["sent", "changes", "draft"].includes(st) && { label: "Collect Signature (on this device)", onClick: async () => { if (st === "draft") await run(() => doAct("quote.status", { id: q.id, status: "sent" })); const u = await hubUrl(`/quote/${q.id}`); if (u) window.open(u, "_blank"); } },
            { label: "Print or Save PDF", onClick: () => window.print() },
            { divider: true, label: "" },
            st !== "archived" ? { label: "Archive", onClick: async () => { await run(() => doAct("quote.status", { id: q.id, status: "archived" })); reload(); } } : { label: "Unarchive", onClick: async () => { await run(() => doAct("quote.status", { id: q.id, status: "draft" })); reload(); } },
            { label: "Delete", danger: true, onClick: async () => { if (confirm("Delete this quote?") && (await run(() => delRec("quotes", q.id)))) router.push("/crm/quotes"); } },
          ]} /></>} onEdit={st !== "converted" ? () => setEditing(true) : undefined} kind="quote" status={<StatusPill v={data.view} />} title={q.title || `Quote for ${client?.name ?? ""}`}
            left={<ClientBlock client={client} address={addr(prop)} />}
            facts={[
              ["Quote #", `#${q.num}`],
              ...liveFields(boot.settings.customFields, "quote").map((f): [string, any] => [f.label, customText(f, q.custom?.[f.id]) || undefined]),
              ["Salesperson", sales?.name],
              ["Created", fmtDate(q.createdAt.slice(0, 10), true)],
              ["Sent", q.sentAt ? fmtWhen(q.sentAt) : undefined],
              ["Viewed", q.viewedAt ? fmtWhen(q.viewedAt) : undefined],
              ["Approved", q.approvedAt ? `${fmtWhen(q.approvedAt)}${q.approvedBy ? ` by ${q.approvedBy}` : ""}` : undefined],
              ["Good until", q.expiresAt ? fmtDate(q.expiresAt, true) : undefined],
              ["Required deposit", t.deposit ? fmt$(t.deposit) : undefined],
              ["From request", q.requestId ? <a className="crm-link" href={`/crm/requests/${q.requestId}`}>View request</a> : undefined],
            ]} />
          {(q.intro || q.introImage) && (
            <Section title="Introduction">
              <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
                {q.intro && <p className="whitespace-pre-line text-[14px] text-[var(--crm-text)]">{q.intro}</p>}
                {q.introImage && <img src={q.introImage} alt="" className="max-h-56 rounded-lg border object-cover" />}
              </div>
            </Section>
          )}
          <Section title="Product / Service" pad={false} actions={st !== "converted" ? <Btn small onClick={() => setEditing(true)}>Edit</Btn> : undefined}>
            <LinesView items={q.items} showCost={owner} />
            <TotalsView rows={[
              ["Subtotal", fmt$(t.subtotal)],
              t.discount > 0 && ["Discount", `-${fmt$(t.discount)}`],
              t.tax > 0 && [s.taxRates.find((r) => r.id === q.taxRateId)?.name ?? "Tax", fmt$(t.tax)],
              ["Total", fmt$(t.total), "bold"],
              t.deposit > 0 && ["Required deposit", fmt$(t.deposit)],
              deps.length > 0 && [`Deposit collected • ${fmtDate(deps[deps.length - 1].date)}`, fmt$(depositPaid), "muted"],
              t.deposit > 0 && ["Outstanding deposit", fmt$(Math.max(0, t.deposit - depositPaid)), "shade"],
            ]} />
          </Section>
          {q.message && <Section title="Client message"><p className="whitespace-pre-line text-[14px] text-[var(--crm-text)]">{q.message}</p></Section>}
          {q.contract && <Section title="Contract / Disclaimer"><p className="whitespace-pre-line text-[14px] text-[var(--crm-text)]">{q.contract}</p></Section>}
        </div>
        <div className="space-y-5">
          <Section title="Client hub payments">
            <p className="mb-2 text-[13px] text-[var(--crm-muted)]">How the client can pay the deposit online.</p>
            <Switch label="Card" checked={q.allowCard ?? s.payments.quoteCard} onChange={async (v) => { await run(() => saveRec("quotes", { id: q.id, allowCard: v })); reload(); }} />
            <Switch label="Bank payment (ACH)" checked={q.allowAch ?? s.payments.quoteAch} onChange={async (v) => { await run(() => saveRec("quotes", { id: q.id, allowAch: v })); reload(); }} />
          </Section>
          {q.notes && <Section title="Internal notes"><p className="whitespace-pre-line text-[14px] text-[var(--crm-text)]">{q.notes}</p></Section>}
          <NotesPanel items={data.activity} clientId={q.clientId} refCol="quotes" refId={q.id} onAdded={reload} />
          <HistoryPanel items={data.activity} />
        </div>
      </div>
      <div className="hidden print:block">
        <DocPreview kind="Quote" doc={q} client={client ? { name: client.name, email: client.email, phone: client.phone, address: addr(prop) } : null} company={s.company} totals={t} taxRates={s.taxRates} />
      </div>
      <SendDialog draft={draft} onClose={() => setDraft(null)} title={`Send quote #${q.num}`} />
    </div>
  );
}

const Row = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="grid grid-cols-[140px_1fr] items-center gap-3 py-2"><span className="font-semibold text-[var(--crm-text)]">{k}</span><div>{children}</div></div>;
