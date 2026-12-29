"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Archive, ArrowRight, ChevronLeft, Pencil, Plus, Trash2, Zap } from "lucide-react";
import { Avatar, Btn, Card, delRec, doAct, Field, fmt$, Input, Modal, NumInput, Pill, run, saveRec, Select, Table, Textarea, toast, Toggle, useBoot, call } from "@/components/crm/ui";
import { Switch } from "@/components/crm/jb";
import { ChecklistsCard, RequestFormsCard } from "@/components/crm/RequestForms";
import { TERMS } from "@/lib/crm/money";
import { MESSAGES, MESSAGE_VARS, messageFor, renderMessage } from "@/lib/crm/messages";
import type { Automation, CustomField, Item, Member, PayRule, Settings } from "@/lib/crm/types";
import { AREAS, LEVELS, permsOf, PRESETS } from "@/lib/crm/perms";

/* Settings, laid out like the field-service apps owners know: a left menu in three groups (business management,
   team organization, client communication) and one page per topic. Every page edits the same settings record
   and saves with one button; team, products and data pages save as they go. */

type SetFn = (p: Partial<Settings>) => void;
type Part = { s: Settings; set: SetFn; SaveBar: () => JSX.Element };

const NAV: { group: string; items: { id: string; label: string; owner?: boolean }[] }[] = [
  { group: "Business management", items: [
    { id: "company", label: "Company Settings" }, { id: "profile", label: "Business Profile" }, { id: "products", label: "Products & Services" }, { id: "fields", label: "Custom Fields" },
    { id: "payments", label: "Payments" }, { id: "books", label: "Bookkeeping", owner: true }, { id: "expenses", label: "Expense Tracking", owner: true }, { id: "automations", label: "Automations" },
  ] },
  { group: "Team organization", items: [
    { id: "team", label: "Manage Team" }, { id: "activity", label: "Account Activity", owner: true }, { id: "work", label: "Work Settings" }, { id: "schedule", label: "Schedule" }, { id: "checklists", label: "Checklists" },
  ] },
  { group: "Client communication", items: [
    { id: "hub", label: "Client Hub" }, { id: "messages", label: "Emails & Text Messages" }, { id: "requests", label: "Requests and Bookings" },
  ] },
  { group: "Data", items: [{ id: "import", label: "Import", owner: true }, { id: "data", label: "Sample data and reset", owner: true }] },
];
const OLD: Record<string, string> = { money: "company", quotes: "work", lists: "fields", items: "products" };

export default function SettingsPage() {
  const { boot, reload } = useBoot();
  const sp = useSearchParams();
  const router = useRouter();
  const owner = boot!.me.owner;
  const first = sp.get("tab");
  const [tab, setTab] = useState(first ? OLD[first] || first : "");
  const [s, setS] = useState<Settings>(boot!.settings);
  const [dirty, setDirty] = useState(false);
  useEffect(() => { setS(boot!.settings); setDirty(false); }, [boot]);
  const set: SetFn = (p) => { setS((x) => ({ ...x, ...p })); setDirty(true); };
  const save = async () => { if (await run(() => doAct("settings.save", { settings: s }), "Settings saved")) { setDirty(false); reload(); } };
  const SaveBar = () => owner ? (
    <div className="sticky bottom-0 z-10 mt-5 flex items-center justify-end gap-3 border-t border-[var(--crm-line)] bg-white px-4 py-3 shadow-[0_-4px_12px_rgba(0,0,0,0.04)]">
      {dirty && <span className="text-[13px] text-[var(--crm-muted)]">Unsaved changes</span>}
      {dirty && <Btn onClick={() => { setS(boot!.settings); setDirty(false); }}>Cancel</Btn>}
      <Btn kind="primary" onClick={save}>Update Settings</Btn>
    </div>
  ) : <div className="mt-4 text-[13px] text-[var(--crm-muted)]">Only an owner can change these.</div>;
  const go = (id: string) => { if (dirty && !confirm("Leave without saving your changes?")) return; setS(boot!.settings); setDirty(false); setTab(id); router.replace(id ? `?tab=${id}` : "?"); window.scrollTo(0, 0); };
  const nav = NAV.map((g) => ({ ...g, items: g.items.filter((i) => owner || !i.owner) })).filter((g) => g.items.length);
  const label = NAV.flatMap((g) => g.items).find((i) => i.id === tab)?.label;
  const P: Part = { s, set, SaveBar };
  const menu = (
    <nav aria-label="Settings">
      {nav.map((g) => (
        <div key={g.group} className="pt-5">
          <h6 className="mb-4 px-4 text-[12px] font-bold uppercase leading-4 text-[var(--crm-ink)]">{g.group}</h6>
          <ul>{g.items.map((i) => (
            <li key={i.id}><button onClick={() => go(i.id)} className={`block w-full px-4 py-1 text-left text-[14px] leading-[16.8px] transition-colors hover:bg-[#EEECE7] ${tab === i.id || (!tab && i.id === "company") ? "font-bold text-[var(--crm-accent)]" : "text-[var(--crm-text)]"}`}>{i.label}</button></li>
          ))}</ul>
        </div>
      ))}
    </nav>
  );
  return (
    <div className="crm-settings lg:-m-6 lg:grid lg:min-h-[calc(100vh-60px)] lg:grid-cols-[180px_minmax(0,1fr)]">
      <aside className={`${tab ? "hidden lg:block" : ""} lg:sticky lg:top-[60px] lg:self-start lg:pb-6 lg:pt-8`}>
        <h3 className="px-4 text-[20px] font-bold leading-6 text-[var(--crm-ink)]">Settings</h3>
        {menu}
      </aside>
      <div className={`${tab ? "" : "hidden lg:block"} mx-auto w-full min-w-0 max-w-[968px] lg:px-8 lg:py-8`}>
        {tab && <button onClick={() => go("")} className="mb-2 inline-flex items-center gap-1 text-[14px] font-semibold text-[#1D4380] lg:hidden"><ChevronLeft size={15} /> Settings</button>}
        <h1 className="crm-h1 mb-6 text-[36px] font-black leading-10 text-[var(--crm-ink)]">{label === "Company Settings" || !label ? "Company settings" : label}</h1>
        {(tab === "company" || !tab) && <CompanySettings {...P} />}
        {tab === "profile" && <ProfileSettings {...P} />}
        {tab === "checklists" && <><p className="mb-4 text-[14px] text-[var(--crm-text)]">Attach custom-built checklists to on-site assessments so that nothing gets missed.</p><ChecklistsCard s={s} set={set} /><SaveBar /></>}
        {tab === "products" && <><p className="mb-3 text-[14px] text-[var(--crm-text)]">Everything you sell, used to fill in quotes, jobs and invoices. The full list with costs and markup is on the <Link className="crm-link" href="/crm/pricebook">Products &amp; Services</Link> page.</p><ItemsSettings /></>}
        {tab === "fields" && <CustomFieldsSettings {...P} />}
        {tab === "payments" && <PaymentsSettings {...P} />}
        {tab === "books" && <BooksSettings {...P} />}
        {tab === "expenses" && <ExpenseSettings />}
        {tab === "automations" && <AutomationSettings {...P} />}
        {tab === "team" && <TeamSettings {...P} />}
        {tab === "activity" && <ActivitySettings />}
        {tab === "work" && <WorkSettings {...P} />}
        {tab === "schedule" && <ScheduleSettings {...P} />}
        {tab === "hub" && <HubSettings {...P} />}
        {tab === "messages" && <MessageSettings {...P} />}
        {tab === "requests" && <RequestSettings {...P} />}
        {tab === "import" && <ImportSettings />}
        {tab === "data" && <DataSettings />}
      </div>
    </div>
  );
}

/* ---------- Company ---------- */

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const ZONES = ["America/New_York", "America/Chicago", "America/Denver", "America/Phoenix", "America/Los_Angeles", "America/Anchorage", "Pacific/Honolulu", "America/Toronto", "America/Vancouver", "Europe/London", "Australia/Sydney"];

function CompanySettings({ s, set, SaveBar }: Part) {
  const c = s.company;
  const setC = (x: Partial<Settings["company"]>) => set({ company: { ...c, ...x } });
  const hours = s.hours ?? {};
  const r = s.regional ?? {};
  return (
    <div className="space-y-5">
      <Card title="Company details">
        <div className="grid gap-3">
          <Field label="Company name"><Input value={c.name} onValue={(v) => setC({ name: v })} /></Field>
          <Field label="Phone number"><Input value={c.phone ?? ""} onValue={(v) => setC({ phone: v })} /></Field>
          <Field label="Website URL"><Input value={c.website ?? ""} onValue={(v) => setC({ website: v })} /></Field>
          <Field label="Email address"><Input value={c.email ?? ""} onValue={(v) => setC({ email: v })} /></Field>
          <Field label="Street 1"><Input value={c.address?.street1 ?? ""} onValue={(v) => setC({ address: { ...c.address, street1: v } })} /></Field>
          <Field label="Street 2"><Input value={c.address?.street2 ?? ""} onValue={(v) => setC({ address: { ...c.address, street2: v } })} /></Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="City"><Input value={c.address?.city ?? ""} onValue={(v) => setC({ address: { ...c.address, city: v } })} /></Field>
            <Field label="State"><Input value={c.address?.state ?? ""} onValue={(v) => setC({ address: { ...c.address, state: v } })} /></Field>
            <Field label="Zip code"><Input value={c.address?.zip ?? ""} onValue={(v) => setC({ address: { ...c.address, zip: v } })} /></Field>
          </div>
        </div>
        <label className="mt-4 flex items-start gap-2 text-[14px]"><input type="checkbox" className="mt-0.5 h-4 w-4 accent-[var(--crm-accent)]" checked={!!s.hideAddress} onChange={(e) => set({ hideAddress: e.target.checked })} /><span><span className="text-[var(--crm-ink)]">Keep address private</span><span className="block text-[12px] text-[var(--crm-muted)]">We won&apos;t show your address to clients in the client hub, email footers or PDFs.</span></span></label>
      </Card>
      <Card title="Business hours">
        <p className="mb-3 text-[14px] text-[var(--crm-text)]">Business hours set your default availability for online booking, team members, and request forms.</p>
        <div className="divide-y divide-slate-100">
          {DAYS.map((d, i) => {
            const h = hours[String(i)];
            return (
              <div key={d} className="flex flex-wrap items-center gap-3 py-2 text-[14px]">
                <label className="flex w-36 items-center gap-2 font-semibold"><input type="checkbox" className="h-4 w-4 accent-[#112E5B]" checked={!!h} onChange={(e) => set({ hours: { ...hours, [String(i)]: e.target.checked ? { open: "09:00", close: "17:00" } : null } })} />{d}</label>
                {h ? <span className="flex items-center gap-2"><input type="time" aria-label={`${d} opens`} className="rounded-lg border border-[#CFD3DA] px-2 py-1.5" value={h.open} onChange={(e) => set({ hours: { ...hours, [String(i)]: { ...h, open: e.target.value } } })} /><span className="text-[var(--crm-muted)]">to</span><input type="time" aria-label={`${d} closes`} className="rounded-lg border border-[#CFD3DA] px-2 py-1.5" value={h.close} onChange={(e) => set({ hours: { ...hours, [String(i)]: { ...h, close: e.target.value } } })} /></span> : <span className="text-[var(--crm-muted)]">Closed</span>}
              </div>
            );
          })}
        </div>
        <div className="mt-3"><Switch label="Show business hours" sub="Display your business hours on the client hub." checked={!!s.showHours} onChange={(v) => set({ showHours: v })} /></div>
      </Card>
      <Card title="Tax settings">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tax ID name" hint="e.g. EIN, GST, VAT"><Input value={s.taxIdName ?? ""} onValue={(v) => set({ taxIdName: v })} placeholder="EIN" /></Field>
          <Field label="Tax ID number"><Input value={c.taxId ?? ""} onValue={(v) => setC({ taxId: v })} /></Field>
        </div>
        <div className="mb-2 mt-5 text-[14px] font-bold">Tax rates</div>
        <div className="space-y-2">
          {s.taxRates.map((t, i) => (
            <div key={t.id || i} className="flex flex-wrap items-center gap-2">
              <Input className="!w-56" value={t.name} onValue={(v) => set({ taxRates: s.taxRates.map((x, k) => (k === i ? { ...x, name: v } : x)) })} placeholder="Name, e.g. Maryland" aria-label="Tax name" />
              <Input className="!w-20" value={t.state ?? ""} onValue={(v) => set({ taxRates: s.taxRates.map((x, k) => (k === i ? { ...x, state: v.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2) || undefined } : x)) })} placeholder="State" aria-label="State it applies to" title="Work at addresses in this state gets this rate automatically" />
              <NumInput className="!w-28" step="0.001" value={t.rate} onValue={(v) => set({ taxRates: s.taxRates.map((x, k) => (k === i ? { ...x, rate: Number(v) || 0 } : x)) })} /><span>%</span>
              <Toggle checked={!!t.isDefault} onChange={(v) => set({ taxRates: s.taxRates.map((x, k) => ({ ...x, isDefault: k === i ? v : v ? false : x.isDefault })) })} label="Default" />
              <button aria-label="Remove tax rate" className="text-rose-500" onClick={() => set({ taxRates: s.taxRates.filter((_, k) => k !== i) })}><Trash2 size={15} /></button>
            </div>
          ))}
          <Btn small onClick={() => set({ taxRates: [...s.taxRates, { id: "", name: "", rate: 0 }] })}><Plus size={14} /> Create Tax Rate</Btn>
        </div>
      </Card>
      <Card title="Regional settings">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Timezone"><Select value={r.timezone || "America/New_York"} onValue={(v) => set({ regional: { ...r, timezone: v } })} options={ZONES.map((z) => ({ id: z, label: z.replace("_", " ") }))} /></Field>
          <Field label="Date format"><Select value={r.dateFormat || "short"} onValue={(v) => set({ regional: { ...r, dateFormat: v as any } })} options={[{ id: "short", label: "Jan 31, 2027" }, { id: "mdy", label: "01/31/2027" }, { id: "dmy", label: "31/01/2027" }, { id: "ymd", label: "2027-01-31" }]} /></Field>
          <Field label="Time format"><Select value={r.timeFormat || "12"} onValue={(v) => set({ regional: { ...r, timeFormat: v as any } })} options={[{ id: "12", label: "12 hour (1:30pm)" }, { id: "24", label: "24 hour (13:30)" }]} /></Field>
          <Field label="First day of the week"><Select value={String(r.weekStart ?? 0)} onValue={(v) => set({ regional: { ...r, weekStart: Number(v) as 0 | 1 } })} options={[{ id: "0", label: "Sunday" }, { id: "1", label: "Monday" }]} /></Field>
        </div>
      </Card>
      <SaveBar />
    </div>
  );
}

/* ---------- Business profile: logo and brand color (Jobber keeps these apart from company details) ---------- */

function ProfileSettings({ s, set, SaveBar }: Part) {
  const c = s.company;
  const setC = (x: Partial<Settings["company"]>) => set({ company: { ...c, ...x } });
  return (
    <div className="space-y-5">
      <Card title="Branding">
        <p className="mb-4 text-[14px] text-[var(--crm-text)]">Your logo and color show on quotes, invoices, emails, the client hub and your request forms.</p>
        <div className="grid gap-3">
          <Field label="Logo link" hint="A link to your logo image (https://...)"><Input value={c.logoUrl ?? ""} onValue={(v) => setC({ logoUrl: v })} /></Field>
          <div className="flex items-center gap-3"><input type="color" aria-label="Brand color" value={c.color} onChange={(e) => setC({ color: e.target.value })} className="h-12 w-14 cursor-pointer rounded-lg border border-[var(--crm-line)]" /><Field label="Brand color" className="flex-1"><Input value={c.color} onValue={(v) => setC({ color: v })} /></Field></div>
        </div>
        <div className="mt-5 flex items-center gap-3 rounded-lg bg-[#F9F8F6] p-4">
          {c.logoUrl ? <img src={c.logoUrl} alt="" className="h-12 w-12 rounded-lg object-contain" /> : <span className="flex h-12 w-12 items-center justify-center rounded-lg text-[20px] font-bold text-white" style={{ background: c.color }}>{(c.name || "?").slice(0, 1)}</span>}
          <div><div className="font-bold text-[var(--crm-ink)]">{c.name}</div><div className="text-[13px] text-[var(--crm-muted)]">How your brand shows to clients</div></div>
          <span className="ml-auto inline-flex h-10 items-center rounded-lg px-4 text-[14px] font-semibold text-white" style={{ background: c.color }}>Approve Quote</span>
        </div>
      </Card>
      <Card title="Reviews">
        <p className="mb-4 text-[14px] text-[var(--crm-text)]">After an invoice is paid in full, a review request shows on the home page ready to text or email (Settings &gt; Automations sets how many days after).</p>
        <Field label="Review link" hint="Your Google review link, or any page where clients leave a review"><Input value={s.reviewUrl ?? ""} onValue={(v) => set({ reviewUrl: v })} /></Field>
      </Card>
      <Card title="Referrals">
        <p className="mb-4 text-[14px] text-[var(--crm-text)]">Each client gets their own referral link in their client hub. Anyone who books through it is tracked as referred by that client, with what they've spent since.</p>
        <div className="grid gap-3">
          <Switch label="Show Refer a Friend in the client hub" checked={s.referral?.on !== false} onChange={(v) => set({ referral: { ...s.referral, on: v } })} />
          <Field label="What the client gets" hint="e.g. $50 off your next install"><Input value={s.referral?.reward ?? ""} onValue={(v) => set({ referral: { ...s.referral, reward: v } })} /></Field>
          <Field label="What their friend gets" hint="e.g. 10% off their first season"><Input value={s.referral?.friendOffer ?? ""} onValue={(v) => set({ referral: { ...s.referral, friendOffer: v } })} /></Field>
        </div>
      </Card>
      <SaveBar />
    </div>
  );
}

/* ---------- Custom fields ---------- */

const ENTITIES: { id: CustomField["entity"]; label: string; text: string }[] = [
  { id: "client", label: "Client", text: "Shown on the client's page and when adding a client" },
  { id: "property", label: "Property", text: "Shown under each property address" },
  { id: "request", label: "Request", text: "Shown on requests" },
  { id: "quote", label: "Quote", text: "Shown on quotes" },
  { id: "job", label: "Job", text: "Shown on jobs" },
  { id: "invoice", label: "Invoice", text: "Shown on invoices" },
];
const TYPES = [{ id: "text", label: "Text" }, { id: "area", label: "Long text" }, { id: "number", label: "Number" }, { id: "bool", label: "True / false" }, { id: "select", label: "Dropdown" }];

function CustomFieldsSettings({ s, set, SaveBar }: Part) {
  const [edit, setEdit] = useState<CustomField | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const put = (f: CustomField) => set({ customFields: s.customFields.some((x) => x.id === f.id) ? s.customFields.map((x) => (x.id === f.id ? f : x)) : [...s.customFields, f] });
  return (
    <div className="space-y-5">
      <p className="text-[14px] text-[var(--crm-text)]">Track extra details on clients, properties and work. Fields marked transferable carry their value to the next step (request to quote, quote to job, job to invoice) when that step has a field with the same name.</p>
      <div className="flex justify-end"><Switch label="Show archived fields" checked={showArchived} onChange={setShowArchived} /></div>
      {ENTITIES.map((e) => {
        const fs = s.customFields.filter((f) => f.entity === e.id && (showArchived || !f.archived));
        return (
          <Card key={e.id} title={`${e.label} custom fields`} actions={<Btn small onClick={() => setEdit({ id: `cf_${Date.now().toString(36)}`, entity: e.id, label: "", type: "text" })}><Plus size={14} /> Add Field</Btn>}>
            <p className="-mt-1 mb-2 text-[13px] text-[var(--crm-muted)]">{e.text}</p>
            {fs.length === 0 ? <div className="py-2 text-[14px] text-[var(--crm-muted)]">No custom fields yet.</div> : (
              <ul className="divide-y divide-slate-100">
                {fs.map((f) => (
                  <li key={f.id} className="flex flex-wrap items-center gap-3 py-2.5 text-[14px]">
                    <span className="font-semibold">{f.label || "Untitled"}</span>
                    <span className="text-[var(--crm-muted)]">{TYPES.find((t) => t.id === (f.type || "text"))?.label}</span>
                    {f.transferable && <Pill tone="blue">Transferable</Pill>}
                    {f.archived && <Pill>Archived</Pill>}
                    <span className="flex-1" />
                    <button className="text-[14px] font-bold text-[#1D4380] hover:underline" onClick={() => setEdit(f)}>Edit</button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        );
      })}
      <Card title="Lead sources and tags">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Lead sources" hint="One per line"><Textarea rows={8} value={s.leadSources.join("\n")} onValue={(v) => set({ leadSources: v.split("\n").map((x) => x.trim()).filter(Boolean) })} /></Field>
          <Field label="Client tags" hint="One per line"><Textarea rows={8} value={s.clientTags.join("\n")} onValue={(v) => set({ clientTags: v.split("\n").map((x) => x.trim()).filter(Boolean) })} /></Field>
        </div>
      </Card>
      <SaveBar />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={s.customFields.some((x) => x.id === edit?.id) ? "Edit custom field" : "New custom field"} footer={<>
        {edit && s.customFields.some((x) => x.id === edit.id) && <Btn onClick={() => { put({ ...edit, archived: !edit.archived }); setEdit(null); }}><Archive size={14} /> {edit.archived ? "Unarchive" : "Archive"}</Btn>}
        <span className="flex-1" />
        <Btn onClick={() => setEdit(null)}>Cancel</Btn>
        <Btn kind="primary" disabled={!edit?.label.trim()} onClick={() => { put({ ...edit!, label: edit!.label.trim(), options: edit!.type === "select" ? (edit!.options ?? []).map((o) => o.trim()).filter(Boolean) : undefined }); setEdit(null); }}>Save Field</Btn>
      </>}>
        {edit && (
          <div className="space-y-3">
            <Field label="Applies to"><Select value={edit.entity} onValue={(v) => setEdit({ ...edit, entity: v as any })} options={ENTITIES.map((e) => ({ id: e.id, label: e.label }))} /></Field>
            <Field label="Custom field name"><Input value={edit.label} onValue={(v) => setEdit({ ...edit, label: v })} aria-label="Custom field name" /></Field>
            <Field label="Value type"><Select value={edit.type || "text"} onValue={(v) => setEdit({ ...edit, type: v as any })} options={TYPES} /></Field>
            {edit.type === "select" && <Field label="Options" hint="One per line"><Textarea rows={4} value={(edit.options ?? []).join("\n")} onValue={(v) => setEdit({ ...edit, options: v.split("\n") })} /></Field>}
            {edit.entity !== "client" && edit.entity !== "property" && edit.entity !== "invoice" && <Switch label="Transferable" sub="Copy this value to the next step's field with the same name" checked={!!edit.transferable} onChange={(v) => setEdit({ ...edit, transferable: v })} />}
            <p className="text-[12px] text-[var(--crm-muted)]">Save the field here, then press Update Settings.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ---------- Bookkeeping and expenses ---------- */

function BooksSettings({ s, set, SaveBar }: Part) {
  const { boot } = useBoot();
  return (
    <div className="space-y-5">
      <Card title="Books">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Fiscal year starts"><Select value={String(s.fiscalYearStart)} onValue={(v) => set({ fiscalYearStart: Number(v) })} options={["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].map((m, i) => ({ id: String(i + 1), label: m }))} /></Field>
          <Field label="Profit and loss basis" hint="Cash counts income when paid; accrual when invoiced."><Select value={s.basis} onValue={(v) => set({ basis: v as any })} options={[{ id: "accrual", label: "Accrual" }, { id: "cash", label: "Cash" }]} /></Field>
          <Field label="Payments you record go to"><Select value={s.depositAccountId} onValue={(v) => set({ depositAccountId: v })} options={boot!.accounts.filter((a) => a.sub === "bank" || a.sub === "undeposited").map((a) => ({ id: a.id, label: a.name }))} /></Field>
          <Field label="Books start date" hint="Opening balances are dated this day"><Input type="date" value={s.booksStarted ?? ""} onValue={(v) => set({ booksStarted: v })} /></Field>
        </div>
        <p className="mt-4 text-[13px] text-[var(--crm-muted)]">Every invoice, payment, payout, bill and expense posts to the books on its own. Accounts, banking, reconciling and the financial reports are under <Link className="crm-link" href="/crm/books">Books</Link>.</p>
      </Card>
      <SaveBar />
    </div>
  );
}

function ExpenseSettings() {
  const { boot } = useBoot();
  const cats = boot!.accounts.filter((a) => a.type === "expense" && a.active !== false);
  return (
    <Card title="Expense categories">
      <p className="mb-3 text-[14px] text-[var(--crm-text)]">Expenses can be tied to a job to see its real profit, and to a team member when they paid out of pocket. These are your expense categories (from the chart of accounts).</p>
      <ul className="grid gap-x-6 sm:grid-cols-2">{cats.map((a) => <li key={a.id} className="border-b border-slate-100 py-2 text-[14px]"><span className="mr-2 text-[var(--crm-muted)]">{a.code}</span>{a.name}</li>)}</ul>
      <div className="mt-4 flex flex-wrap gap-2"><Btn href="/crm/books/accounts">Edit categories</Btn><Btn href="/crm/books/expenses">Go to expenses</Btn></div>
    </Card>
  );
}

/* ---------- Automations ---------- */

const AUTO: Record<Automation["kind"], { trigger: (d: number) => string; action: string; text: string }> = {
  quote_followup: { trigger: (d) => `${d} day${d === 1 ? "" : "s"} after a quote is sent and not yet approved`, action: "Remind you to send a quote follow-up", text: "Quote follow-up" },
  invoice_followup: { trigger: (d) => `${d} day${d === 1 ? "" : "s"} after an invoice is past due`, action: "Remind you to send an invoice follow-up", text: "Invoice follow-up" },
  archive_quotes: { trigger: (d) => `${d} days after a quote is sent and not approved`, action: "Archive the quote", text: "Auto-archive quotes" },
  archive_requests: { trigger: (d) => `${d} days after a request comes in with nothing done`, action: "Archive the request", text: "Auto-archive requests" },
  review_request: { trigger: (d) => `${d} day${d === 1 ? "" : "s"} after an invoice is paid in full`, action: "Remind you to send a review request", text: "Review request" },
};

function AutomationSettings({ s, set, SaveBar }: Part) {
  const list = s.automations ?? [];
  const [edit, setEdit] = useState<Automation | null>(null);
  const put = (a: Automation) => set({ automations: list.some((x) => x.id === a.id) ? list.map((x) => (x.id === a.id ? a : x)) : [...list, a] });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[14px] text-[var(--crm-text)]">Rules that run on their own. Follow-ups show on the home page and on the record, ready to send in one tap.</p>
        <Btn kind="primary" onClick={() => setEdit({ id: `au_${Date.now().toString(36)}`, kind: "quote_followup", days: 3, active: true })}><Plus size={14} /> New Automation</Btn>
      </div>
      {list.map((a) => (
        <div key={a.id} className="flex flex-wrap items-center gap-4 rounded-lg border border-[var(--crm-line)] bg-white p-4">
          <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[#E6ECF6] text-[#1D4380]"><Zap size={18} /></span>
          <div className="min-w-0 flex-1">
            <div className="text-[15px] font-extrabold">{AUTO[a.kind].text}</div>
            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[14px] text-[var(--crm-text)]"><span><b>When</b> {AUTO[a.kind].trigger(a.days)}</span><ArrowRight size={14} className="text-[var(--crm-muted)]" /><span><b>Then</b> {AUTO[a.kind].action.toLowerCase()}</span></div>
          </div>
          <Pill tone={a.active ? "green" : "gray"}>{a.active ? "Active" : "Inactive"}</Pill>
          <button aria-label="Edit automation" className="text-[var(--crm-muted)] hover:text-[var(--crm-ink)]" onClick={() => setEdit(a)}><Pencil size={16} /></button>
        </div>
      ))}
      <SaveBar />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={list.some((x) => x.id === edit?.id) ? "Edit automation" : "New automation"} footer={<>
        {edit && list.some((x) => x.id === edit.id) && <Btn kind="danger" onClick={() => { set({ automations: list.filter((x) => x.id !== edit.id) }); setEdit(null); }}>Delete</Btn>}
        <span className="flex-1" /><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn kind="primary" onClick={() => { put({ ...edit!, days: Math.max(1, Math.round(edit!.days || 1)) }); setEdit(null); }}>Save Automation</Btn>
      </>}>
        {edit && (
          <div className="space-y-3">
            <Field label="Automation"><Select value={edit.kind} onValue={(v) => setEdit({ ...edit, kind: v as any })} options={Object.entries(AUTO).map(([id, a]) => ({ id, label: a.text }))} /></Field>
            <Field label="Days"><NumInput step="1" value={edit.days} onValue={(v) => setEdit({ ...edit, days: Number(v) || 1 })} /></Field>
            <div className="rounded-lg bg-slate-50 p-3 text-[14px]"><b>When</b> {AUTO[edit.kind].trigger(edit.days || 1)}<br /><b>Then</b> {AUTO[edit.kind].action.toLowerCase()}</div>
            <Switch label="Active" checked={edit.active} onChange={(v) => setEdit({ ...edit, active: v })} />
          </div>
        )}
      </Modal>
    </div>
  );
}

/* ---------- Team ---------- */

function ActivitySettings() {
  const [rows, setRows] = useState<any[] | null>(null);
  useEffect(() => { doAct("settings.activity").then(setRows).catch(() => setRows([])); }, []);
  if (!rows) return <div className="text-[var(--crm-muted)]">Loading…</div>;
  return (
    <Card title="Account activity" pad={false}>
      <p className="px-4 pb-2 text-[14px] text-[var(--crm-muted)]">Changes to your team, their access and your settings. Deleted records are in the Delete log report.</p>
      {rows.length === 0 ? <div className="px-4 py-8 text-center text-[var(--crm-muted)]">Nothing yet.</div> : (
        <ul className="divide-y divide-slate-100">
          {rows.map((r, i) => (
            <li key={i} className="px-4 py-3 text-[14px]">
              <div className="flex flex-wrap items-baseline justify-between gap-2"><span><b>{r.who}</b> {r.text.charAt(0).toLowerCase() + r.text.slice(1)}</span><span className="text-[12px] text-[var(--crm-muted)]">{new Date(r.at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}</span></div>
              {r.lines?.length > 0 && <ul className="mt-1 space-y-0.5 text-[13px] text-[var(--crm-text)]">{r.lines.map((l: string[], k: number) => <li key={k}>{l[0]}: <span className="text-[var(--crm-muted)] line-through">{l[1] || "none"}</span> <ArrowRight size={12} className="inline" /> <b>{l[2] || "none"}</b></li>)}</ul>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function WorkSettings({ s, set, SaveBar }: Part) {
  const w = s.work ?? {};
  const setW = (x: Partial<NonNullable<Settings["work"]>>) => set({ work: { ...w, ...x } });
  return (
    <div className="space-y-5">
      <Card title="Quotes">
        <Switch label="Quote reminders" sub="Show a follow-up on quotes that haven't been answered (days are set in Automations)" checked={w.quoteReminder !== false} onChange={(v) => setW({ quoteReminder: v })} />
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Quotes are good for (days)"><NumInput step="1" value={s.quoteExpiryDays} onValue={(v) => set({ quoteExpiryDays: Number(v) || 0 })} /></Field>
          <Field label="Required deposit on new quotes (%)" hint="Leave empty for no deposit"><NumInput value={s.defaultDepositPct ?? ""} onValue={(v) => set({ defaultDepositPct: v === "" ? undefined : Number(v) })} /></Field>
        </div>
        <Field label="Contract / disclaimer on every new quote" className="mt-4"><Textarea rows={5} value={s.defaultContract ?? ""} onValue={(v) => set({ defaultContract: v })} /></Field>
        <p className="mt-2 text-[13px] text-[var(--crm-muted)]">Quote templates are under Quotes &gt; More Actions &gt; Templates.</p>
      </Card>
      <Card title="Jobs and visits">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Arrival window" hint="What clients see instead of an exact time"><Select value={String(w.arrivalWindow ?? 0)} onValue={(v) => setW({ arrivalWindow: Number(v) })} options={[["0", "None"], ["15", "15 minutes"], ["30", "30 minutes"], ["60", "1 hour"], ["120", "2 hours"], ["180", "3 hours"], ["240", "4 hours"]].map(([id, label]) => ({ id, label }))} /></Field>
          {(w.arrivalWindow ?? 0) > 0 && <Field label="Window style"><Select value={w.arrivalStyle || "after"} onValue={(v) => setW({ arrivalStyle: v as any })} options={[{ id: "after", label: "Starts at the visit's start time" }, { id: "center", label: "Centered on the visit's start time" }]} /></Field>}
          <Field label="Visit title" hint="Leave empty to use the job title. You can use {client_name}, {job_title}, {job_number}" className="sm:col-span-2"><Input value={w.visitTitle ?? ""} onValue={(v) => setW({ visitTitle: v })} placeholder="{client_name} - {job_title}" /></Field>
        </div>
      </Card>
      <Card title="Invoices">
        <Switch label="Use the quote or job title as the invoice subject" checked={w.invoiceSubjectFromTitle !== false} onChange={(v) => setW({ invoiceSubjectFromTitle: v })} />
        {w.invoiceSubjectFromTitle === false && <Field label="Default invoice subject" className="mt-3"><Input value={w.invoiceSubject ?? ""} onValue={(v) => setW({ invoiceSubject: v })} /></Field>}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Default payment terms"><Select value={s.defaultTerms} onValue={(v) => set({ defaultTerms: v })} options={TERMS.filter((t) => t.id !== "custom").map((t) => ({ id: t.id, label: t.label }))} /></Field>
        </div>
        <Field label="How clients can pay you" hint="Shown on every invoice and in the client hub (checks payable to, Zelle, etc.)" className="mt-4"><Textarea value={s.paymentInstructions ?? ""} onValue={(v) => set({ paymentInstructions: v })} /></Field>
      </Card>
      <Card title="Client statements">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Sort items"><Select value={w.statementSort || "new"} onValue={(v) => setW({ statementSort: v as any })} options={[{ id: "new", label: "Newest first" }, { id: "old", label: "Oldest first" }]} /></Field>
        </div>
        <Field label="Statement disclaimer" className="mt-4"><Textarea value={w.statementNote ?? ""} onValue={(v) => setW({ statementNote: v })} /></Field>
        <p className="mt-2 text-[13px] text-[var(--crm-muted)]">Print a statement from a client&apos;s page: More Actions &gt; Client statement.</p>
      </Card>
      <SaveBar />
    </div>
  );
}

function ScheduleSettings({ s, set, SaveBar }: Part) {
  const { boot } = useBoot();
  const d = s.daySheet ?? {};
  const setD = (x: Partial<NonNullable<Settings["daySheet"]>>) => set({ daySheet: { ...d, ...x } });
  return (
    <div className="space-y-5">
      <Card title="Calendar colors">
        <p className="mb-3 text-[14px] text-[var(--crm-muted)]">Each person&apos;s visits show in their color on the schedule. Change a color under Manage Team.</p>
        <div className="flex flex-wrap gap-3">{boot!.members.filter((m) => m.active).map((m) => <span key={m.id} className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1 text-[14px]"><span className="h-3 w-3 rounded-full" style={{ background: m.color }} />{m.name}</span>)}</div>
      </Card>
      <Card title="Day sheet">
        <p className="mb-3 text-[14px] text-[var(--crm-muted)]">The printable list of a day&apos;s visits (Schedule &gt; Day Sheet).</p>
        <div className="space-y-3">
          <Switch label="Property map" sub="Show a map link for each visit" checked={d.map !== false} onChange={(v) => setD({ map: v })} />
          <Switch label="Notes area" sub="Lines for writing notes by hand" checked={d.notes !== false} onChange={(v) => setD({ notes: v })} />
        </div>
        <Field label="Custom information" hint="Printed at the bottom of every day sheet" className="mt-4"><Textarea value={d.custom ?? ""} onValue={(v) => setD({ custom: v })} /></Field>
      </Card>
      <Card title="Calendar sync">
        <p className="mb-3 text-[14px] text-[var(--crm-text)]">Give each person a private link to see their visits in Google, Apple or Outlook calendar (Add calendar &gt; From URL). Their calendar refreshes on its own every few hours.</p>
        <CalLinks />
      </Card>
      <SaveBar />
    </div>
  );
}

function CalLinks() {
  const { boot } = useBoot();
  const [links, setLinks] = useState<Record<string, string>>({});
  const get = async (id: string, renew = false) => { const r = await run(() => doAct("settings.calLink", { memberId: id, renew })); if (r) { setLinks((l) => ({ ...l, [id]: r.url })); await navigator.clipboard.writeText(r.url).catch(() => {}); toast(renew ? "New link made and copied. The old one stopped working." : "Link copied"); } };
  if (!boot!.me.owner) return <p className="text-[13px] text-[var(--crm-muted)]">Ask an owner for your calendar link.</p>;
  return (
    <ul className="divide-y divide-slate-100">
      {boot!.members.filter((m) => m.active).map((m) => (
        <li key={m.id} className="flex flex-wrap items-center gap-2 py-2 text-[14px]">
          <span className="flex w-44 items-center gap-2 font-semibold"><Avatar m={m} size={20} />{m.name}</span>
          {links[m.id] && <code className="max-w-full truncate rounded bg-slate-50 px-2 py-0.5 text-[12px] sm:max-w-xs">{links[m.id]}</code>}
          <span className="flex-1" />
          <Btn small onClick={() => get(m.id)}>Copy link</Btn>
          {links[m.id] && <Btn small onClick={() => get(m.id, true)}>New link</Btn>}
        </li>
      ))}
    </ul>
  );
}

/* ---------- Client communication ---------- */

function MessageSettings({ s, set, SaveBar }: Part) {
  const [edit, setEdit] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ subject: string; body: string; sms: string; on: boolean; when: string; channel: string }>({ subject: "", body: "", sms: "", on: true, when: "", channel: "email" });
  const open = (key: string) => { const m = messageFor(s, key); setDraft({ subject: m.subject, body: m.body, sms: m.sms ?? "", on: m.on !== false, when: m.when ?? "", channel: m.channel ?? "email" }); setEdit(key); };
  const def = MESSAGES.find((m) => m.key === edit);
  const sample = useMemo(() => ({ client_first_name: "Sam", client_name: "Sam Rivera", link: "https://example.com/hub/…", property_address: "12 Elm St", visit_date: "Fri, Dec 18", visit_time: "arriving at 9am", quote_number: "104", quote_total: "$1,250.00", invoice_number: "88", invoice_total: "$1,250.00", invoice_balance: "$625.00", due_date: "Jan 15", request_title: "Holiday lighting", amount: "$625.00", balance: "$625.00", message: s.quoteMessage }), [s.quoteMessage]);
  const preview = edit ? renderMessage({ ...s, messages: { ...(s.messages ?? {}), [edit]: draft as any } }, edit, sample) : null;
  const groups = ["Requests", "Quotes", "Jobs", "Invoices", "General"] as const;
  return (
    <div className="space-y-5">
      <Card title="Message defaults">
        <div className="grid gap-4">
          <Field label="Message on new quotes" hint="Fills {message} in the New quote email"><Textarea value={s.quoteMessage} onValue={(v) => set({ quoteMessage: v })} /></Field>
          <Field label="Message on new invoices" hint="Fills {message} in the New invoice email"><Textarea value={s.invoiceMessage} onValue={(v) => set({ invoiceMessage: v })} /></Field>
        </div>
      </Card>
      {groups.map((g) => (
        <Card key={g} title={g} pad={false}>
          <ul className="divide-y divide-slate-100">
            {MESSAGES.filter((m) => m.group === g).map((m) => {
              const cur = messageFor(s, m.key);
              const custom = !!s.messages?.[m.key] && Object.keys(s.messages[m.key]).length > 0;
              return (
                <li key={m.key} className="flex flex-wrap items-center gap-3 px-4 py-3 text-[14px]">
                  <div className="min-w-0 flex-1"><div className="font-bold">{m.title}{custom && <span className="ml-2 text-[12px] font-semibold text-[var(--crm-muted)]">Edited</span>}</div><div className="text-[13px] text-[var(--crm-muted)]">{m.desc}{m.reminder && ` · ${cur.when || "1 day before"} by ${cur.channel === "both" ? "email and text" : cur.channel === "text" ? "text" : "email"}`}</div></div>
                  {m.reminder && <Pill tone={cur.on !== false ? "green" : "gray"}>{cur.on !== false ? "On" : "Off"}</Pill>}
                  <button className="text-[14px] font-bold text-[#1D4380] hover:underline" onClick={() => open(m.key)}>Edit</button>
                </li>
              );
            })}
          </ul>
        </Card>
      ))}
      <SaveBar />
      <Modal wide open={!!edit} onClose={() => setEdit(null)} title={def?.title ?? ""} footer={<>
        <Btn onClick={() => { const m = { ...(s.messages ?? {}) }; delete m[edit!]; set({ messages: m }); setEdit(null); }}>Reset to default</Btn>
        <span className="flex-1" /><Btn onClick={() => setEdit(null)}>Cancel</Btn>
        <Btn kind="primary" onClick={() => { set({ messages: { ...(s.messages ?? {}), [edit!]: { subject: draft.subject, body: draft.body, sms: draft.sms || undefined, ...(def?.reminder ? { on: draft.on, when: draft.when, channel: draft.channel as any } : {}) } } }); setEdit(null); }}>Save Template</Btn>
      </>}>
        {def && preview && (
          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-3">
              {def.reminder && <div className="space-y-2 rounded-lg bg-slate-50 p-3">
                <Switch label="Send this reminder" checked={draft.on} onChange={(v) => setDraft({ ...draft, on: v })} />
                <div className="grid grid-cols-2 gap-2"><Field label="When"><Select value={draft.when || "1 day before"} onValue={(v) => setDraft({ ...draft, when: v })} options={["2 hours before", "1 day before", "2 days before", "1 week before"].map((x) => ({ id: x, label: x }))} /></Field>
                <Field label="Send by"><Select value={draft.channel} onValue={(v) => setDraft({ ...draft, channel: v })} options={[{ id: "email", label: "Email" }, { id: "text", label: "Text message" }, { id: "both", label: "Email and text" }]} /></Field></div>
              </div>}
              <Field label="Email subject"><Input value={draft.subject} onValue={(v) => setDraft({ ...draft, subject: v })} aria-label="Email subject" /></Field>
              <Field label="Email message"><Textarea rows={9} value={draft.body} onValue={(v) => setDraft({ ...draft, body: v })} aria-label="Email message" /></Field>
              {(def.sms !== undefined || draft.sms) && <Field label="Text message"><Textarea rows={3} value={draft.sms} onValue={(v) => setDraft({ ...draft, sms: v })} /></Field>}
              <div className="text-[12px] text-[var(--crm-muted)]">Variables: {MESSAGE_VARS.map((v) => <button key={v} type="button" className="mr-1 mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11.5px] text-[var(--crm-text)] hover:bg-[#DCDAD5]" onClick={() => setDraft({ ...draft, body: `${draft.body}{${v}}` })}>{`{${v}}`}</button>)}</div>
            </div>
            <div>
              <div className="mb-1.5 text-[13px] font-bold text-[var(--crm-text)]">Preview</div>
              <div className="rounded-lg border border-slate-200 bg-white p-4 text-[14px]">
                <div className="mb-2 border-b border-slate-100 pb-2 font-bold">{preview.subject}</div>
                <div className="whitespace-pre-wrap text-[var(--crm-text)]">{preview.body}</div>
              </div>
              {preview.sms && <><div className="mb-1.5 mt-4 text-[13px] font-bold text-[var(--crm-text)]">Text preview</div><div className="max-w-xs rounded-2xl bg-[#E6ECF6] px-3 py-2 text-[14px]">{preview.sms}</div></>}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

function RequestSettings({ s, set, SaveBar }: Part) {
  const h = s.hub;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <div className="space-y-5">
      <RequestFormsCard s={s} set={set} />
      <ChecklistsCard s={s} set={set} />
      <Card title="Share or embed your request form">
        <Switch label="Accept requests online" sub="Turns on the public form and the Request button in the client hub" checked={h.requestWork} onChange={(v) => set({ hub: { ...h, requestWork: v } })} />
        <div className="mt-4 rounded-xl bg-slate-50 p-4 text-[14px]">
          <div className="font-bold">Share your request form</div>
          <div className="mt-1 text-[var(--crm-text)]">Put this link on your website, Google profile and social pages. New requests show up under Requests with the lead source the client picks.</div>
          <div className="mt-2 flex flex-wrap items-center gap-2"><code className="rounded bg-white px-2 py-1 text-[13px]">{origin}/book</code><Btn small onClick={async () => { await navigator.clipboard.writeText(`${origin}/book`).catch(() => {}); toast("Link copied"); }}>Copy</Btn><Btn small href="/book">Preview</Btn></div>
          <div className="mt-3 text-[var(--crm-text)]">Embed it on a website page:</div>
          <code className="mt-1 block break-all rounded bg-white px-2 py-1 text-[12px]">{`<iframe src="${origin}/book?embed=1" style="width:100%;height:900px;border:0"></iframe>`}</code>
        </div>
      </Card>
      <Card title="Availability">
        <p className="text-[14px] text-[var(--crm-text)]">Clients can ask for a day and time. Your business hours (Company Settings) set which times the form offers.</p>
      </Card>
      <SaveBar />
    </div>
  );
}

function PaymentsSettings({ s, set, SaveBar }: { s: Settings; set: (p: Partial<Settings>) => void; SaveBar: () => JSX.Element }) {
  const { boot } = useBoot();
  const owner = boot!.me.owner;
  const [st, setSt] = useState<any>(null);
  const [key, setKey] = useState("");
  const load = () => doAct("stripe.status", {}).then(setSt).catch(() => setSt({ connected: false }));
  useEffect(() => { load(); }, []);
  const p = s.payments;
  const setP = (x: Partial<Settings["payments"]>) => set({ payments: { ...p, ...x } });
  const connect = async () => { if (await run(() => doAct("stripe.connect", { key }), "Stripe connected")) { setKey(""); load(); } };
  return (
    <div className="space-y-5">
      <Card title="Online payments (Stripe)">
        {!st ? <div className="text-[14px] text-[var(--crm-muted)]">Checking...</div> : st.connected ? (
          <div className="space-y-3 text-[14px]">
            <div className="flex flex-wrap items-center gap-2"><Pill tone="green">Connected</Pill>{st.mode === "test" && <Pill tone="amber">Test mode</Pill>}{st.name && <span className="font-semibold">{st.name}</span>}</div>
            <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {st.bank && <div><dt className="inline text-[var(--crm-muted)]">Payouts to: </dt><dd className="inline font-semibold">{st.bank}</dd></div>}
              {st.payoutSchedule && <div><dt className="inline text-[var(--crm-muted)]">Payout schedule: </dt><dd className="inline font-semibold">{st.payoutSchedule}{st.payoutDelay ? `, ${st.payoutDelay} day delay` : ""}</dd></div>}
              {st.lastSync?.at && <div><dt className="inline text-[var(--crm-muted)]">Last sync: </dt><dd className="inline">{new Date(st.lastSync.at).toLocaleString()}</dd></div>}
            </dl>
            {owner && !st.fromEnv && <Btn small kind="danger" onClick={async () => { if (confirm("Disconnect Stripe? Clients won't be able to pay online until you connect again.")) { await run(() => doAct("stripe.disconnect", {}), "Disconnected"); load(); } }}>Disconnect</Btn>}
          </div>
        ) : owner ? (
          <div className="space-y-3 text-[14px]">
            <p className="text-[var(--crm-text)]">Paste your Stripe secret key to take card and bank (ACH) payments on quotes and invoices. Money lands in your Stripe balance and pays out to your bank on Stripe&apos;s schedule. Find the key in Stripe under Developers &gt; API keys (it starts with sk_live_). It is stored in your database and never shown again.</p>
            <div className="flex flex-wrap gap-2"><Input type="password" autoComplete="off" value={key} onValue={setKey} placeholder="sk_live_..." className="max-w-md" /><Btn kind="primary" onClick={connect} disabled={!key.trim()}>Connect Stripe</Btn></div>
          </div>
        ) : <p className="text-[14px] text-[var(--crm-text)]">Not connected. Ask an owner to connect Stripe.</p>}
      </Card>
      <Card title="What clients can pay with">
        <div className="grid gap-5 sm:grid-cols-2">
          <div><div className="mb-2 font-bold text-[14px]">Quote deposits</div>
            <div className="space-y-2"><Toggle checked={p.quoteCard} onChange={(v) => setP({ quoteCard: v })} label="Credit and debit card" />
            <Toggle checked={p.quoteAch} onChange={(v) => setP({ quoteAch: v })} label="Bank payment (ACH)" /></div></div>
          <div><div className="mb-2 font-bold text-[14px]">Invoices</div>
            <div className="space-y-2"><Toggle checked={p.invoiceCard} onChange={(v) => setP({ invoiceCard: v })} label="Credit and debit card" />
            <Toggle checked={p.invoiceAch} onChange={(v) => setP({ invoiceAch: v })} label="Bank payment (ACH)" /></div></div>
        </div>
        <div className="mt-4 space-y-2"><div><Toggle checked={p.tips} onChange={(v) => setP({ tips: v })} label="Let clients add a tip when they pay an invoice" /></div>
        <div><Toggle checked={s.hub.payOnline} onChange={(v) => set({ hub: { ...s.hub, payOnline: v } })} label="Show the Pay button in the client hub" /></div></div>
        <p className="mt-3 text-[13px] text-[var(--crm-muted)]">Each quote and invoice can turn card or bank payments off for itself in its Client hub payments box. Fees are Stripe&apos;s standard US pricing (cards 2.9% + 30¢, ACH 0.8% capped at $5, as of this writing) and show on each payment.</p>
        {owner && boot!.accounts.length > 0 && <div className="mt-4 max-w-sm"><Field label="Payouts land in"><Select value={s.payoutAccountId} onValue={(v) => set({ payoutAccountId: v || undefined })} options={boot!.accounts.filter((a) => a.sub === "bank").map((a) => ({ id: a.id, label: a.name }))} placeholder="Checking" /></Field></div>}
      </Card>
      <Card title="Advanced">
        <Switch label="Payment method threshold" sub="Above this amount, clients can only pay by bank (ACH), which costs you far less than card" checked={p.cardLimit != null} onChange={(v) => setP({ cardLimit: v ? 1000 : undefined })} />
        {p.cardLimit != null && <div className="mt-3 max-w-xs"><Field label="Card payments up to ($)"><NumInput step="1" value={p.cardLimit} onValue={(v) => setP({ cardLimit: v === "" ? 0 : Number(v) })} /></Field></div>}
        <SaveBar />
      </Card>
    </div>
  );
}

function HubSettings({ s, set, SaveBar }: { s: Settings; set: (p: Partial<Settings>) => void; SaveBar: () => JSX.Element }) {
  const h = s.hub;
  const H = (x: Partial<Settings["hub"]>) => set({ hub: { ...h, ...x } });
  return (
    <div className="space-y-5">
      <Card title="Client hub">
        <p className="mb-4 text-[14px] text-[var(--crm-text)]">Each client gets a private link (on their client page under More Actions, and in every quote and invoice you send) to see their quotes, visits and invoices. No password needed.</p>
        <div className="space-y-4">
          <Switch label="Show quotes and invoices" sub="Clients see a list of all their quotes and invoices, not only the one you sent" checked={h.showLists !== false} onChange={(v) => H({ showLists: v })} />
          <Switch label="Clients can approve quotes online" checked={h.approveQuotes} onChange={(v) => H({ approveQuotes: v })} />
          <Switch label="Require signatures" sub="Clients type their name to sign when they approve a quote" checked={h.requireSignature !== false} onChange={(v) => H({ requireSignature: v })} />
          <Switch label="Clients can request changes to quotes" checked={h.requestChanges} onChange={(v) => H({ requestChanges: v })} />
          <Switch label="Show upcoming visits" checked={h.showVisits} onChange={(v) => H({ showVisits: v })} />
          <Switch label="Show scheduled times" sub="Off shows the day only (or the arrival window from Work Settings)" checked={h.showTimes !== false} onChange={(v) => H({ showTimes: v })} />
          <Switch label="Clients can request new work" checked={h.requestWork} onChange={(v) => H({ requestWork: v })} />
          <Switch label="Show job photos" sub="Clients see their own before, after and takedown photos with captions and times. Hide any one photo from its photo viewer." checked={h.photos !== false} onChange={(v) => H({ photos: v })} />
          <Switch label="Show homes we've done nearby" sub="A map of nearby homes you've finished (rough dots only, no names or addresses) on the client hub and quotes. Shows once 3 or more are within 2 miles." checked={h.neighbors !== false} onChange={(v) => H({ neighbors: v })} />
          <Switch label="Clients can report a problem" sub="A service request with photos, from the client hub" checked={h.serviceTickets !== false} onChange={(v) => H({ serviceTickets: v })} />
          {h.serviceTickets !== false && <Switch label="Book problems automatically" sub="Puts a service visit on the next work day for the least busy crew, and moves it forward each day until it's done" checked={h.serviceAutoBook !== false} onChange={(v) => H({ serviceAutoBook: v })} />}
          <Switch label="Clients can pay online" sub="Card and bank payments through Stripe (Settings > Payments)" checked={h.payOnline} onChange={(v) => H({ payOnline: v })} />
        </div>
      </Card>
      <SaveBar />
    </div>
  );
}

function ItemsSettings() {
  const { boot, reload } = useBoot();
  const [edit, setEdit] = useState<Partial<Item> | null>(null);
  const owner = boot!.me.owner;
  return (
    <Card title="Products and services" actions={<Btn kind="primary" small onClick={() => setEdit({ kind: "service", taxable: true, active: true, unitPrice: 0 })}>Add</Btn>} pad={false}>
      <Table rows={boot!.items} onRow={(i) => setEdit(i)} empty="Add what you sell so quotes and invoices fill in with one tap." columns={[
        { key: "name", label: "Name", render: (i: Item) => <div><div className="font-semibold">{i.name}</div>{i.description && <div className="line-clamp-1 text-[12px] text-[var(--crm-muted)]">{i.description}</div>}</div> },
        { key: "kind", label: "Type", render: (i: Item) => (i.kind === "product" ? "Product" : "Service") },
        { key: "unitPrice", label: "Price", align: "right", render: (i: Item) => fmt$(i.unitPrice) },
        ...(owner ? [{ key: "unitCost", label: "Cost", align: "right" as const, render: (i: Item) => (i.unitCost != null ? fmt$(i.unitCost) : "") }] : []),
        { key: "active", label: "", render: (i: Item) => (i.active ? null : <Pill>Hidden</Pill>) },
      ]} />
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit item" : "New item"} footer={<>
        {edit?.id && <Btn kind="danger" onClick={async () => { if (confirm("Delete this item?")) { await run(() => delRec("items", edit.id!)); setEdit(null); reload(); } }}>Delete</Btn>}
        <Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn kind="primary" onClick={async () => { if (await run(() => saveRec("items", edit), "Saved")) { setEdit(null); reload(); } }}>Save</Btn></>}>
        {edit && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" className="sm:col-span-2"><Input value={edit.name ?? ""} onValue={(v) => setEdit({ ...edit, name: v })} /></Field>
          <Field label="Description" className="sm:col-span-2"><Textarea value={edit.description ?? ""} onValue={(v) => setEdit({ ...edit, description: v })} /></Field>
          <Field label="Type"><Select value={edit.kind} onValue={(v) => setEdit({ ...edit, kind: v as any })} options={[{ id: "service", label: "Service" }, { id: "product", label: "Product" }]} /></Field>
          <Field label="Price"><NumInput value={edit.unitPrice ?? ""} onValue={(v) => setEdit({ ...edit, unitPrice: Number(v) || 0 })} /></Field>
          {owner && <Field label="Your cost"><NumInput value={edit.unitCost ?? ""} onValue={(v) => setEdit({ ...edit, unitCost: v === "" ? undefined : Number(v) })} /></Field>}
          {owner && <Field label="Income account"><Select value={edit.accountId} onValue={(v) => setEdit({ ...edit, accountId: v || undefined })} options={boot!.accounts.filter((a) => a.type === "income").map((a) => ({ id: a.id, label: a.name }))} placeholder="Service income" /></Field>}
          <Field label="Image link" className="sm:col-span-2"><Input value={edit.imageUrl ?? ""} onValue={(v) => setEdit({ ...edit, imageUrl: v || undefined })} /></Field>
          <Toggle checked={edit.taxable !== false} onChange={(v) => setEdit({ ...edit, taxable: v })} label="Taxable" />
          <Toggle checked={edit.active !== false} onChange={(v) => setEdit({ ...edit, active: v })} label="Show in pickers" />
        </div>}
      </Modal>
    </Card>
  );
}

function TeamSettings({ s, set, SaveBar }: { s: Settings; set: (p: Partial<Settings>) => void; SaveBar: () => JSX.Element }) {
  const [view, setView] = useState<"users" | "crews">("users");
  const [q, setQ] = useState("");
  const tabs = (
    <div className="mb-4 inline-flex overflow-hidden rounded-lg border border-[#CFD3DA] text-[14px] font-bold">
      {(["users", "crews"] as const).map((v) => <button key={v} onClick={() => setView(v)} className={`px-4 py-1.5 ${view === v ? "bg-[#112E5B] text-white" : "bg-white text-[var(--crm-text)]"}`}>{v === "users" ? "Users" : "Crews"}</button>)}
    </div>
  );
  if (view === "crews") return <>{tabs}<CrewSettings s={s} set={set} SaveBar={SaveBar} /></>;
  return <>{tabs}<UserSettings q={q} setQ={setQ} /></>;
}

function CrewSettings({ s, set, SaveBar }: { s: Settings; set: (p: Partial<Settings>) => void; SaveBar: () => JSX.Element }) {
  const { boot } = useBoot();
  const crews = s.crews ?? [];
  const put = (i: number, c: { id: string; name: string; memberIds: string[] }) => set({ crews: crews.map((x, k) => (k === i ? c : x)) });
  return (
    <div className="space-y-3">
      <p className="text-[14px] text-[var(--crm-text)]">Group people who work together so you can assign a whole crew to a visit in one tap.</p>
      {crews.map((c, i) => (
        <Card key={c.id}>
          <div className="flex flex-wrap items-center gap-2"><Input className="max-w-xs" value={c.name} onValue={(v) => put(i, { ...c, name: v })} aria-label="Crew name" placeholder="Crew name" /><span className="flex-1" /><button aria-label="Remove crew" className="text-rose-500" onClick={() => set({ crews: crews.filter((_, k) => k !== i) })}><Trash2 size={16} /></button></div>
          <div className="mt-3 flex flex-wrap gap-2">
            {boot!.members.filter((m) => m.active).map((m) => {
              const on = c.memberIds.includes(m.id);
              return <button key={m.id} onClick={() => put(i, { ...c, memberIds: on ? c.memberIds.filter((x) => x !== m.id) : [...c.memberIds, m.id] })} className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[14px] ${on ? "border-[#112E5B] bg-[#E6ECF6] font-bold" : "border-slate-200 bg-white text-[var(--crm-text)]"}`}><Avatar m={m} size={18} />{m.name}</button>;
            })}
          </div>
        </Card>
      ))}
      <Btn onClick={() => set({ crews: [...crews, { id: `cr_${Date.now().toString(36)}`, name: `Crew ${crews.length + 1}`, memberIds: [] }] })}><Plus size={14} /> New Crew</Btn>
      <SaveBar />
    </div>
  );
}

function UserSettings({ q, setQ }: { q: string; setQ: (v: string) => void }) {
  const { boot, reload } = useBoot();
  const [edit, setEdit] = useState<Partial<Member> | null>(null);
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => { call<any>("/api/people").then((r) => setUsers((r.users ?? r ?? []).map((u: any) => ({ id: u.id, name: u.name })))).catch(() => {}); }, []);
  const owner = boot!.me.owner;
  return (
    <Card title={`Users (${boot!.members.filter((m) => m.active).length} active)`} actions={<Btn kind="primary" small onClick={() => setEdit({ role: "worker", active: true, color: "#0F766E" })}>Add User</Btn>} pad={false}>
      <div className="px-4 pb-3"><Input placeholder="Search users" value={q} onValue={setQ} aria-label="Search users" className="max-w-xs" /></div>
      <Table rows={boot!.members.filter((m) => !q || m.name.toLowerCase().includes(q.toLowerCase()))} onRow={(m) => setEdit(m)} columns={[
        { key: "name", label: "Name", render: (m: Member) => <span className="flex items-center gap-2"><Avatar m={m} />{m.name}</span> },
        { key: "role", label: "Role", render: (m: Member) => ({ admin: "Admin", manager: "Manager", dispatcher: "Dispatcher", worker: "Field worker", accountant: "Accountant" } as Record<string, string>)[m.role] },
        { key: "contact", label: "Contact", hideSm: true, render: (m: Member) => <span className="text-[13px] text-[var(--crm-muted)]">{[m.phone, m.email].filter(Boolean).join(" · ")}</span> },
        ...(owner ? [{ key: "costRate", label: "Cost per hour", align: "right" as const, render: (m: Member) => (m.costRate ? fmt$(m.costRate) : "") }] : []),
        { key: "app", label: "App login", render: (m: Member) => (m.appUserId ? <Pill tone="green">Linked</Pill> : <Pill>None</Pill>) },
        { key: "active", label: "Status", render: (m: Member) => (m.active ? <Pill tone="green">Active</Pill> : <Pill>Deactivated</Pill>) },
      ]} />
      <div className="border-t border-slate-100 px-4 py-3 text-[13px] text-[var(--crm-muted)]">People sign in with their app login (PIN). Link a login so they see their visits and clock in under My work. Add new logins on the app&apos;s People page.</div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit team member" : "New team member"} footer={<><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn kind="primary" onClick={async () => { if (await run(() => saveRec("members", edit), "Saved")) { setEdit(null); reload(); } }}>Save</Btn></>}>
        {edit && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name"><Input value={edit.name ?? ""} onValue={(v) => setEdit({ ...edit, name: v })} /></Field>
          <Field label="Role"><Select value={edit.role} onValue={(v) => setEdit({ ...edit, role: v as any })} options={[{ id: "admin", label: "Admin" }, { id: "manager", label: "Manager" }, { id: "dispatcher", label: "Dispatcher" }, { id: "worker", label: "Field worker" }, { id: "accountant", label: "Accountant (CPA)" }]} /></Field>
          <Field label="Phone"><Input value={edit.phone ?? ""} onValue={(v) => setEdit({ ...edit, phone: v })} /></Field>
          <Field label="Email"><Input value={edit.email ?? ""} onValue={(v) => setEdit({ ...edit, email: v })} /></Field>
          <Field label="Calendar color"><input type="color" value={edit.color} onChange={(e) => setEdit({ ...edit, color: e.target.value })} className="h-10 w-full rounded border border-slate-300" /></Field>
          <Field label="App login"><Select value={edit.appUserId} onValue={(v) => setEdit({ ...edit, appUserId: v || undefined })} options={users.map((u) => ({ id: u.id, label: u.name }))} placeholder="Not linked" /></Field>
          {owner && <Field label="What an hour costs you" hint="Pay plus taxes; used for job costing"><NumInput value={edit.costRate ?? ""} onValue={(v) => setEdit({ ...edit, costRate: v === "" ? undefined : Number(v) })} /></Field>}
          {owner && <Field label="Hourly bill rate"><NumInput value={edit.billRate ?? ""} onValue={(v) => setEdit({ ...edit, billRate: v === "" ? undefined : Number(v) })} /></Field>}
          <Toggle checked={edit.active !== false} onChange={(v) => setEdit({ ...edit, active: v })} label="Active" />
          <Field label="Skills" hint="What they're good at, comma separated (e.g. tall roofs, trees, wreaths). Routes send matching work their way." className="sm:col-span-2"><Input value={(edit.skills ?? []).join(", ")} onValue={(v) => setEdit({ ...edit, skills: v.split(",").map((x) => x.trim()).filter(Boolean) })} /></Field>
          {owner && <div className="sm:col-span-2"><PayRuleEditor value={edit.payRule} onChange={(payRule) => setEdit({ ...edit, payRule })} /></div>}
          <div className="sm:col-span-2"><PermsEditor role={edit.role || "worker"} value={edit.perms} onChange={(perms) => setEdit({ ...edit, perms })} /></div>
        </div>}
      </Modal>
    </Card>
  );
}

function ImportSettings() {
  const { reload } = useBoot();
  const [st, setSt] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { doAct("import.status").then(setSt).catch(() => {}); }, []);
  const go = async (restart: boolean) => {
    setBusy(true);
    try {
      let s = await doAct("import.jobber", { restart });
      setSt(s);
      while (s.phase !== "done" && !s.error) { s = await doAct("import.jobber"); setSt(s); }
      if (s.phase === "done") { toast("Import finished"); reload(); }
    } catch (e: any) { toast(e.message, true); } finally { setBusy(false); }
  };
  const csv = async (f: File) => { const text = await f.text(); const r = await run(() => doAct("import.clientsCsv", { csv: text })); if (r) toast(`${r.added} clients added, ${r.skipped} skipped`); };
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Bring everything over from Jobber">
        <p className="text-[14px] text-[var(--crm-text)]">Reads (never changes) your Jobber account: clients and properties, quotes, jobs, invoices and payments. Run it again any time; it updates what it brought in before instead of doubling up.</p>
        <div className="mt-3 flex gap-2"><Btn kind="primary" disabled={busy} onClick={() => go(true)}>{st?.phase === "done" ? "Import again" : "Import from Jobber"}</Btn>{st && st.phase !== "done" && !busy && <Btn onClick={() => go(false)}>Continue</Btn>}</div>
        {st && (
          <div className="mt-4 rounded-lg bg-slate-50 p-3 text-[14px] text-[var(--crm-text)]">
            <div>Step: <b>{st.phase === "done" ? "Finished" : st.phase}</b>{busy && "…"}</div>
            {st.fetched && Object.keys(st.fetched).length > 0 && <div>Read from Jobber: {Object.entries(st.fetched).map(([k, v]) => `${v} ${k}`).join(", ")}</div>}
            {st.counts && <div>In the CRM now: {Object.entries(st.counts).map(([k, v]) => `${v} ${k}`).join(", ")}</div>}
            {st.note && <div className="text-amber-700">{st.note}</div>}
            {st.error && <div className="text-rose-700">Stopped: {st.error}. Press Continue to pick up where it left off.</div>}
          </div>
        )}
      </Card>
      <Card title="Clients from a spreadsheet">
        <p className="text-[14px] text-[var(--crm-text)]">Any CSV with name, email, phone and address columns (another CRM&apos;s export works). Clients already here with the same email are skipped.</p>
        <label className="mt-3 inline-block cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-[14px] font-semibold text-[var(--crm-text)] hover:bg-[#EEECE7]">Choose a CSV file<input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && csv(e.target.files[0])} /></label>
        <p className="mt-4 text-[13px] text-[var(--crm-muted)]">Bank and card statements are imported under Books &gt; Banking.</p>
      </Card>
    </div>
  );
}

function DataSettings() {
  const { reload } = useBoot();
  const [confirm, setConfirm] = useState("");
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Sample data">
        <p className="text-[14px] text-[var(--crm-text)]">Fill an empty CRM with made-up clients, quotes, jobs, invoices and bank lines to try every screen.</p>
        <div className="mt-3"><Btn onClick={async () => { if (await run(() => doAct("sample.load"), "Sample data loaded")) reload(); }}>Load sample data</Btn></div>
      </Card>
      <Card title="Start over">
        <p className="text-[14px] text-[var(--crm-text)]">Erase every client, quote, job, invoice, payment and every entry in the books. Settings and the chart of accounts stay. This can&apos;t be undone.</p>
        <div className="mt-3 flex gap-2"><Input className="!w-40" placeholder="Type ERASE" value={confirm} onValue={setConfirm} /><Btn kind="danger" disabled={confirm !== "ERASE"} onClick={async () => { if (await run(() => doAct("wipe.all", { confirm }), "Erased")) { setConfirm(""); reload(); } }}>Erase everything</Btn></div>
      </Card>
    </div>
  );
}

/* ---------- Per-person permissions (Jobber's user permissions) ---------- */

function PermsEditor({ role, value, onChange }: { role: string; value?: any; onChange: (p: any) => void }) {
  const eff = permsOf({ role: role as any, perms: value }, "manager");
  const preset = value?.preset || ({ admin: "admin", manager: "manager", dispatcher: "dispatcher", worker: "limited", accountant: "accountant" } as Record<string, string>)[role] || "limited";
  const pick = (id: string) => { const p = PRESETS.find((x) => x.id === id); onChange(p ? { ...p.perms, preset: id } : { ...eff, preset: "custom" }); };
  const setOne = (patch: any) => onChange({ ...eff, ...patch, preset: "custom" });
  return (
    <div className="rounded-lg border border-[var(--crm-line)] p-4">
      <div className="mb-1 text-[16px] font-bold">Permissions</div>
      <p className="mb-3 text-[13px] text-[var(--crm-muted)]">Choose what this person can see and change. Crew logins only ever get the field app (their visits, photos and clock).</p>
      <div className="mb-3 flex flex-wrap gap-2">{[...PRESETS, { id: "custom", label: "Custom", desc: "" }].map((p) => <button key={p.id} type="button" onClick={() => pick(p.id)} className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${preset === p.id ? "border-[#112E5B] bg-[#E6ECF6]" : "border-[#CFD3DA] bg-white hover:bg-[#EEECE7]"}`}>{p.label}</button>)}</div>
      {PRESETS.find((p) => p.id === preset)?.desc && <p className="mb-3 text-[13px] text-[var(--crm-text)]">{PRESETS.find((p) => p.id === preset)!.desc}</p>}
      <div className="divide-y divide-[var(--crm-line)]">
        <div className="flex items-center justify-between gap-3 py-2"><div><div className="text-[14px] font-semibold">Schedule</div><div className="text-[12px] text-[var(--crm-muted)]">Whose visits they see</div></div><select aria-label="Schedule" className="h-9 rounded-lg border border-[#CFD3DA] px-2 text-[13px]" value={eff.schedule} onChange={(e) => setOne({ schedule: e.target.value })}><option value="own">Only their own</option><option value="all">Everyone&apos;s</option></select></div>
        <div className="flex items-center justify-between gap-3 py-2"><div><div className="text-[14px] font-semibold">Show prices</div><div className="text-[12px] text-[var(--crm-muted)]">Line item prices and job totals. Off for crews.</div></div><Toggle checked={eff.prices} onChange={(v) => setOne({ prices: v })} label="" /></div>
        {AREAS.map((a) => (
          <div key={a.id} className="flex items-center justify-between gap-3 py-2">
            <div className="min-w-0"><div className="text-[14px] font-semibold">{a.label}</div><div className="text-[12px] text-[var(--crm-muted)]">{a.desc}</div></div>
            <select aria-label={a.label} className="h-9 shrink-0 rounded-lg border border-[#CFD3DA] px-2 text-[13px]" value={eff[a.id]} onChange={(e) => setOne({ [a.id]: Number(e.target.value) })}>{LEVELS.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}</select>
          </div>
        ))}
      </div>
    </div>
  );
}

function PayRuleEditor({ value, onChange }: { value?: PayRule; onChange: (v: PayRule) => void }) {
  const v: PayRule = value ?? { kind: "none", rate: 0 };
  return (
    <div className="rounded-lg border border-[var(--crm-line)] p-4">
      <div className="mb-1 text-[16px] font-bold">Crew pay</div>
      <p className="mb-3 text-[13px] text-[var(--crm-muted)]">How this person is paid for completed work. Weekly payroll (Timesheets &gt; Payroll) adds it up from the jobs and visits they finish.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Paid by"><Select value={v.kind} onValue={(k) => onChange({ ...v, kind: k as PayRule["kind"] })} options={[{ id: "none", label: "Not paid through payroll" }, { id: "hourly", label: "By the hour (time clock)" }, { id: "per_job", label: "A set amount per visit" }, { id: "pct", label: "A percent of each job" }]} /></Field>
        {v.kind !== "none" && <Field label={v.kind === "hourly" ? "Per hour" : v.kind === "per_job" ? "Per visit" : "Percent of the job"}><NumInput value={v.rate || ""} onValue={(r) => onChange({ ...v, rate: Number(r) || 0 })} /></Field>}
      </div>
      {v.kind !== "none" && v.kind !== "hourly" && <div className="mt-2"><Toggle checked={v.split !== false} onChange={(s) => onChange({ ...v, split: s })} label="Split with the others on the visit" /></div>}
    </div>
  );
}
