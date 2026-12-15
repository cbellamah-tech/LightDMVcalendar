"use client";

import { ReactNode, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Mail, MessageSquare, Plus, Trash2 } from "lucide-react";
import {
  accountOptions, Avatar, Btn, call, doAct, Field, fmt$, fmtDate, fmtWhen, Input, inputCls, Modal, NumInput, run, saveRec, Select, Textarea, toast, Toggle, useBoot, view,
} from "./ui";
import { totals as calcTotals, lineTotal } from "@/lib/crm/money";
import type { Client, Discount, LineItem, Member, Property, SplitLine } from "@/lib/crm/types";

/* Pickers and editors shared by quotes, jobs, invoices, bills and expenses. */

const uid = () => Math.random().toString(36).slice(2, 10);
const addr = (p?: Partial<Property> | null) => (!p ? "" : [[p.street1, p.street2].filter(Boolean).join(" "), p.city, [p.state, p.zip].filter(Boolean).join(" ")].filter((x) => x && x.trim()).join(", "));

/* ---------- Client ---------- */

export type ClientLite = Client & { name: string; address?: string };

export function ClientPicker({ value, onChange }: { value?: string; onChange: (c: ClientLite | null) => void }) {
  const [all, setAll] = useState<ClientLite[]>([]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  useEffect(() => { view<ClientLite[]>("clients").then(setAll).catch(() => {}); }, []);
  const cur = all.find((c) => c.id === value);
  const hits = useMemo(() => {
    const t = q.toLowerCase();
    return all.filter((c) => !c.archived && (!t || c.name.toLowerCase().includes(t) || (c.email || "").toLowerCase().includes(t) || (c.phone || "").includes(t) || (c.address || "").toLowerCase().includes(t))).slice(0, 30);
  }, [all, q]);
  if (cur && !open) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-300 bg-white px-3 py-2">
        <div className="min-w-0"><div className="truncate text-[14px] font-semibold text-slate-800">{cur.name}</div><div className="truncate text-[12.5px] text-slate-500">{cur.address || cur.email || cur.phone}</div></div>
        <Btn small kind="ghost" onClick={() => setOpen(true)}>Change</Btn>
      </div>
    );
  }
  return (
    <div className="relative">
      <input autoFocus={open} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} placeholder="Search or add a client" className={inputCls} />
      {open && (
        <div className="absolute left-0 right-0 z-40 mt-1 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          <button onClick={() => setAdding(true)} className="crm-accent-text flex w-full items-center gap-2 px-3.5 py-2 text-left text-[14px] font-semibold hover:bg-slate-50"><Plus size={15} /> New client{q ? `: ${q}` : ""}</button>
          {hits.map((c) => (
            <button key={c.id} onClick={() => { onChange(c); setOpen(false); setQ(""); }} className="block w-full px-3.5 py-2 text-left hover:bg-slate-50">
              <div className="text-[14px] font-semibold text-slate-800">{c.name}</div><div className="text-[12px] text-slate-500">{c.address || c.email}</div>
            </button>
          ))}
        </div>
      )}
      <ClientForm open={adding} initial={{ firstName: q.split(" ")[0], lastName: q.split(" ").slice(1).join(" ") }} onClose={() => setAdding(false)}
        onSaved={(c) => { const lite = { ...c, name: [c.firstName, c.lastName].filter(Boolean).join(" ") || c.companyName || "Client", address: addr(c.properties[0]) } as ClientLite; setAll((a) => [lite, ...a]); onChange(lite); setOpen(false); setAdding(false); setQ(""); }} />
    </div>
  );
}

export function PropertyPicker({ client, value, onChange }: { client?: Client | null; value?: string; onChange: (id: string) => void }) {
  if (!client) return null;
  if (!client.properties.length) return <div className="text-[13px] text-slate-500">No address on file for this client.</div>;
  return <Select value={value || client.properties[0]?.id} onValue={onChange} options={client.properties.map((p) => ({ id: p.id, label: addr(p) }))} />;
}

export function ClientForm({ open, initial, onClose, onSaved }: { open: boolean; initial?: Partial<Client>; onClose: () => void; onSaved: (c: Client) => void }) {
  const { boot } = useBoot();
  const [c, setC] = useState<Partial<Client>>({});
  useEffect(() => { if (open) setC({ properties: [{ id: "" } as Property], tags: [], ...structuredClone(initial ?? {}) }); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (patch: Partial<Client>) => setC((x) => ({ ...x, ...patch }));
  const setProp = (i: number, patch: Partial<Property>) => set({ properties: (c.properties ?? []).map((p, k) => (k === i ? { ...p, ...patch } : p)) });
  const s = boot?.settings;
  const save = async () => {
    const saved = await run(() => saveRec<Client>("clients", c), "Client saved");
    if (saved) onSaved(saved);
  };
  return (
    <Modal open={open} onClose={onClose} title={c.id ? "Edit client" : "New client"} wide footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={save}>Save client</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="First name"><Input value={c.firstName ?? ""} onValue={(v) => set({ firstName: v })} /></Field>
        <Field label="Last name"><Input value={c.lastName ?? ""} onValue={(v) => set({ lastName: v })} /></Field>
        <Field label="Company name"><Input value={c.companyName ?? ""} onValue={(v) => set({ companyName: v })} /></Field>
        <div className="flex items-end pb-2"><Toggle checked={!!c.useCompany} onChange={(v) => set({ useCompany: v })} label="Use the company name as the client's name" /></div>
        <Field label="Email"><Input type="email" value={c.email ?? ""} onValue={(v) => set({ email: v })} /></Field>
        <Field label="Phone"><Input type="tel" value={c.phone ?? ""} onValue={(v) => set({ phone: v })} /></Field>
        <Field label="Second email"><Input type="email" value={c.email2 ?? ""} onValue={(v) => set({ email2: v })} /></Field>
        <Field label="Second phone"><Input type="tel" value={c.phone2 ?? ""} onValue={(v) => set({ phone2: v })} /></Field>
      </div>
      <div className="mt-5">
        <div className="mb-2 flex items-center justify-between"><div className="text-[13px] font-bold uppercase tracking-wide text-slate-500">Properties (service addresses)</div>
          <Btn small kind="ghost" onClick={() => set({ properties: [...(c.properties ?? []), { id: "" } as Property] })}><Plus size={14} /> Add property</Btn></div>
        {(c.properties ?? []).map((p, i) => (
          <div key={i} className="mb-3 grid gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-6">
            <Input className="sm:col-span-4" placeholder="Street" value={p.street1 ?? ""} onValue={(v) => setProp(i, { street1: v })} />
            <Input className="sm:col-span-2" placeholder="Unit" value={p.street2 ?? ""} onValue={(v) => setProp(i, { street2: v })} />
            <Input className="sm:col-span-3" placeholder="City" value={p.city ?? ""} onValue={(v) => setProp(i, { city: v })} />
            <Input className="sm:col-span-1" placeholder="State" value={p.state ?? ""} onValue={(v) => setProp(i, { state: v })} />
            <Input className="sm:col-span-2" placeholder="ZIP" value={p.zip ?? ""} onValue={(v) => setProp(i, { zip: v })} />
            <Input className="sm:col-span-5" placeholder="Property notes (gate code, dog, where to park)" value={p.notes ?? ""} onValue={(v) => setProp(i, { notes: v })} />
            <button className="text-[13px] text-rose-600 sm:col-span-1" onClick={() => set({ properties: (c.properties ?? []).filter((_, k) => k !== i) })}>Remove</button>
          </div>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Lead source"><Select value={c.source} onValue={(v) => set({ source: v })} options={(s?.leadSources ?? []).map((x) => ({ id: x, label: x }))} placeholder="Choose" /></Field>
        <Field label="Tags" hint="Separate with commas"><Input value={(c.tags ?? []).join(", ")} onValue={(v) => set({ tags: v.split(",").map((x) => x.trim()).filter(Boolean) })} list="crm-tags" /></Field>
        <datalist id="crm-tags">{(s?.clientTags ?? []).map((t) => <option key={t} value={t} />)}</datalist>
        {(s?.customFields ?? []).filter((f) => f.entity === "client").map((f) => (
          <Field key={f.id} label={f.label}><Input value={c.custom?.[f.id] ?? ""} onValue={(v) => set({ custom: { ...(c.custom ?? {}), [f.id]: v } })} /></Field>
        ))}
        <Field label="Internal notes" className="sm:col-span-2"><Textarea value={c.notes ?? ""} onValue={(v) => set({ notes: v })} /></Field>
        <Toggle checked={!!c.remindersOff} onChange={(v) => set({ remindersOff: v })} label="Don't send this client reminders" />
      </div>
    </Modal>
  );
}

/* ---------- Team ---------- */

export function MembersPicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const { boot } = useBoot();
  const members = (boot?.members ?? []).filter((m) => m.active);
  if (!members.length) return <div className="text-[13px] text-slate-500">Add your team in Settings to assign work.</div>;
  return (
    <div className="flex flex-wrap gap-1.5">
      {members.map((m) => {
        const on = value.includes(m.id);
        return (
          <button key={m.id} type="button" onClick={() => onChange(on ? value.filter((x) => x !== m.id) : [...value, m.id])}
            className={`flex items-center gap-1.5 rounded-full border py-1 pl-1 pr-3 text-[13px] font-semibold ${on ? "crm-accent-border crm-accent-soft text-slate-800" : "border-slate-200 bg-white text-slate-500"}`}>
            <Avatar m={m} size={22} />{m.name}
          </button>
        );
      })}
    </div>
  );
}
export const Assignees = ({ ids, members }: { ids: string[]; members: Member[] }) => (
  <span className="inline-flex -space-x-1.5">{ids.map((id) => <Avatar key={id} m={members.find((m) => m.id === id)} size={22} />)}</span>
);

/* ---------- Line items ---------- */

export function LineItemsEditor({ items, onChange, quote, showCost }: { items: LineItem[]; onChange: (v: LineItem[]) => void; quote?: boolean; showCost?: boolean }) {
  const { boot } = useBoot();
  const catalog = (boot?.items ?? []).filter((i) => i.active);
  const set = (i: number, patch: Partial<LineItem>) => onChange(items.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  const pick = (i: number, name: string) => {
    const it = catalog.find((x) => x.name.toLowerCase() === name.toLowerCase());
    if (it) set(i, { itemId: it.id, name: it.name, description: it.description, unitPrice: it.unitPrice, unitCost: it.unitCost, taxable: it.taxable !== false, imageUrl: it.imageUrl });
    else set(i, { name, itemId: undefined });
  };
  const move = (i: number, d: number) => { const j = i + d; if (j < 0 || j >= items.length) return; const n = [...items]; [n[i], n[j]] = [n[j], n[i]]; onChange(n); };
  return (
    <div>
      <datalist id="crm-catalog">{catalog.map((i) => <option key={i.id} value={i.name}>{fmt$(i.unitPrice)}</option>)}</datalist>
      <div className="space-y-3">
        {items.map((l, i) => (
          <div key={l.id} className={`rounded-xl border p-3 ${l.optional ? "border-dashed border-violet-300 bg-violet-50/30" : "border-slate-200 bg-white"}`}>
            <div className="grid gap-2 sm:grid-cols-12">
              <div className="sm:col-span-6"><Input list="crm-catalog" placeholder="Product or service" value={l.name} onValue={(v) => pick(i, v)} /></div>
              <div className="sm:col-span-2"><NumInput value={l.qty} step="any" onValue={(v) => set(i, { qty: v === "" ? 0 : v })} placeholder="Qty" /></div>
              <div className="sm:col-span-2"><NumInput value={l.unitPrice} onValue={(v) => set(i, { unitPrice: v === "" ? 0 : v })} placeholder="Unit price" /></div>
              <div className="flex items-center justify-end text-[14px] font-bold tabular-nums text-slate-800 sm:col-span-2">{fmt$(lineTotal(l))}</div>
              <div className="sm:col-span-12"><Textarea rows={2} placeholder="Description" value={l.description ?? ""} onValue={(v) => set(i, { description: v })} /></div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13px]">
              {showCost && <label className="flex items-center gap-1.5 text-slate-500">Unit cost <NumInput className="!w-24 !py-1" value={l.unitCost ?? ""} onValue={(v) => set(i, { unitCost: v === "" ? undefined : v })} /></label>}
              <Toggle checked={l.taxable !== false} onChange={(v) => set(i, { taxable: v })} label="Taxable" />
              {quote && <Toggle checked={!!l.optional} onChange={(v) => set(i, { optional: v, selected: v ? false : undefined })} label="Optional (the client picks)" />}
              {quote && l.optional && <Toggle checked={!!l.selected} onChange={(v) => set(i, { selected: v })} label="Selected" />}
              <Input className="!w-56 !py-1" placeholder="Image link (optional)" value={l.imageUrl ?? ""} onValue={(v) => set(i, { imageUrl: v || undefined })} />
              <span className="ml-auto flex items-center gap-1">
                <button type="button" title="Move up" className="rounded p-1 text-slate-400 hover:bg-slate-100" onClick={() => move(i, -1)}><ArrowUp size={15} /></button>
                <button type="button" title="Move down" className="rounded p-1 text-slate-400 hover:bg-slate-100" onClick={() => move(i, 1)}><ArrowDown size={15} /></button>
                <button type="button" title="Remove" className="rounded p-1 text-rose-500 hover:bg-rose-50" onClick={() => onChange(items.filter((_, k) => k !== i))}><Trash2 size={15} /></button>
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="mt-3 flex gap-2">
        <Btn small onClick={() => onChange([...items, { id: `li_${uid()}`, name: "", qty: 1, unitPrice: 0, taxable: true }])}><Plus size={14} /> Add line item</Btn>
        {quote && <Btn small kind="ghost" onClick={() => onChange([...items, { id: `li_${uid()}`, name: "", qty: 1, unitPrice: 0, taxable: true, optional: true, selected: false }])}><Plus size={14} /> Add optional item</Btn>}
      </div>
    </div>
  );
}

export function TotalsEditor({ doc, onChange, deposit, showCost }: { doc: { items: LineItem[]; discount?: Discount; taxRateId?: string | null; deposit?: Discount }; onChange: (patch: any) => void; deposit?: boolean; showCost?: boolean }) {
  const { boot } = useBoot();
  const s = boot!.settings;
  const t = calcTotals(doc as any, s);
  const d = doc.discount ?? null;
  const dep = doc.deposit ?? null;
  return (
    <div className="ml-auto w-full max-w-sm space-y-2 text-[14px]">
      <Row label="Subtotal" value={fmt$(t.subtotal)} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-slate-600">Discount</span>
        <span className="flex items-center gap-1">
          <NumInput className="!w-24 !py-1" value={d?.value ?? ""} onValue={(v) => onChange({ discount: v === "" || !v ? null : { kind: d?.kind ?? "pct", value: v } })} />
          <select className="rounded-lg border border-slate-300 px-1.5 py-1 text-[13px]" value={d?.kind ?? "pct"} onChange={(e) => onChange({ discount: d ? { ...d, kind: e.target.value } : null })}><option value="pct">%</option><option value="amt">$</option></select>
          <span className="w-20 text-right tabular-nums">{t.discount ? `-${fmt$(t.discount)}` : ""}</span>
        </span>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-slate-600">Tax</span>
        <span className="flex items-center gap-1">
          <select className="rounded-lg border border-slate-300 px-2 py-1 text-[13px]" value={doc.taxRateId ?? ""} onChange={(e) => onChange({ taxRateId: e.target.value || null })}>
            <option value="">No tax</option>{s.taxRates.map((r) => <option key={r.id} value={r.id}>{r.name} ({r.rate}%)</option>)}
          </select>
          <span className="w-20 text-right tabular-nums">{fmt$(t.tax)}</span>
        </span>
      </div>
      <div className="flex justify-between border-t border-slate-200 pt-2 text-[16px] font-extrabold"><span>Total</span><span className="tabular-nums">{fmt$(t.total)}</span></div>
      {deposit && (
        <div className="flex items-center justify-between gap-2">
          <span className="text-slate-600">Required deposit</span>
          <span className="flex items-center gap-1">
            <NumInput className="!w-24 !py-1" value={dep?.value ?? ""} onValue={(v) => onChange({ deposit: v === "" || !v ? null : { kind: dep?.kind ?? "pct", value: v } })} />
            <select className="rounded-lg border border-slate-300 px-1.5 py-1 text-[13px]" value={dep?.kind ?? "pct"} onChange={(e) => onChange({ deposit: dep ? { ...dep, kind: e.target.value } : null })}><option value="pct">%</option><option value="amt">$</option></select>
            <span className="w-20 text-right tabular-nums">{t.deposit ? fmt$(t.deposit) : ""}</span>
          </span>
        </div>
      )}
      {showCost && t.cost > 0 && <div className="flex justify-between text-[13px] text-slate-500"><span>Item cost · margin</span><span>{fmt$(t.cost)} · {t.subtotal ? Math.round(((t.subtotal - t.discount - t.cost) / (t.subtotal - t.discount || 1)) * 100) : 0}%</span></div>}
    </div>
  );
}
const Row = ({ label, value }: { label: string; value: ReactNode }) => <div className="flex justify-between"><span className="text-slate-600">{label}</span><span className="tabular-nums">{value}</span></div>;

/* ---------- Send ---------- */

export type Draft = { to?: string; phone?: string; subject: string; body: string; link: string };
export function SendDialog({ draft, onClose, title = "Send to the client" }: { draft: Draft | null; onClose: () => void; title?: string }) {
  const [d, setD] = useState<Draft | null>(draft);
  useEffect(() => setD(draft), [draft]);
  if (!d) return null;
  const copy = async (text: string, what: string) => { await navigator.clipboard.writeText(text).catch(() => {}); toast(`${what} copied`); };
  const mailto = `mailto:${encodeURIComponent(d.to || "")}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`;
  const sms = `sms:${(d.phone || "").replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(`${d.subject}: ${d.link}`)}`;
  return (
    <Modal open onClose={onClose} title={title} wide footer={<Btn kind="primary" onClick={onClose}>Done</Btn>}>
      <div className="space-y-3">
        <Field label="To"><Input value={d.to ?? ""} onValue={(v) => setD({ ...d, to: v })} placeholder="Client email" /></Field>
        <Field label="Subject"><Input value={d.subject} onValue={(v) => setD({ ...d, subject: v })} /></Field>
        <Field label="Message"><Textarea rows={9} value={d.body} onValue={(v) => setD({ ...d, body: v })} /></Field>
        <div className="flex flex-wrap gap-2">
          <a href={mailto} className="crm-accent-bg inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-[14px] font-semibold text-white"><Mail size={15} /> Send by email</a>
          {d.phone && <a href={sms} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-[14px] font-semibold text-slate-700"><MessageSquare size={15} /> Send by text</a>}
          <Btn onClick={() => copy(d.link, "Link")}><Copy size={15} /> Copy link</Btn>
          <Btn onClick={() => copy(`${d.subject}\n\n${d.body}`, "Message")}><Copy size={15} /> Copy message</Btn>
        </div>
        <p className="text-[12.5px] text-slate-500">The client opens the link to see it, approve or pay. It opens in your own email or text app, so it comes from you.</p>
      </div>
    </Modal>
  );
}

/* ---------- Payment ---------- */

export function PaymentDialog({ open, onClose, onSaved, preset }: { open: boolean; onClose: () => void; onSaved?: () => void; preset: { clientId?: string; invoiceId?: string; quoteId?: string; jobId?: string; amount?: number; label?: string } }) {
  const { boot } = useBoot();
  const [p, setP] = useState<any>({});
  useEffect(() => { if (open) setP({ amount: preset.amount ?? "", method: "card", date: boot?.today, depositTo: boot?.settings.depositAccountId || "acc_undeposited" }); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const [client, setClient] = useState<string | undefined>(preset.clientId);
  useEffect(() => setClient(preset.clientId), [preset.clientId]);
  const save = async () => {
    const r = await run(() => doAct("payment.record", { ...preset, clientId: client, ...p }), "Payment recorded");
    if (r) { onSaved?.(); onClose(); }
  };
  const banks = (boot?.accounts ?? []).filter((a) => ["bank", "undeposited"].includes(a.sub));
  return (
    <Modal open={open} onClose={onClose} title={preset.label || "Record a payment"} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={save}>Save payment</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        {!preset.clientId && !preset.invoiceId && <Field label="Client" className="sm:col-span-2"><ClientPicker value={client} onChange={(c) => setClient(c?.id)} /></Field>}
        <Field label="Amount"><NumInput value={p.amount} onValue={(v) => setP({ ...p, amount: v })} /></Field>
        <Field label="Date"><Input type="date" value={p.date ?? ""} onValue={(v) => setP({ ...p, date: v })} /></Field>
        <Field label="Method"><Select value={p.method} onValue={(v) => setP({ ...p, method: v })} options={[["card", "Credit or debit card"], ["cash", "Cash"], ["check", "Check"], ["bank", "Bank transfer / Zelle"], ["ach", "ACH"], ["online", "Online"], ["other", "Other"]].map(([id, label]) => ({ id, label }))} /></Field>
        <Field label="Tip"><NumInput value={p.tip ?? ""} onValue={(v) => setP({ ...p, tip: v })} /></Field>
        <Field label="Reference" hint="Check number, last 4 of the card, confirmation"><Input value={p.reference ?? ""} onValue={(v) => setP({ ...p, reference: v })} /></Field>
        {boot?.me.owner && banks.length > 0 && <Field label="Deposit to"><Select value={p.depositTo} onValue={(v) => setP({ ...p, depositTo: v })} options={banks.map((a) => ({ id: a.id, label: a.name }))} /></Field>}
        <Field label="Note" className="sm:col-span-2"><Input value={p.notes ?? ""} onValue={(v) => setP({ ...p, notes: v })} /></Field>
      </div>
    </Modal>
  );
}

/* ---------- Split lines (bills, expenses, deposits) ---------- */

export function SplitEditor({ lines, onChange, filter, jobs }: { lines: SplitLine[]; onChange: (l: SplitLine[]) => void; filter?: (a: any) => boolean; jobs?: { id: string; label: string }[] }) {
  const { boot } = useBoot();
  const opts = accountOptions(boot?.accounts ?? [], filter);
  const set = (i: number, patch: Partial<SplitLine>) => onChange(lines.map((l, k) => (k === i ? { ...l, ...patch } : l)));
  return (
    <div className="space-y-2">
      {lines.map((l, i) => (
        <div key={l.id} className="grid gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-12">
          <div className="sm:col-span-4"><Select value={l.accountId} onValue={(v) => set(i, { accountId: v })} options={opts} placeholder="Category" /></div>
          <div className="sm:col-span-4"><Input placeholder="Description" value={l.description ?? ""} onValue={(v) => set(i, { description: v })} /></div>
          <div className="sm:col-span-2"><NumInput value={l.amount} onValue={(v) => set(i, { amount: v === "" ? 0 : v })} /></div>
          <div className="flex items-center justify-end sm:col-span-2"><button className="rounded p-1 text-rose-500 hover:bg-rose-50" onClick={() => onChange(lines.filter((_, k) => k !== i))}><Trash2 size={15} /></button></div>
          {jobs && <div className="sm:col-span-12"><Select value={l.jobId} onValue={(v) => set(i, { jobId: v || undefined })} options={jobs} placeholder="Not for a job" /></div>}
        </div>
      ))}
      <Btn small onClick={() => onChange([...lines, { id: `sl_${uid()}`, accountId: "", amount: 0 }])}><Plus size={14} /> Add a line</Btn>
    </div>
  );
}

/* ---------- Activity ---------- */

export function Activity({ items, clientId, refId, refCol, onAdded }: { items: { id: string; at: string; who?: string; text: string; kind: string }[]; clientId?: string; refId?: string; refCol?: string; onAdded?: () => void }) {
  const [note, setNote] = useState("");
  return (
    <div>
      <div className="mb-3 flex gap-2">
        <Input placeholder="Add a note" value={note} onValue={setNote} onKeyDown={async (e) => { if (e.key === "Enter" && note.trim()) { await run(() => doAct("client.note", { text: note, clientId, ref: refId ? { col: refCol, id: refId } : undefined })); setNote(""); onAdded?.(); } }} />
        <Btn onClick={async () => { if (!note.trim()) return; await run(() => doAct("client.note", { text: note, clientId, ref: refId ? { col: refCol, id: refId } : undefined })); setNote(""); onAdded?.(); }}>Add</Btn>
      </div>
      {!items.length ? <div className="text-[13.5px] text-slate-500">Nothing yet.</div> : (
        <ul className="space-y-2.5">
          {items.map((a) => (
            <li key={a.id} className="text-[13.5px]">
              <div className={a.kind === "note" ? "rounded-lg bg-amber-50 px-3 py-2 text-slate-800" : "text-slate-700"}>{a.text}</div>
              <div className="mt-0.5 text-[12px] text-slate-400">{fmtWhen(a.at)}{a.who ? ` · ${a.who}` : ""}</div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* ---------- A quote or invoice as the client sees it (also the printable copy) ---------- */

export function DocPreview({ kind, doc, client, company, totals, taxRates, extra, payments }: {
  kind: "Quote" | "Invoice"; doc: any; client: { name: string; email?: string; phone?: string; address?: string } | null; company: any; totals: any; taxRates: { id: string; name: string; rate: number }[];
  extra?: ReactNode; payments?: { date: string; amount: number; method: string }[];
}) {
  const rate = taxRates.find((r) => r.id === doc.taxRateId);
  return (
    <div className="print-area rounded-xl border border-slate-200 bg-white p-6 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          {company.logoUrl ? <img src={company.logoUrl} alt="" className="mb-2 h-12 object-contain" /> : null}
          <div className="text-[18px] font-extrabold text-slate-900">{company.name}</div>
          <div className="text-[13px] text-slate-500">{[company.phone, company.email, company.website].filter(Boolean).join(" · ")}</div>
        </div>
        <div className="text-right">
          <div className="crm-accent-text text-[22px] font-extrabold" style={{ color: company.color }}>{kind} #{doc.num}</div>
          {kind === "Invoice" ? (<>
            {doc.issueDate && <div className="text-[13px] text-slate-600">Issued {fmtDate(doc.issueDate, true)}</div>}
            {doc.dueDate && <div className="text-[13px] text-slate-600">Due {fmtDate(doc.dueDate, true)}</div>}
          </>) : (<>
            <div className="text-[13px] text-slate-600">{fmtDate((doc.sentAt || doc.createdAt || "").slice(0, 10), true)}</div>
            {doc.expiresAt && <div className="text-[13px] text-slate-600">Good until {fmtDate(doc.expiresAt, true)}</div>}
          </>)}
        </div>
      </div>
      {client && (
        <div className="mt-6 text-[14px]">
          <div className="text-[12px] font-bold uppercase tracking-wide text-slate-400">For</div>
          <div className="font-semibold text-slate-800">{client.name}</div>
          {client.address && <div className="text-slate-600">{client.address}</div>}
          <div className="text-slate-500">{[client.email, client.phone].filter(Boolean).join(" · ")}</div>
        </div>
      )}
      <div className="mt-5 text-[16px] font-bold text-slate-800">{doc.title || doc.subject}</div>
      {doc.message && <p className="mt-2 whitespace-pre-line text-[14px] text-slate-600">{doc.message}</p>}
      <table className="mt-5 w-full text-[14px]">
        <thead><tr className="border-b-2 border-slate-200 text-left text-[12px] uppercase tracking-wide text-slate-500"><th className="py-2">Item</th><th className="py-2 text-right">Qty</th><th className="py-2 text-right">Unit price</th><th className="py-2 text-right">Total</th></tr></thead>
        <tbody>
          {doc.items.map((l: LineItem) => (
            <tr key={l.id} className={`border-b border-slate-100 ${l.optional && !l.selected ? "text-slate-400" : ""}`}>
              <td className="py-2.5 pr-3 align-top">
                <div className="font-semibold">{l.name}{l.optional && <span className="ml-2 rounded bg-violet-100 px-1.5 py-0.5 text-[11px] font-bold text-violet-700">Optional{l.selected ? ", added" : ""}</span>}</div>
                {l.description && <div className="whitespace-pre-line text-[13px] text-slate-500">{l.description}</div>}
                {l.imageUrl && <img src={l.imageUrl} alt="" className="mt-2 max-h-48 rounded-lg border border-slate-200" />}
              </td>
              <td className="py-2.5 text-right align-top tabular-nums">{l.qty}</td>
              <td className="py-2.5 text-right align-top tabular-nums">{fmt$(l.unitPrice)}</td>
              <td className="py-2.5 text-right align-top font-semibold tabular-nums">{fmt$(lineTotal(l))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ml-auto mt-4 max-w-xs space-y-1.5 text-[14px]">
        <Row label="Subtotal" value={fmt$(totals.subtotal)} />
        {totals.discount > 0 && <Row label="Discount" value={`-${fmt$(totals.discount)}`} />}
        {rate && <Row label={rate.name.includes("%") ? rate.name : `${rate.name} (${rate.rate}%)`} value={fmt$(totals.tax)} />}
        <div className="flex justify-between border-t border-slate-200 pt-2 text-[17px] font-extrabold"><span>Total</span><span className="tabular-nums">{fmt$(totals.total)}</span></div>
        {kind === "Quote" && totals.deposit > 0 && <Row label="Deposit to book" value={fmt$(totals.deposit)} />}
        {kind === "Invoice" && totals.paid > 0 && <><Row label="Paid" value={`-${fmt$(totals.paid)}`} /><div className="flex justify-between text-[16px] font-extrabold"><span>Balance due</span><span className="tabular-nums">{fmt$(totals.balance)}</span></div></>}
      </div>
      {payments && payments.length > 0 && (
        <div className="mt-5 text-[13px] text-slate-600">
          <div className="font-bold text-slate-700">Payments</div>
          {payments.map((p, i) => <div key={i}>{fmtDate(p.date, true)} · {fmt$(p.amount)} · {p.method}</div>)}
        </div>
      )}
      {extra}
    </div>
  );
}

export { addr };
