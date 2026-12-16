"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Avatar, Btn, Card, delRec, doAct, Field, fmt$, Input, Modal, NumInput, PageHead, Pill, run, saveRec, Select, Table, Tabs, Textarea, toast, Toggle, useBoot, call } from "@/components/crm/ui";
import { TERMS } from "@/lib/crm/money";
import type { Item, Member, Settings } from "@/lib/crm/types";

export default function SettingsPage() {
  const { boot, reload } = useBoot();
  const sp = useSearchParams();
  const [tab, setTab] = useState(sp.get("tab") || "company");
  const [s, setS] = useState<Settings>(boot!.settings);
  useEffect(() => setS(boot!.settings), [boot]);
  const owner = boot!.me.owner;
  const set = (p: Partial<Settings>) => setS((x) => ({ ...x, ...p }));
  const save = async () => { if (await run(() => doAct("settings.save", { settings: s }), "Settings saved")) reload(); };
  const tabs = [{ id: "company", label: "Company" }, { id: "money", label: "Taxes and invoicing" }, { id: "payments", label: "Payments" }, { id: "quotes", label: "Quotes" }, { id: "hub", label: "Client hub and request form" }, { id: "lists", label: "Lists and custom fields" }, { id: "items", label: "Products and services" }, { id: "team", label: "Team" }, ...(owner ? [{ id: "import", label: "Import" }, { id: "data", label: "Data" }] : [])];
  const SaveBar = () => owner ? <div className="mt-5 flex justify-end"><Btn kind="primary" onClick={save}>Save settings</Btn></div> : <div className="mt-4 text-[13px] text-slate-500">Only an owner can change these.</div>;
  return (
    <div>
      <PageHead title="Settings" />
      <Tabs value={tab} onChange={setTab} tabs={tabs} />
      {tab === "company" && (
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Business name"><Input value={s.company.name} onValue={(v) => set({ company: { ...s.company, name: v } })} /></Field>
            <Field label="Brand color"><div className="flex gap-2"><input type="color" value={s.company.color} onChange={(e) => set({ company: { ...s.company, color: e.target.value } })} className="h-10 w-14 rounded border border-slate-300" /><Input value={s.company.color} onValue={(v) => set({ company: { ...s.company, color: v } })} /></div></Field>
            <Field label="Phone"><Input value={s.company.phone ?? ""} onValue={(v) => set({ company: { ...s.company, phone: v } })} /></Field>
            <Field label="Email"><Input value={s.company.email ?? ""} onValue={(v) => set({ company: { ...s.company, email: v } })} /></Field>
            <Field label="Website"><Input value={s.company.website ?? ""} onValue={(v) => set({ company: { ...s.company, website: v } })} /></Field>
            <Field label="Logo link" hint="A link to your logo image"><Input value={s.company.logoUrl ?? ""} onValue={(v) => set({ company: { ...s.company, logoUrl: v } })} /></Field>
            <Field label="Street"><Input value={s.company.address?.street1 ?? ""} onValue={(v) => set({ company: { ...s.company, address: { ...s.company.address, street1: v } } })} /></Field>
            <div className="grid grid-cols-3 gap-2">
              <Field label="City"><Input value={s.company.address?.city ?? ""} onValue={(v) => set({ company: { ...s.company, address: { ...s.company.address, city: v } } })} /></Field>
              <Field label="State"><Input value={s.company.address?.state ?? ""} onValue={(v) => set({ company: { ...s.company, address: { ...s.company.address, state: v } } })} /></Field>
              <Field label="ZIP"><Input value={s.company.address?.zip ?? ""} onValue={(v) => set({ company: { ...s.company, address: { ...s.company.address, zip: v } } })} /></Field>
            </div>
            <Field label="Tax ID (EIN)"><Input value={s.company.taxId ?? ""} onValue={(v) => set({ company: { ...s.company, taxId: v } })} /></Field>
          </div>
          <SaveBar />
        </Card>
      )}
      {tab === "money" && (
        <Card>
          <h3 className="mb-2 text-[14px] font-bold">Sales tax rates</h3>
          <div className="space-y-2">
            {s.taxRates.map((t, i) => (
              <div key={t.id || i} className="flex flex-wrap items-center gap-2">
                <Input className="!w-56" value={t.name} onValue={(v) => set({ taxRates: s.taxRates.map((x, k) => (k === i ? { ...x, name: v } : x)) })} placeholder="Name, e.g. Maryland" />
                <NumInput className="!w-28" step="0.001" value={t.rate} onValue={(v) => set({ taxRates: s.taxRates.map((x, k) => (k === i ? { ...x, rate: Number(v) || 0 } : x)) })} /><span>%</span>
                <Toggle checked={!!t.isDefault} onChange={(v) => set({ taxRates: s.taxRates.map((x, k) => ({ ...x, isDefault: k === i ? v : v ? false : x.isDefault })) })} label="Default" />
                <button className="text-rose-500" onClick={() => set({ taxRates: s.taxRates.filter((_, k) => k !== i) })}><Trash2 size={15} /></button>
              </div>
            ))}
            <Btn small onClick={() => set({ taxRates: [...s.taxRates, { id: "", name: "", rate: 0 }] })}><Plus size={14} /> Add a tax rate</Btn>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <Field label="Default payment terms"><Select value={s.defaultTerms} onValue={(v) => set({ defaultTerms: v })} options={TERMS.filter((t) => t.id !== "custom").map((t) => ({ id: t.id, label: t.label }))} /></Field>
            <Field label="Quotes are good for (days)"><NumInput step="1" value={s.quoteExpiryDays} onValue={(v) => set({ quoteExpiryDays: Number(v) || 0 })} /></Field>
            <Field label="Follow up on a quote after (days)"><NumInput step="1" value={s.quoteFollowUpDays} onValue={(v) => set({ quoteFollowUpDays: Number(v) || 0 })} /></Field>
            <Field label="Remind about a past-due invoice after (days)"><NumInput step="1" value={s.invoiceReminderDays} onValue={(v) => set({ invoiceReminderDays: Number(v) || 0 })} /></Field>
            <Field label="Message on new quotes" className="sm:col-span-2"><Textarea value={s.quoteMessage} onValue={(v) => set({ quoteMessage: v })} /></Field>
            <Field label="Message on new invoices" className="sm:col-span-2"><Textarea value={s.invoiceMessage} onValue={(v) => set({ invoiceMessage: v })} /></Field>
            <Field label="How clients can pay you" hint="Shown on every invoice and in the client hub (checks payable to, Zelle, etc.)" className="sm:col-span-2"><Textarea value={s.paymentInstructions ?? ""} onValue={(v) => set({ paymentInstructions: v })} /></Field>
          </div>
          <h3 className="mb-2 mt-6 text-[14px] font-bold">Books</h3>
          <div className="grid gap-4 sm:grid-cols-3">
            <Field label="Fiscal year starts"><Select value={String(s.fiscalYearStart)} onValue={(v) => set({ fiscalYearStart: Number(v) })} options={["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"].map((m, i) => ({ id: String(i + 1), label: m }))} /></Field>
            <Field label="Profit and loss basis" hint="Cash counts income when paid; accrual when invoiced."><Select value={s.basis} onValue={(v) => set({ basis: v as any })} options={[{ id: "accrual", label: "Accrual" }, { id: "cash", label: "Cash" }]} /></Field>
            <Field label="New payments go to"><Select value={s.depositAccountId} onValue={(v) => set({ depositAccountId: v })} options={boot!.accounts.filter((a) => a.sub === "bank" || a.sub === "undeposited").map((a) => ({ id: a.id, label: a.name }))} /></Field>
            <Field label="Books start date" hint="Opening balances are dated this day"><Input type="date" value={s.booksStarted ?? ""} onValue={(v) => set({ booksStarted: v })} /></Field>
          </div>
          <SaveBar />
        </Card>
      )}
      {tab === "payments" && <PaymentsSettings s={s} set={set} SaveBar={SaveBar} />}
      {tab === "quotes" && (
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Required deposit on new quotes (%)" hint="Leave empty for no deposit"><NumInput value={s.defaultDepositPct ?? ""} onValue={(v) => set({ defaultDepositPct: v === "" ? undefined : Number(v) })} /></Field>
          </div>
          <Field label="Contract / disclaimer on every new quote" className="mt-4"><Textarea rows={6} value={s.defaultContract ?? ""} onValue={(v) => set({ defaultContract: v })} /></Field>
          <p className="mt-2 text-[13px] text-slate-500">Quote templates live under Quotes &gt; More &gt; Templates.</p>
          <SaveBar />
        </Card>
      )}
      {tab === "hub" && <HubSettings s={s} set={set} SaveBar={SaveBar} />}
      {tab === "lists" && (
        <Card>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Lead sources" hint="One per line"><Textarea rows={8} value={s.leadSources.join("\n")} onValue={(v) => set({ leadSources: v.split("\n").map((x) => x.trim()).filter(Boolean) })} /></Field>
            <Field label="Client tags" hint="One per line"><Textarea rows={8} value={s.clientTags.join("\n")} onValue={(v) => set({ clientTags: v.split("\n").map((x) => x.trim()).filter(Boolean) })} /></Field>
          </div>
          <h3 className="mb-2 mt-5 text-[14px] font-bold">Custom fields on clients</h3>
          <div className="space-y-2">
            {s.customFields.map((f, i) => (
              <div key={f.id} className="flex gap-2"><Input value={f.label} onValue={(v) => set({ customFields: s.customFields.map((x, k) => (k === i ? { ...x, label: v } : x)) })} /><button className="text-rose-500" onClick={() => set({ customFields: s.customFields.filter((_, k) => k !== i) })}><Trash2 size={15} /></button></div>
            ))}
            <Btn small onClick={() => set({ customFields: [...s.customFields, { id: `cf_${Date.now().toString(36)}`, entity: "client", label: "" }] })}><Plus size={14} /> Add a field</Btn>
          </div>
          <SaveBar />
        </Card>
      )}
      {tab === "items" && <><p className="mb-3 text-[14px] text-slate-600">These are also on the <a className="crm-link" href="/crm/pricebook">Products &amp; Services</a> page.</p><ItemsSettings /></>}
      {tab === "team" && <TeamSettings />}
      {tab === "import" && <ImportSettings />}
      {tab === "data" && <DataSettings />}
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
        {!st ? <div className="text-[14px] text-slate-500">Checking...</div> : st.connected ? (
          <div className="space-y-3 text-[14px]">
            <div className="flex flex-wrap items-center gap-2"><Pill tone="green">Connected</Pill>{st.mode === "test" && <Pill tone="amber">Test mode</Pill>}{st.name && <span className="font-semibold">{st.name}</span>}</div>
            <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
              {st.bank && <div><dt className="inline text-slate-500">Payouts to: </dt><dd className="inline font-semibold">{st.bank}</dd></div>}
              {st.payoutSchedule && <div><dt className="inline text-slate-500">Payout schedule: </dt><dd className="inline font-semibold">{st.payoutSchedule}{st.payoutDelay ? `, ${st.payoutDelay} day delay` : ""}</dd></div>}
              {st.lastSync?.at && <div><dt className="inline text-slate-500">Last sync: </dt><dd className="inline">{new Date(st.lastSync.at).toLocaleString()}</dd></div>}
            </dl>
            {owner && !st.fromEnv && <Btn small kind="danger" onClick={async () => { if (confirm("Disconnect Stripe? Clients won't be able to pay online until you connect again.")) { await run(() => doAct("stripe.disconnect", {}), "Disconnected"); load(); } }}>Disconnect</Btn>}
          </div>
        ) : owner ? (
          <div className="space-y-3 text-[14px]">
            <p className="text-slate-600">Paste your Stripe secret key to take card and bank (ACH) payments on quotes and invoices. Money lands in your Stripe balance and pays out to your bank on Stripe&apos;s schedule. Find the key in Stripe under Developers &gt; API keys (it starts with sk_live_). It is stored in your database and never shown again.</p>
            <div className="flex flex-wrap gap-2"><Input type="password" autoComplete="off" value={key} onValue={setKey} placeholder="sk_live_..." className="max-w-md" /><Btn kind="primary" onClick={connect} disabled={!key.trim()}>Connect Stripe</Btn></div>
          </div>
        ) : <p className="text-[14px] text-slate-600">Not connected. Ask an owner to connect Stripe.</p>}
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
        <p className="mt-3 text-[13px] text-slate-500">Each quote and invoice can turn card or bank payments off for itself in its Client hub payments box. Fees are Stripe&apos;s standard US pricing (cards 2.9% + 30¢, ACH 0.8% capped at $5, as of this writing) and show on each payment.</p>
        {owner && boot!.accounts.length > 0 && <div className="mt-4 max-w-sm"><Field label="Payouts land in"><Select value={s.payoutAccountId} onValue={(v) => set({ payoutAccountId: v || undefined })} options={boot!.accounts.filter((a) => a.sub === "bank").map((a) => ({ id: a.id, label: a.name }))} placeholder="Checking" /></Field></div>}
        <SaveBar />
      </Card>
    </div>
  );
}

function HubSettings({ s, set, SaveBar }: { s: Settings; set: (p: Partial<Settings>) => void; SaveBar: () => JSX.Element }) {
  const h = s.hub;
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <Card>
      <p className="mb-4 text-[14px] text-slate-600">Each client gets a private link (on their client page, More &gt; Copy client hub link, and in every quote and invoice you send). No password needed.</p>
      <div className="space-y-2">
        <Toggle checked={h.approveQuotes} onChange={(v) => set({ hub: { ...h, approveQuotes: v } })} label="Clients can approve quotes online (they type their name to sign)" />
        <Toggle checked={h.requestChanges} onChange={(v) => set({ hub: { ...h, requestChanges: v } })} label="Clients can ask for changes to a quote" />
        <Toggle checked={h.requestWork} onChange={(v) => set({ hub: { ...h, requestWork: v } })} label="Clients can request new work (and the public request form is on)" />
        <Toggle checked={h.showVisits} onChange={(v) => set({ hub: { ...h, showVisits: v } })} label="Show upcoming visits" />
        <Toggle checked={h.payOnline} onChange={(v) => set({ hub: { ...h, payOnline: v } })} label="Card payments online (needs a Stripe key on the server; otherwise your payment instructions show)" />
      </div>
      <div className="mt-5 rounded-xl bg-slate-50 p-4 text-[14px]">
        <div className="font-bold">Public request form</div>
        <div className="mt-1 text-slate-600">Put this link on your website, Google profile and social pages. New requests show up under Requests.</div>
        <div className="mt-2 flex flex-wrap items-center gap-2"><code className="rounded bg-white px-2 py-1 text-[13px]">{origin}/book</code><Btn small onClick={async () => { await navigator.clipboard.writeText(`${origin}/book`).catch(() => {}); toast("Link copied"); }}>Copy</Btn><Btn small href="/book">Open</Btn></div>
        <div className="mt-3 text-slate-600">To embed it on a website page:</div>
        <code className="mt-1 block break-all rounded bg-white px-2 py-1 text-[12px]">{`<iframe src="${origin}/book?embed=1" style="width:100%;height:900px;border:0"></iframe>`}</code>
      </div>
      <SaveBar />
    </Card>
  );
}

function ItemsSettings() {
  const { boot, reload } = useBoot();
  const [edit, setEdit] = useState<Partial<Item> | null>(null);
  const owner = boot!.me.owner;
  return (
    <Card title="Products and services" actions={<Btn kind="primary" small onClick={() => setEdit({ kind: "service", taxable: true, active: true, unitPrice: 0 })}>Add</Btn>} pad={false}>
      <Table rows={boot!.items} onRow={(i) => setEdit(i)} empty="Add what you sell so quotes and invoices fill in with one tap." columns={[
        { key: "name", label: "Name", render: (i: Item) => <div><div className="font-semibold">{i.name}</div>{i.description && <div className="line-clamp-1 text-[12.5px] text-slate-500">{i.description}</div>}</div> },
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

function TeamSettings() {
  const { boot, reload } = useBoot();
  const [edit, setEdit] = useState<Partial<Member> | null>(null);
  const [users, setUsers] = useState<{ id: string; name: string }[]>([]);
  useEffect(() => { call<any>("/api/people").then((r) => setUsers((r.users ?? r ?? []).map((u: any) => ({ id: u.id, name: u.name })))).catch(() => {}); }, []);
  const owner = boot!.me.owner;
  return (
    <Card title="Team" actions={<Btn kind="primary" small onClick={() => setEdit({ role: "worker", active: true, color: "#0F766E" })}>Add a person</Btn>} pad={false}>
      <Table rows={boot!.members} onRow={(m) => setEdit(m)} columns={[
        { key: "name", label: "Name", render: (m: Member) => <span className="flex items-center gap-2"><Avatar m={m} />{m.name}</span> },
        { key: "role", label: "Role", render: (m: Member) => ({ admin: "Admin", manager: "Manager", dispatcher: "Dispatcher", worker: "Field worker" })[m.role] },
        { key: "contact", label: "Contact", hideSm: true, render: (m: Member) => <span className="text-[13px] text-slate-500">{[m.phone, m.email].filter(Boolean).join(" · ")}</span> },
        ...(owner ? [{ key: "costRate", label: "Cost per hour", align: "right" as const, render: (m: Member) => (m.costRate ? fmt$(m.costRate) : "") }] : []),
        { key: "app", label: "App login", render: (m: Member) => (m.appUserId ? <Pill tone="green">Linked</Pill> : <Pill>None</Pill>) },
        { key: "active", label: "", render: (m: Member) => (m.active ? null : <Pill>Inactive</Pill>) },
      ]} />
      <div className="border-t border-slate-100 px-4 py-3 text-[13px] text-slate-500">People sign in with their app login (PIN). Link a login so they see their visits and clock in under My work. Add new logins on the app&apos;s People page.</div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Edit team member" : "New team member"} footer={<><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn kind="primary" onClick={async () => { if (await run(() => saveRec("members", edit), "Saved")) { setEdit(null); reload(); } }}>Save</Btn></>}>
        {edit && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name"><Input value={edit.name ?? ""} onValue={(v) => setEdit({ ...edit, name: v })} /></Field>
          <Field label="Role"><Select value={edit.role} onValue={(v) => setEdit({ ...edit, role: v as any })} options={[{ id: "admin", label: "Admin" }, { id: "manager", label: "Manager" }, { id: "dispatcher", label: "Dispatcher" }, { id: "worker", label: "Field worker" }]} /></Field>
          <Field label="Phone"><Input value={edit.phone ?? ""} onValue={(v) => setEdit({ ...edit, phone: v })} /></Field>
          <Field label="Email"><Input value={edit.email ?? ""} onValue={(v) => setEdit({ ...edit, email: v })} /></Field>
          <Field label="Calendar color"><input type="color" value={edit.color} onChange={(e) => setEdit({ ...edit, color: e.target.value })} className="h-10 w-full rounded border border-slate-300" /></Field>
          <Field label="App login"><Select value={edit.appUserId} onValue={(v) => setEdit({ ...edit, appUserId: v || undefined })} options={users.map((u) => ({ id: u.id, label: u.name }))} placeholder="Not linked" /></Field>
          {owner && <Field label="What an hour costs you" hint="Pay plus taxes; used for job costing"><NumInput value={edit.costRate ?? ""} onValue={(v) => setEdit({ ...edit, costRate: v === "" ? undefined : Number(v) })} /></Field>}
          {owner && <Field label="Hourly bill rate"><NumInput value={edit.billRate ?? ""} onValue={(v) => setEdit({ ...edit, billRate: v === "" ? undefined : Number(v) })} /></Field>}
          <Toggle checked={edit.active !== false} onChange={(v) => setEdit({ ...edit, active: v })} label="Active" />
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
        <p className="text-[14px] text-slate-600">Reads (never changes) your Jobber account: clients and properties, quotes, jobs, invoices and payments. Run it again any time; it updates what it brought in before instead of doubling up.</p>
        <div className="mt-3 flex gap-2"><Btn kind="primary" disabled={busy} onClick={() => go(true)}>{st?.phase === "done" ? "Import again" : "Import from Jobber"}</Btn>{st && st.phase !== "done" && !busy && <Btn onClick={() => go(false)}>Continue</Btn>}</div>
        {st && (
          <div className="mt-4 rounded-lg bg-slate-50 p-3 text-[13.5px] text-slate-700">
            <div>Step: <b>{st.phase === "done" ? "Finished" : st.phase}</b>{busy && "…"}</div>
            {st.fetched && Object.keys(st.fetched).length > 0 && <div>Read from Jobber: {Object.entries(st.fetched).map(([k, v]) => `${v} ${k}`).join(", ")}</div>}
            {st.counts && <div>In the CRM now: {Object.entries(st.counts).map(([k, v]) => `${v} ${k}`).join(", ")}</div>}
            {st.note && <div className="text-amber-700">{st.note}</div>}
            {st.error && <div className="text-rose-700">Stopped: {st.error}. Press Continue to pick up where it left off.</div>}
          </div>
        )}
      </Card>
      <Card title="Clients from a spreadsheet">
        <p className="text-[14px] text-slate-600">Any CSV with name, email, phone and address columns (another CRM&apos;s export works). Clients already here with the same email are skipped.</p>
        <label className="mt-3 inline-block cursor-pointer rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-[14px] font-semibold text-slate-700 hover:bg-slate-50">Choose a CSV file<input type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => e.target.files?.[0] && csv(e.target.files[0])} /></label>
        <p className="mt-4 text-[13px] text-slate-500">Bank and card statements are imported under Books &gt; Banking.</p>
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
        <p className="text-[14px] text-slate-600">Fill an empty CRM with made-up clients, quotes, jobs, invoices and bank lines to try every screen.</p>
        <div className="mt-3"><Btn onClick={async () => { if (await run(() => doAct("sample.load"), "Sample data loaded")) reload(); }}>Load sample data</Btn></div>
      </Card>
      <Card title="Start over">
        <p className="text-[14px] text-slate-600">Erase every client, quote, job, invoice, payment and every entry in the books. Settings and the chart of accounts stay. This can&apos;t be undone.</p>
        <div className="mt-3 flex gap-2"><Input className="!w-40" placeholder="Type ERASE" value={confirm} onValue={setConfirm} /><Btn kind="danger" disabled={confirm !== "ERASE"} onClick={async () => { if (await run(() => doAct("wipe.all", { confirm }), "Erased")) { setConfirm(""); reload(); } }}>Erase everything</Btn></div>
      </Card>
    </div>
  );
}
