"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Lock } from "lucide-react";
import { Btn, call, doAct, fmt$, fmtDate, Input, inputCls, Loading, NumInput, run, StatusPill, Textarea, useBoot, view } from "@/components/crm/ui";
import { ClientPicker } from "@/components/crm/editors";
import { Float, FormPage, METHOD_LABEL, SubHead } from "@/components/crm/jb";

/* Collect a payment: charge a card or bank account through Stripe (on Stripe's own page), or write down a payment
   taken another way, spread across the client's open invoices. */
export default function CollectPayment() {
  const sp = useSearchParams();
  const router = useRouter();
  const { boot } = useBoot();
  const [clientId, setClientId] = useState(sp.get("client") || "");
  const [cd, setCd] = useState<any>(null);
  const [quote, setQuote] = useState<any>(null);
  const [stripe, setStripe] = useState<any>(null);
  const [method, setMethod] = useState("");
  const [amounts, setAmounts] = useState<Record<string, number | "">>({});
  const [onAccount, setOnAccount] = useState<number | "">("");
  const [p, setP] = useState<any>({});
  const quoteId = sp.get("quote") || "";
  const onlyInvoice = sp.get("invoice") || "";
  useEffect(() => { doAct("stripe.status").then(setStripe).catch(() => setStripe({ connected: false })); }, []);
  useEffect(() => { if (boot) setP({ date: boot.today, depositTo: boot.settings.depositAccountId || "acc_undeposited" }); }, [boot]);
  useEffect(() => {
    if (!clientId) { setCd(null); return; }
    view("client", { id: clientId }).then((d) => {
      setCd(d);
      const open = d.invoices.filter((i: any) => ["awaiting", "past_due", "draft"].includes(i.view.key) && i.balance > 0 && (!onlyInvoice || i.id === onlyInvoice) && (i.view.key !== "draft" || i.id === onlyInvoice));
      setAmounts(Object.fromEntries(open.map((i: any) => [i.id, quoteId ? "" : i.balance])));
    }).catch(() => {});
    if (quoteId) view("quote", { id: quoteId }).then((q) => { setQuote(q); const paid = q.deposits.filter((x: any) => x.status !== "failed").reduce((a: number, x: any) => a + x.amount, 0); setOnAccount(Math.max(0, Math.round((q.totals.deposit - paid) * 100) / 100) || ""); }).catch(() => {});
  }, [clientId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (stripe && !method) setMethod(stripe.connected ? "stripe:card" : "card"); }, [stripe, method]);
  const invoices = useMemo(() => (cd?.invoices ?? []).filter((i: any) => i.id in amounts), [cd, amounts]);
  if (!boot || !stripe) return <Loading />;
  const total = Math.round((Object.values(amounts).reduce<number>((a, v) => a + (Number(v) || 0), 0) + (Number(onAccount) || 0)) * 100) / 100;
  const online = method.startsWith("stripe:");
  const tip = Number(p.tip) || 0;
  const name = cd?.client?.name;
  const submit = async () => {
    if (total <= 0) { await run(async () => { throw new Error("Enter an amount to collect."); }); return; }
    if (online) {
      const ids = invoices.filter((i: any) => Number(amounts[i.id]) > 0).map((i: any) => i.id);
      const r: any = await run(() => doAct("stripe.checkout", { clientId, invoiceIds: ids, quoteId: quoteId || undefined, amount: total, tip, method: method === "stripe:ach" ? "ach" : "card", back: quoteId ? `/crm/quotes/${quoteId}` : ids.length === 1 ? `/crm/invoices/${ids[0]}` : `/crm/clients/${clientId}` }));
      if (r?.url) window.location.href = r.url;
      return;
    }
    const lines = invoices.map((i: any) => ({ invoiceId: i.id, amount: Number(amounts[i.id]) || 0 })).filter((l: any) => l.amount > 0);
    const extra = Number(onAccount) || 0;
    const body = { clientId, method, date: p.date, reference: p.reference, notes: p.notes, depositTo: p.depositTo, tip: tip || undefined };
    let ok: any;
    if (quoteId && extra > 0 && !lines.length) ok = await run(() => doAct("payment.record", { ...body, quoteId, jobId: quote?.rec?.jobId, amount: extra }), "Payment saved");
    else ok = await run(() => doAct("payment.collect", { ...body, lines, unapplied: extra }), "Payment saved");
    if (ok) router.push(quoteId ? `/crm/quotes/${quoteId}` : lines.length === 1 ? `/crm/invoices/${lines[0].invoiceId}` : `/crm/clients/${clientId}`);
  };
  const banks = (boot.accounts ?? []).filter((a) => ["bank", "undeposited"].includes(a.sub));
  return (
    <FormPage kind="payment" title={name ? `New Payment from ${name}` : "New Payment"}
      footer={<>
        <Btn onClick={() => router.back()}>Cancel</Btn>
        <Btn kind="primary" onClick={submit} disabled={!clientId}>{online ? <><Lock size={14} /> Charge {fmt$(total + tip)}</> : `Save Payment ${fmt$(total + tip)}`}</Btn>
      </>}>
      {!clientId ? (
        <div className="max-w-md"><div className="mb-1.5 text-[13px] font-bold text-[var(--crm-text)]">Client</div><ClientPicker value={clientId} onChange={(c) => setClientId(c?.id || "")} /></div>
      ) : !cd ? <Loading /> : (
        <div className="grid gap-8 lg:grid-cols-[1fr_380px]">
          <div className="min-w-0">
            <div className="crm-display text-[40px] font-extrabold text-[var(--crm-ink)]">{fmt$(total + tip)}</div>
            <div className="mb-5 text-[14px] text-[var(--crm-muted)]">Account balance {fmt$(cd.balance)}</div>
            <SubHead>{quoteId ? "Deposit" : "Outstanding invoices"}</SubHead>
            {quoteId && quote && (
              <div className="mb-3 flex items-center justify-between gap-3 rounded-lg border border-[var(--crm-line)] px-4 py-3 text-[14px]">
                <div><div className="font-bold">Deposit for quote #{quote.rec.num}</div><div className="text-[var(--crm-muted)]">Required {fmt$(quote.totals.deposit)}</div></div>
                <NumInput className="!w-32" value={onAccount} onValue={setOnAccount} />
              </div>
            )}
            {!quoteId && (!invoices.length ? <div className="rounded-lg border border-dashed border-[#CFD3DA] p-4 text-[14px] text-[var(--crm-muted)]">No open invoices. The payment goes on the account as a credit.</div> : (
              <div className="overflow-x-auto rounded-lg border border-[var(--crm-line)]">
                <table className="w-full text-[14px]">
                  <thead><tr className="border-b border-[var(--crm-line)] bg-[#F7F7F4] text-left text-[13px] text-[var(--crm-text)]"><th className="w-8 px-3 py-2" /><th className="px-3 py-2 font-semibold">Invoice</th><th className="px-3 py-2 font-semibold">Due date</th><th className="px-3 py-2 font-semibold">Status</th><th className="px-3 py-2 text-right font-semibold">Balance</th><th className="px-3 py-2 text-right font-semibold">Enter payment</th></tr></thead>
                  <tbody>{invoices.map((i: any) => (
                    <tr key={i.id} className="border-b border-[var(--crm-line)] last:border-0">
                      <td className="px-3 py-2"><input type="checkbox" aria-label={`Pay invoice ${i.num}`} checked={Number(amounts[i.id]) > 0} onChange={(e) => setAmounts({ ...amounts, [i.id]: e.target.checked ? i.balance : "" })} /></td>
                      <td className="px-3 py-2 font-semibold">#{i.num} <span className="font-normal text-[var(--crm-muted)]">{i.subject}</span></td>
                      <td className="px-3 py-2 text-[var(--crm-text)]">{fmtDate(i.dueDate)}</td>
                      <td className="px-3 py-2"><StatusPill v={i.view} /></td>
                      <td className="px-3 py-2 text-right tabular-nums">{fmt$(i.balance)}</td>
                      <td className="px-3 py-2 text-right"><NumInput className="!w-28" value={amounts[i.id]} onValue={(v) => setAmounts({ ...amounts, [i.id]: v })} /></td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ))}
            {!quoteId && <div className="mt-3 flex items-center justify-between gap-3 text-[14px]"><span className="text-[var(--crm-text)]">Payment on the account (not on an invoice)</span><NumInput className="!w-32" value={onAccount} onValue={setOnAccount} /></div>}
          </div>
          <div className="space-y-3">
            <Float label="Payment method">
              <select className={inputCls} value={method} onChange={(e) => setMethod(e.target.value)}>
                <optgroup label="Collect a payment with Stripe">
                  <option value="stripe:card" disabled={!stripe.connected}>Credit/debit card{stripe.connected ? "" : " (connect Stripe first)"}</option>
                  <option value="stripe:ach" disabled={!stripe.connected}>Bank payment (ACH){stripe.connected ? "" : " (connect Stripe first)"}</option>
                </optgroup>
                <optgroup label="Create a payment record">
                  {["cash", "check", "card", "bank", "zelle", "venmo", "cashapp", "paypal", "other"].map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}{m === "card" ? " (taken elsewhere)" : ""}</option>)}
                </optgroup>
              </select>
            </Float>
            {online ? (
              <div className="rounded-lg bg-[#F2F2EE] p-3 text-[13px] text-[var(--crm-text)]">
                {method === "stripe:ach" ? "Stripe's page asks for the client's bank login or account number. Bank payments take a few days to clear and show as Pending until then." : "Stripe's secure page opens next. Type the card the client reads to you (or hand them your device). The card number never touches this app."}
                {stripe.mode === "test" && <div className="mt-1 font-semibold text-amber-700">Stripe is in test mode: no real money moves.</div>}
              </div>
            ) : !stripe.connected && boot.me.owner ? <a href="/crm/settings?tab=payments" className="crm-link block text-[13px]">Connect Stripe to charge cards and bank accounts</a> : null}
            {!online && <Float label="Transaction date"><input type="date" className={inputCls} value={p.date ?? ""} onChange={(e) => setP({ ...p, date: e.target.value })} /></Float>}
            {!online && <Float label={method === "check" ? "Check number" : "Reference"}><Input value={p.reference ?? ""} onValue={(v) => setP({ ...p, reference: v })} /></Float>}
            {boot.settings.payments.tips && <Float label="Tip"><input type="number" step="0.01" className={inputCls} value={p.tip ?? ""} onChange={(e) => setP({ ...p, tip: e.target.value })} /></Float>}
            {!online && boot.me.owner && banks.length > 0 && <Float label="Deposit to"><select className={inputCls} value={p.depositTo} onChange={(e) => setP({ ...p, depositTo: e.target.value })}>{banks.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Float>}
            {!online && <Textarea rows={2} placeholder="Details (optional)" value={p.notes ?? ""} onValue={(v) => setP({ ...p, notes: v })} />}
          </div>
        </div>
      )}
    </FormPage>
  );
}
