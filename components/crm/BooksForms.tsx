"use client";

import { useEffect, useState } from "react";
import { SplitEditor } from "./editors";
import { accountOptions, Btn, delRec, doAct, Field, fmt$, Input, Modal, NumInput, run, saveRec, Select, Textarea, toast, Toggle, useBoot, useView } from "./ui";
import type { Account } from "@/lib/crm/types";

/* Forms the books pages share: expense, bill, vendor, bill payment, transfer, journal entry, sales tax payment, deposit, account. */

const uid = () => Math.random().toString(36).slice(2, 10);
const todayStr = () => new Date().toLocaleDateString("en-CA");
const isMoney = (a: Account) => a.sub === "bank" || a.sub === "card" || a.sub === "current_asset" || a.sub === "undeposited";
const isBank = (a: Account) => a.sub === "bank" || a.sub === "card";
const isCost = (a: Account) => a.type === "expense" || a.sub === "fixed_asset" || a.sub === "other_asset" || a.sub === "current_asset";
const sumL = (ls: { amount: number }[]) => Math.round(ls.reduce((a, l) => a + (Number(l.amount) || 0), 0) * 100) / 100;

export function useJobOptions() {
  const { data } = useView<any[]>("jobs");
  return (data ?? []).map((j) => ({ id: j.id, label: `Job #${j.num} · ${j.title || ""} · ${j.clientName}` }));
}

export function vendorOptions(vendors: { id: string; name: string; active?: boolean }[]) {
  return vendors.filter((v) => v.active !== false).map((v) => ({ id: v.id, label: v.name }));
}

export function ExpenseForm({ open, onClose, initial, onSaved }: { open: boolean; onClose: () => void; initial?: any; onSaved: () => void }) {
  const { boot, reload } = useBoot();
  const jobs = useJobOptions();
  const blank = () => ({ date: todayStr(), accountId: boot?.accounts.find(isBank)?.id ?? "acc_checking", lines: [{ id: `sl_${uid()}`, accountId: "", amount: 0 }], method: "Card" });
  const [e, setE] = useState<any>(initial ?? blank());
  const [newVendor, setNewVendor] = useState("");
  useEffect(() => { if (open) setE(initial ?? blank()); }, [open, initial]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!boot) return null;
  const save = async () => {
    let vendorId = e.vendorId;
    if (!vendorId && newVendor.trim()) { const v = await run(() => saveRec<any>("vendors", { name: newVendor.trim() })); vendorId = v?.id; await reload(); }
    const r = await run(() => saveRec("expenses", { ...e, vendorId }), "Expense saved");
    if (r) { onSaved(); onClose(); }
  };
  return (
    <Modal open={open} onClose={onClose} wide title={e.id ? "Edit expense" : "New expense"} footer={<>
      {e.id && <Btn kind="danger" onClick={async () => { if (confirm("Delete this expense?") && (await run(() => delRec("expenses", e.id), "Deleted"))) { onSaved(); onClose(); } }}>Delete</Btn>}
      <span className="flex-1" /><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={save}>Save {fmt$(sumL(e.lines))}</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Payee">{e.vendorId || !newVendor ? <Select value={e.vendorId} onValue={(v) => setE({ ...e, vendorId: v || undefined })} options={vendorOptions(boot.vendors)} placeholder="Pick a vendor" /> : null}
          <Input className="mt-1.5" placeholder="Or type a new payee" value={newVendor} onValue={(v) => { setNewVendor(v); if (v) setE({ ...e, vendorId: undefined }); }} /></Field>
        <Field label="Paid from"><Select value={e.accountId} onValue={(v) => setE({ ...e, accountId: v })} options={accountOptions(boot.accounts, isMoney)} /></Field>
        <Field label="Date"><Input type="date" value={e.date} onValue={(v) => setE({ ...e, date: v })} /></Field>
        <Field label="How it was paid"><Select value={e.method} onValue={(v) => setE({ ...e, method: v })} options={["Card", "Check", "Cash", "Bank transfer", "Other"].map((x) => ({ id: x, label: x }))} /></Field>
        <Field label="Ref or check number"><Input value={e.ref ?? ""} onValue={(v) => setE({ ...e, ref: v })} /></Field>
        <Field label="Receipt">
          <div className="flex flex-wrap items-center gap-2">
            {e.receiptUrl && <a href={e.receiptUrl} target="_blank" rel="noreferrer"><img src={e.receiptUrl} alt="Receipt" className="h-14 w-14 rounded border object-cover" /></a>}
            <label className="inline-flex h-10 cursor-pointer items-center rounded-lg border border-[#CFD3DA] bg-white px-3 text-[14px] font-semibold hover:bg-[#F4F5F6]">{e.receiptUrl ? "Replace" : "Snap or upload"}<input type="file" accept="image/*" className="hidden" onChange={async (ev) => { const f = ev.target.files?.[0]; if (!f) return; try { const { uploadFile } = await import("./Camera"); setE({ ...e, receiptUrl: await uploadFile("/api/crm/photos", f, f.type || "image/jpeg", "receipts"), noReceipt: undefined }); } catch (x: any) { toast(x.message || "Upload failed", true); } }} /></label>
            {e.receiptUrl && <button type="button" className="crm-link text-[14px]" onClick={() => setE({ ...e, receiptUrl: undefined })}>Remove</button>}
          </div>
        </Field>
      </div>
      <div className="mt-4 mb-1.5 text-[13px] font-semibold text-[var(--crm-text)]">What it was for</div>
      <SplitEditor lines={e.lines} onChange={(lines) => setE({ ...e, lines })} filter={isCost} jobs={jobs} />
      <Field label="Memo" className="mt-3"><Textarea rows={2} value={e.memo ?? ""} onValue={(v) => setE({ ...e, memo: v })} /></Field>
    </Modal>
  );
}

export function BillForm({ open, onClose, initial, onSaved }: { open: boolean; onClose: () => void; initial?: any; onSaved: () => void }) {
  const { boot } = useBoot();
  const jobs = useJobOptions();
  const blank = () => ({ date: todayStr(), terms: "net30", lines: [{ id: `sl_${uid()}`, accountId: "", amount: 0 }] });
  const [b, setB] = useState<any>(initial ?? blank());
  useEffect(() => { if (open) setB(initial ?? blank()); }, [open, initial]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!boot) return null;
  const pickVendor = (id: string) => {
    const v = boot.vendors.find((x) => x.id === id);
    setB({ ...b, vendorId: id, lines: b.lines.map((l: any, i: number) => (i === 0 && !l.accountId && v?.defaultAccountId ? { ...l, accountId: v.defaultAccountId } : l)) });
  };
  return (
    <Modal open={open} onClose={onClose} wide title={b.id ? "Edit bill" : "New bill"} footer={<>
      {b.id && <Btn kind="danger" onClick={async () => { if (confirm("Delete this bill?") && (await run(() => delRec("bills", b.id), "Deleted"))) { onSaved(); onClose(); } }}>Delete</Btn>}
      <span className="flex-1" /><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={async () => { if (!b.vendorId) return alert("Pick a vendor."); if (await run(() => saveRec("bills", { ...b, dueDate: b.terms === "custom" ? b.dueDate : undefined }), "Bill saved")) { onSaved(); onClose(); } }}>Save {fmt$(sumL(b.lines))}</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Vendor"><Select value={b.vendorId} onValue={pickVendor} options={vendorOptions(boot.vendors)} placeholder="Pick a vendor" /></Field>
        <Field label="Bill number"><Input value={b.ref ?? ""} onValue={(v) => setB({ ...b, ref: v })} /></Field>
        <Field label="Bill date"><Input type="date" value={b.date} onValue={(v) => setB({ ...b, date: v })} /></Field>
        <Field label="Terms"><Select value={b.terms} onValue={(v) => setB({ ...b, terms: v })} options={[["receipt", "Due on receipt"], ["net15", "Net 15"], ["net30", "Net 30"], ["net45", "Net 45"], ["net60", "Net 60"], ["custom", "Pick a due date"]].map(([id, label]) => ({ id, label }))} /></Field>
        {b.terms === "custom" && <Field label="Due date"><Input type="date" value={b.dueDate ?? ""} onValue={(v) => setB({ ...b, dueDate: v })} /></Field>}
      </div>
      <div className="mt-4 mb-1.5 text-[13px] font-semibold text-[var(--crm-text)]">Lines</div>
      <SplitEditor lines={b.lines} onChange={(lines) => setB({ ...b, lines })} filter={isCost} jobs={jobs} />
      <Field label="Memo" className="mt-3"><Textarea rows={2} value={b.memo ?? ""} onValue={(v) => setB({ ...b, memo: v })} /></Field>
    </Modal>
  );
}

export function VendorForm({ open, onClose, initial, onSaved }: { open: boolean; onClose: () => void; initial?: any; onSaved: () => void }) {
  const { boot, reload } = useBoot();
  const [v, setV] = useState<any>(initial ?? {});
  useEffect(() => { if (open) setV(initial ?? {}); }, [open, initial]);
  if (!boot) return null;
  return (
    <Modal open={open} onClose={onClose} title={v.id ? "Edit vendor" : "New vendor"} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={async () => { if (!v.name?.trim()) return alert("Add a name."); if (await run(() => saveRec("vendors", v), "Vendor saved")) { await reload(); onSaved(); onClose(); } }}>Save</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2"><Input value={v.name ?? ""} onValue={(x) => setV({ ...v, name: x })} /></Field>
        <Field label="Email"><Input value={v.email ?? ""} onValue={(x) => setV({ ...v, email: x })} /></Field>
        <Field label="Phone"><Input value={v.phone ?? ""} onValue={(x) => setV({ ...v, phone: x })} /></Field>
        <Field label="Usual category" className="sm:col-span-2" hint="Bank lines and bills from this vendor start in this category."><Select value={v.defaultAccountId} onValue={(x) => setV({ ...v, defaultAccountId: x || undefined })} options={accountOptions(boot.accounts, isCost)} placeholder="None" /></Field>
        <div className="sm:col-span-2"><Toggle checked={!!v.is1099} onChange={(x) => setV({ ...v, is1099: x })} label="Gets a 1099 (contractor)" /></div>
        {v.is1099 && <Field label="Tax ID"><Input value={v.taxId ?? ""} onValue={(x) => setV({ ...v, taxId: x })} /></Field>}
        <Field label="Notes" className="sm:col-span-2"><Textarea rows={2} value={v.notes ?? ""} onValue={(x) => setV({ ...v, notes: x })} /></Field>
        {v.id && <div className="sm:col-span-2"><Toggle checked={v.active !== false} onChange={(x) => setV({ ...v, active: x })} label="Active" /></div>}
      </div>
    </Modal>
  );
}

export function PayBillDialog({ bill, onClose, onSaved }: { bill: any | null; onClose: () => void; onSaved: () => void }) {
  const { boot } = useBoot();
  const [p, setP] = useState<any>({});
  useEffect(() => { if (bill) setP({ date: todayStr(), amount: bill.balance, accountId: boot?.accounts.find(isBank)?.id ?? "acc_checking" }); }, [bill]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!bill || !boot) return null;
  return (
    <Modal open onClose={onClose} title={`Pay ${bill.vendorName}`} footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={async () => { if (await run(() => doAct("bill.pay", { id: bill.id, ...p }), "Payment saved")) { onSaved(); onClose(); } }}>Pay {fmt$(p.amount)}</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Amount"><NumInput value={p.amount} onValue={(v) => setP({ ...p, amount: v })} /></Field>
        <Field label="Date"><Input type="date" value={p.date} onValue={(v) => setP({ ...p, date: v })} /></Field>
        <Field label="Paid from"><Select value={p.accountId} onValue={(v) => setP({ ...p, accountId: v })} options={accountOptions(boot.accounts, isMoney)} /></Field>
        <Field label="Check or ref"><Input value={p.ref ?? ""} onValue={(v) => setP({ ...p, ref: v })} /></Field>
      </div>
      <p className="mt-3 text-[13px] text-[var(--crm-muted)]">Balance on this bill: {fmt$(bill.balance)}</p>
    </Modal>
  );
}

export function TransferForm({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { boot } = useBoot();
  const [t, setT] = useState<any>({ date: todayStr() });
  if (!boot) return null;
  const opts = accountOptions(boot.accounts, (a) => a.type === "asset" || a.type === "liability" || a.type === "equity");
  return (
    <Modal open={open} onClose={onClose} title="Transfer between accounts" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={async () => { if (!t.fromId || !t.toId || t.fromId === t.toId) return alert("Pick two different accounts."); if (await run(() => saveRec("transfers", t), "Transfer saved")) { setT({ date: todayStr() }); onSaved(); onClose(); } }}>Save</Btn></>}>
      <p className="mb-3 text-[13px] text-[var(--crm-muted)]">Use this to move money between bank accounts or to pay a credit card bill.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="From"><Select value={t.fromId} onValue={(v) => setT({ ...t, fromId: v })} options={opts} placeholder="Pick" /></Field>
        <Field label="To"><Select value={t.toId} onValue={(v) => setT({ ...t, toId: v })} options={opts} placeholder="Pick" /></Field>
        <Field label="Amount"><NumInput value={t.amount} onValue={(v) => setT({ ...t, amount: v })} /></Field>
        <Field label="Date"><Input type="date" value={t.date} onValue={(v) => setT({ ...t, date: v })} /></Field>
        <Field label="Memo" className="sm:col-span-2"><Input value={t.memo ?? ""} onValue={(v) => setT({ ...t, memo: v })} /></Field>
      </div>
    </Modal>
  );
}

export function TaxPayForm({ open, onClose, onSaved, owed }: { open: boolean; onClose: () => void; onSaved: () => void; owed?: number }) {
  const { boot } = useBoot();
  const [t, setT] = useState<any>({ date: todayStr(), accountId: "acc_checking" });
  useEffect(() => { if (open) setT((x: any) => ({ ...x, amount: owed ?? x.amount })); }, [open, owed]);
  if (!boot) return null;
  return (
    <Modal open={open} onClose={onClose} title="Record a sales tax payment" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={async () => { if (await run(() => saveRec("taxpays", t), "Saved")) { onSaved(); onClose(); } }}>Save</Btn></>}>
      {owed != null && <p className="mb-3 text-[14px] text-[var(--crm-text)]">Sales tax owed right now: <b>{fmt$(owed)}</b></p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Amount"><NumInput value={t.amount} onValue={(v) => setT({ ...t, amount: v })} /></Field>
        <Field label="Date paid"><Input type="date" value={t.date} onValue={(v) => setT({ ...t, date: v })} /></Field>
        <Field label="Paid from"><Select value={t.accountId} onValue={(v) => setT({ ...t, accountId: v })} options={accountOptions(boot.accounts, isMoney)} /></Field>
        <div />
        <Field label="Period start"><Input type="date" value={t.periodStart ?? ""} onValue={(v) => setT({ ...t, periodStart: v })} /></Field>
        <Field label="Period end"><Input type="date" value={t.periodEnd ?? ""} onValue={(v) => setT({ ...t, periodEnd: v })} /></Field>
      </div>
    </Modal>
  );
}

export function JournalForm({ open, onClose, initial, onSaved }: { open: boolean; onClose: () => void; initial?: any; onSaved: () => void }) {
  const { boot } = useBoot();
  const blank = () => ({ date: todayStr(), lines: [{ id: uid(), accountId: "", debit: 0, credit: 0 }, { id: uid(), accountId: "", debit: 0, credit: 0 }] });
  const [j, setJ] = useState<any>(initial ?? blank());
  useEffect(() => { if (open) setJ(initial ?? blank()); }, [open, initial]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!boot) return null;
  const opts = accountOptions(boot.accounts);
  const dr = j.lines.reduce((a: number, l: any) => a + (Number(l.debit) || 0), 0);
  const cr = j.lines.reduce((a: number, l: any) => a + (Number(l.credit) || 0), 0);
  const set = (i: number, p: any) => setJ({ ...j, lines: j.lines.map((l: any, k: number) => (k === i ? { ...l, ...p } : l)) });
  return (
    <Modal open={open} onClose={onClose} wide title={j.id ? `Journal entry #${j.num}` : "New journal entry"} footer={<>
      {j.id && <Btn kind="danger" onClick={async () => { if (confirm("Delete this entry?") && (await run(() => delRec("journals", j.id), "Deleted"))) { onSaved(); onClose(); } }}>Delete</Btn>}
      <span className="flex-1" /><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={async () => { if (await run(() => saveRec("journals", j), "Entry saved")) { onSaved(); onClose(); } }}>Save</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Date"><Input type="date" value={j.date} onValue={(v) => setJ({ ...j, date: v })} /></Field>
        <Field label="Memo" className="sm:col-span-2"><Input value={j.memo ?? ""} onValue={(v) => setJ({ ...j, memo: v })} /></Field>
      </div>
      <table className="mt-4 w-full text-[14px]">
        <thead><tr className="text-left text-[12px] uppercase text-[var(--crm-muted)]"><th className="pb-1">Account</th><th>Description</th><th className="w-28 text-right">Debit</th><th className="w-28 text-right">Credit</th><th /></tr></thead>
        <tbody>
          {j.lines.map((l: any, i: number) => (
            <tr key={l.id}>
              <td className="py-1 pr-2"><Select value={l.accountId} onValue={(v) => set(i, { accountId: v })} options={opts} placeholder="Account" /></td>
              <td className="pr-2"><Input value={l.description ?? ""} onValue={(v) => set(i, { description: v })} /></td>
              <td className="pr-2"><NumInput value={l.debit || ""} onValue={(v) => set(i, { debit: v || 0, credit: v ? 0 : l.credit })} /></td>
              <td className="pr-2"><NumInput value={l.credit || ""} onValue={(v) => set(i, { credit: v || 0, debit: v ? 0 : l.debit })} /></td>
              <td><button className="px-1 text-rose-500" onClick={() => setJ({ ...j, lines: j.lines.filter((_: any, k: number) => k !== i) })}>×</button></td>
            </tr>
          ))}
          <tr className="font-bold"><td className="pt-2"><Btn small onClick={() => setJ({ ...j, lines: [...j.lines, { id: uid(), accountId: "", debit: 0, credit: 0 }] })}>Add a line</Btn></td><td className="text-right">Totals</td><td className="text-right tabular-nums">{fmt$(dr)}</td><td className="text-right tabular-nums">{fmt$(cr)}</td><td /></tr>
        </tbody>
      </table>
      {Math.abs(dr - cr) >= 0.005 && <p className="mt-2 text-[13px] text-rose-600">Debits and credits are off by {fmt$(Math.abs(dr - cr))}. They must match.</p>}
    </Modal>
  );
}

export function DepositForm({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { boot } = useBoot();
  const { data, reload } = useView<any[]>(open ? "undeposited" : null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [dp, setDp] = useState<any>({ date: todayStr(), accountId: "acc_checking", lines: [] });
  useEffect(() => { if (open) { reload(); setSel(new Set()); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!boot) return null;
  const rows = data ?? [];
  const total = Math.round((rows.filter((p) => sel.has(p.id)).reduce((a, p) => a + p.amount + (p.tip || 0), 0) + sumL(dp.lines)) * 100) / 100;
  return (
    <Modal open={open} onClose={onClose} wide title="Make a deposit" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={async () => { if (await run(() => doAct("deposit.make", { ...dp, paymentIds: [...sel] }), "Deposit saved")) { onSaved(); onClose(); } }}>Deposit {fmt$(total)}</Btn></>}>
      <p className="mb-3 text-[13px] text-[var(--crm-muted)]">Pick the client payments that went to the bank together, the way they show on your statement.</p>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Deposit to"><Select value={dp.accountId} onValue={(v) => setDp({ ...dp, accountId: v })} options={accountOptions(boot.accounts, isBank)} /></Field>
        <Field label="Date"><Input type="date" value={dp.date} onValue={(v) => setDp({ ...dp, date: v })} /></Field>
      </div>
      <div className="mt-4 rounded-lg border border-slate-200">
        {!rows.length ? <div className="p-4 text-[14px] text-[var(--crm-muted)]">No payments are waiting to be deposited.</div> : rows.map((p) => (
          <label key={p.id} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3 py-2 text-[14px] last:border-0">
            <input type="checkbox" checked={sel.has(p.id)} onChange={(e) => { const s = new Set(sel); e.target.checked ? s.add(p.id) : s.delete(p.id); setSel(s); }} />
            <span className="flex-1">{p.date} · {p.clientName} · {p.method}</span><b className="tabular-nums">{fmt$(p.amount + (p.tip || 0))}</b>
          </label>
        ))}
      </div>
      {rows.length > 1 && <div className="mt-2"><Btn small onClick={() => setSel(new Set(rows.map((p) => p.id)))}>Select all</Btn></div>}
      <div className="mt-4 mb-1.5 text-[13px] font-semibold text-[var(--crm-text)]">Other money in this deposit</div>
      <SplitEditor lines={dp.lines} onChange={(lines) => setDp({ ...dp, lines })} />
      <Field label="Memo" className="mt-3"><Input value={dp.memo ?? ""} onValue={(v) => setDp({ ...dp, memo: v })} /></Field>
    </Modal>
  );
}

const SUBS: [string, string, string][] = [
  ["bank", "asset", "Bank account"], ["undeposited", "asset", "Undeposited funds"], ["current_asset", "asset", "Other current asset"], ["fixed_asset", "asset", "Equipment or vehicle"], ["other_asset", "asset", "Other asset"],
  ["card", "liability", "Credit card"], ["current_liability", "liability", "Other current liability"], ["long_term_liability", "liability", "Loan"],
  ["equity", "equity", "Owner's equity"], ["income", "income", "Income"], ["other_income", "income", "Other income"],
  ["cogs", "expense", "Cost of jobs"], ["expense", "expense", "Expense"], ["other_expense", "expense", "Other expense"],
];
export const SUB_LABEL: Record<string, string> = { ...Object.fromEntries(SUBS.map(([id, , l]) => [id, l])), ar: "Accounts receivable", ap: "Accounts payable", sales_tax: "Sales tax", retained: "Retained earnings", opening: "Opening balance" };

export function AccountForm({ open, onClose, initial, onSaved }: { open: boolean; onClose: () => void; initial?: any; onSaved: () => void }) {
  const { boot, reload } = useBoot();
  const [a, setA] = useState<any>(initial ?? { sub: "expense", type: "expense" });
  useEffect(() => { if (open) setA(initial ?? { sub: "expense", type: "expense" }); }, [open, initial]);
  if (!boot) return null;
  const sys = !!a.system;
  return (
    <Modal open={open} onClose={onClose} title={a.id ? "Edit account" : "New account"} footer={<>
      {a.id && !sys && <Btn kind="danger" onClick={async () => { if (confirm("Delete this account? Accounts that are used can only be turned off.") && (await run(() => delRec("accounts", a.id), "Deleted"))) { await reload(); onSaved(); onClose(); } }}>Delete</Btn>}
      <span className="flex-1" /><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={async () => { if (!a.name?.trim()) return alert("Add a name."); if (await run(() => saveRec("accounts", a), "Account saved")) { await reload(); onSaved(); onClose(); } }}>Save</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name" className="sm:col-span-2"><Input value={a.name ?? ""} onValue={(v) => setA({ ...a, name: v })} /></Field>
        <Field label="Kind">{sys ? <div className="py-2 text-[14px] text-[var(--crm-text)]">{SUB_LABEL[a.sub] ?? a.sub} (built in)</div> : <Select value={a.sub} onValue={(v) => setA({ ...a, sub: v, type: SUBS.find((s) => s[0] === v)?.[1] })} options={SUBS.map(([id, t, label]) => ({ id, label, group: { asset: "Assets", liability: "Liabilities", equity: "Equity", income: "Income", expense: "Expenses" }[t] }))} />}</Field>
        <Field label="Number (optional)"><Input value={a.code ?? ""} onValue={(v) => setA({ ...a, code: v })} /></Field>
        <Field label="Sub-account of"><Select value={a.parentId} onValue={(v) => setA({ ...a, parentId: v || undefined })} options={accountOptions(boot.accounts, (x) => x.type === a.type && x.id !== a.id)} placeholder="None" /></Field>
        <Field label="Tax form line"><Input value={a.taxLine ?? ""} onValue={(v) => setA({ ...a, taxLine: v })} placeholder="e.g. Schedule C line 22" /></Field>
        {(a.type === "asset" || a.type === "liability") && !sys && <>
          <Field label="Opening balance"><NumInput value={a.openingBalance ?? ""} onValue={(v) => setA({ ...a, openingBalance: v || undefined })} /></Field>
          <Field label="As of"><Input type="date" value={a.openingDate ?? ""} onValue={(v) => setA({ ...a, openingDate: v })} /></Field>
        </>}
        <Field label="Description" className="sm:col-span-2"><Input value={a.description ?? ""} onValue={(v) => setA({ ...a, description: v })} /></Field>
        {a.id && !sys && <Toggle checked={a.active !== false} onChange={(v) => setA({ ...a, active: v })} label="Active" />}
      </div>
    </Modal>
  );
}
