"use client";

import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Btn, Input, inputCls, run, saveRec, Textarea, Toggle, useBoot, useView } from "./ui";
import { CustomFieldInput, Float, FormPage, liveFields, SubHead } from "./jb";
import { TERMS } from "@/lib/crm/money";
import type { Client, Property } from "@/lib/crm/types";

const uid = () => Math.random().toString(36).slice(2, 9);
const blankProp = () => ({ id: "", street1: "", city: "", state: "", zip: "" } as Property);

/** The full-page client form: contact details on the left, property addresses on the right. */
export function ClientEditor({ initial, onCancel, onSaved }: { initial?: Partial<Client>; onCancel: () => void; onSaved: (c: Client, again?: boolean) => void }) {
  const { boot } = useBoot();
  const [c, setC] = useState<Partial<Client>>({});
  const [billSame, setBillSame] = useState(true);
  const [more, setMore] = useState(false);
  const { data: others } = useView<any[]>("clients");
  const [refText, setRefText] = useState("");
  useEffect(() => {
    const x = structuredClone(initial ?? {}) as Partial<Client>;
    if (!x.properties?.length) x.properties = [blankProp()];
    x.tags = x.tags ?? [];
    setC(x);
    setBillSame(!x.billing?.street1);
    setMore(!!(x.paymentTerms || x.askReview || x.phone2 || x.email2 || x.custom));
  }, [initial]);
  if (!boot) return null;
  const s = boot.settings;
  const set = (p: Partial<Client>) => setC((x) => ({ ...x, ...p }));
  const setProp = (i: number, p: Partial<Property>) => set({ properties: (c.properties ?? []).map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const save = async (again: boolean) => {
    if (!c.firstName?.trim() && !c.lastName?.trim() && !c.companyName?.trim()) { await run(async () => { throw new Error("Add a first name, last name or company name."); }); return; }
    const saved = await run(() => saveRec<Client>("clients", { ...c, billing: billSame ? undefined : c.billing }), "Client saved");
    if (saved) onSaved(saved, again);
  };
  return (
    <FormPage kind="client" title={c.id ? `Edit ${[c.firstName, c.lastName].filter(Boolean).join(" ") || c.companyName}` : "New Client"}
      footer={<>
        <Btn onClick={onCancel}>Cancel</Btn>
        {!c.id && <Btn onClick={() => save(true)}>Save and Create Another</Btn>}
        <Btn kind="primary" onClick={() => save(false)}>Save Client</Btn>
      </>}>
      <div className="grid gap-8 lg:grid-cols-2">
        <div>
          <SubHead>Primary contact details</SubHead>
          <div className="grid grid-cols-[110px_1fr_1fr] gap-2">
            <Float label="Title"><select className={inputCls} value={c.title ?? ""} onChange={(e) => set({ title: e.target.value || undefined })}><option value="">No title</option>{["Mr.", "Ms.", "Mrs.", "Miss", "Dr."].map((t) => <option key={t}>{t}</option>)}</select></Float>
            <Float label="First name"><Input value={c.firstName ?? ""} onValue={(v) => set({ firstName: v })} /></Float>
            <Float label="Last name"><Input value={c.lastName ?? ""} onValue={(v) => set({ lastName: v })} /></Float>
          </div>
          <Float label="Company name" className="mt-2"><Input value={c.companyName ?? ""} onValue={(v) => set({ companyName: v })} /></Float>
          {c.companyName && <div className="mt-1.5"><Toggle checked={!!c.useCompany} onChange={(v) => set({ useCompany: v })} label="Use company name as the primary name" /></div>}
          <SubHead>Communication</SubHead>
          <div className="grid gap-2 sm:grid-cols-2">
            <Float label="Phone number"><Input type="tel" value={c.phone ?? ""} onValue={(v) => set({ phone: v })} /></Float>
            <Float label="Email"><Input type="email" value={c.email ?? ""} onValue={(v) => set({ email: v })} /></Float>
          </div>
          <div className="mt-1.5"><Toggle checked={!c.remindersOff} onChange={(v) => set({ remindersOff: !v })} label="Send this client quote follow-ups and invoice reminders" /></div>
          <SubHead>Lead information</SubHead>
          <Float label="Lead source"><select className={inputCls} value={c.source ?? ""} onChange={(e) => set({ source: e.target.value || undefined })}><option value="">Choose</option>{s.leadSources.map((x) => <option key={x}>{x}</option>)}</select></Float>
          <div className="mt-3"><Float label="Referred by"><Input list="crm-ref-clients" value={c.referredBy ? (others ?? []).find((o) => o.id === c.referredBy)?.name ?? "" : refText} onValue={(v) => { setRefText(v); const hit = (others ?? []).find((o) => o.name.toLowerCase() === v.trim().toLowerCase() && o.id !== c.id); set({ referredBy: hit?.id, referredVia: hit ? (c.referredVia === "link" && c.referredBy === hit.id ? "link" : "manual") : undefined, ...(hit && !c.source && s.leadSources.includes("Referral") ? { source: "Referral" } : {}) }); }} placeholder="Type a client's name" /></Float>
            <datalist id="crm-ref-clients">{(others ?? []).filter((o) => o.id !== c.id).slice(0, 2000).map((o) => <option key={o.id} value={o.name} />)}</datalist>
            {c.referredVia === "link" && <div className="mt-1 text-[12px] text-[var(--crm-muted)]">Came in through their referral link.</div>}</div>
          <div className="mt-5"><SubHead>Storage</SubHead><Float label="Bin number"><Input value={c.bin ?? ""} onValue={(v) => set({ bin: v })} placeholder="Where their lights are stored" /></Float></div>
          <SubHead>Tags</SubHead>
          <div className="flex flex-wrap items-center gap-1.5">
            {(c.tags ?? []).map((t) => <span key={t} className="inline-flex items-center gap-1 rounded-full bg-[#E6ECF6] px-2.5 py-1 text-[13px] font-semibold text-[#0B1F3D]">{t}<button type="button" aria-label={`Remove ${t}`} onClick={() => set({ tags: (c.tags ?? []).filter((x) => x !== t) })} className="text-[var(--crm-muted)]">×</button></span>)}
            <input list="crm-tags" placeholder="Add tags +" className="w-40 rounded-full border border-dashed border-[#CFD3DA] px-3 py-1 text-[13px]" onKeyDown={(e) => { const v = (e.target as HTMLInputElement).value.trim(); if ((e.key === "Enter" || e.key === ",") && v) { e.preventDefault(); if (!(c.tags ?? []).includes(v)) set({ tags: [...(c.tags ?? []), v] }); (e.target as HTMLInputElement).value = ""; } }}
              onBlur={(e) => { const v = e.target.value.trim(); if (v && !(c.tags ?? []).includes(v)) set({ tags: [...(c.tags ?? []), v] }); e.target.value = ""; }} />
            <datalist id="crm-tags">{s.clientTags.map((t) => <option key={t} value={t} />)}</datalist>
          </div>

          <button type="button" onClick={() => setMore(!more)} className="crm-link mt-5 block text-[14px]">{more ? "▾" : "▸"} Additional client details</button>
          {more && (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Float label="Payment terms"><select className={inputCls} value={c.paymentTerms ?? ""} onChange={(e) => set({ paymentTerms: e.target.value || undefined })}><option value="">Company default</option>{TERMS.filter((t) => t.id !== "custom").map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></Float>
              <Float label="Second phone"><Input type="tel" value={c.phone2 ?? ""} onValue={(v) => set({ phone2: v })} /></Float>
              <Float label="Second email"><Input type="email" value={c.email2 ?? ""} onValue={(v) => set({ email2: v })} /></Float>
              {liveFields(s.customFields, "client").map((f) => <Float key={f.id} label={f.type === "bool" ? "" : f.label}><CustomFieldInput f={f} value={c.custom?.[f.id]} onChange={(v) => set({ custom: { ...(c.custom ?? {}), [f.id]: v } })} /></Float>)}
              <div className="sm:col-span-2"><Toggle checked={!!c.askReview} onChange={(v) => set({ askReview: v })} label="Ask this client for a review after a job" /></div>
            </div>
          )}

          <SubHead>Additional contacts</SubHead>
          {(c.contacts ?? []).map((x, i) => (
            <div key={x.id || i} className="mb-2 grid grid-cols-2 gap-2 rounded-lg border border-[var(--crm-line)] p-2 sm:grid-cols-[1fr_1fr_1fr_1fr_auto]">
              <Float label="Name"><input className={inputCls} value={x.name} onChange={(e) => set({ contacts: (c.contacts ?? []).map((y, k) => (k === i ? { ...y, name: e.target.value } : y)) })} /></Float>
              <Float label="Role"><input className={inputCls} value={x.role ?? ""} onChange={(e) => set({ contacts: (c.contacts ?? []).map((y, k) => (k === i ? { ...y, role: e.target.value } : y)) })} placeholder="Spouse, manager" /></Float>
              <Float label="Phone"><input className={inputCls} value={x.phone ?? ""} onChange={(e) => set({ contacts: (c.contacts ?? []).map((y, k) => (k === i ? { ...y, phone: e.target.value } : y)) })} /></Float>
              <Float label="Email"><input className={inputCls} value={x.email ?? ""} onChange={(e) => set({ contacts: (c.contacts ?? []).map((y, k) => (k === i ? { ...y, email: e.target.value } : y)) })} /></Float>
              <button type="button" aria-label="Remove contact" className="self-center p-1 text-rose-500" onClick={() => set({ contacts: (c.contacts ?? []).filter((_, k) => k !== i) })}><Trash2 size={16} /></button>
            </div>
          ))}
          <Btn small onClick={() => set({ contacts: [...(c.contacts ?? []), { id: `ct_${uid()}`, name: "" }] })}><Plus size={14} /> Add Contact</Btn>

          <SubHead>Internal notes</SubHead>
          <Textarea rows={3} value={c.notes ?? ""} onValue={(v) => set({ notes: v })} placeholder="Only your team sees these" />
        </div>

        <div>
          {(c.properties ?? []).map((p, i) => (
            <div key={p.id || i} className="mb-4">
              <div className="flex items-center justify-between"><SubHead>{i === 0 ? "Property address" : `Property address ${i + 1}`}</SubHead>{i > 0 && <button type="button" className="text-[13px] font-semibold text-rose-600" onClick={() => set({ properties: (c.properties ?? []).filter((_, k) => k !== i) })}>Remove</button>}</div>
              <div className="grid gap-2">
                <Float label="Street 1"><Input value={p.street1 ?? ""} onValue={(v) => setProp(i, { street1: v })} /></Float>
                <Float label="Street 2"><Input value={p.street2 ?? ""} onValue={(v) => setProp(i, { street2: v })} /></Float>
                <div className="grid grid-cols-2 gap-2">
                  <Float label="City"><Input value={p.city ?? ""} onValue={(v) => setProp(i, { city: v })} /></Float>
                  <Float label="State"><Input value={p.state ?? ""} onValue={(v) => setProp(i, { state: v })} /></Float>
                  <Float label="ZIP code"><Input value={p.zip ?? ""} onValue={(v) => setProp(i, { zip: v })} /></Float>
                  <Float label="Country"><Input value={p.country ?? "United States"} onValue={(v) => setProp(i, { country: v })} /></Float>
                </div>
                <Float label="Property details (gate code, dog, parking)"><Input value={p.notes ?? ""} onValue={(v) => setProp(i, { notes: v })} /></Float>
                {liveFields(s.customFields, "property").map((f) => <Float key={f.id} label={f.type === "bool" ? "" : f.label}><CustomFieldInput f={f} value={p.custom?.[f.id]} onChange={(v) => setProp(i, { custom: { ...(p.custom ?? {}), [f.id]: v } })} /></Float>)}
              </div>
            </div>
          ))}
          <Toggle checked={billSame} onChange={setBillSame} label="Billing address is the same as property address" />
          {!billSame && (
            <div className="mt-3 grid gap-2">
              <SubHead>Billing address</SubHead>
              <Float label="Street 1"><Input value={c.billing?.street1 ?? ""} onValue={(v) => set({ billing: { ...(c.billing ?? {}), street1: v } })} /></Float>
              <div className="grid grid-cols-3 gap-2">
                <Float label="City"><Input value={c.billing?.city ?? ""} onValue={(v) => set({ billing: { ...(c.billing ?? {}), city: v } })} /></Float>
                <Float label="State"><Input value={c.billing?.state ?? ""} onValue={(v) => set({ billing: { ...(c.billing ?? {}), state: v } })} /></Float>
                <Float label="ZIP code"><Input value={c.billing?.zip ?? ""} onValue={(v) => set({ billing: { ...(c.billing ?? {}), zip: v } })} /></Float>
              </div>
            </div>
          )}
          <div className="mt-3"><Btn small onClick={() => set({ properties: [...(c.properties ?? []), blankProp()] })}><Plus size={14} /> Add Another Address</Btn></div>
          {s.taxRates.length > 0 && <p className="mt-4 text-[12px] text-[var(--crm-muted)]">Tax on quotes and invoices uses your default rate ({s.taxRates.find((t) => t.isDefault)?.name ?? "none"}). Change rates in Settings.</p>}
        </div>
      </div>
    </FormPage>
  );
}
