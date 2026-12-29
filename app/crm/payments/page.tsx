"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Btn, delRec, doAct, fmt$, fmtDate, Loading, Menu, Pill, run, SearchBox, Table, Tabs, useBoot, useView } from "@/components/crm/ui";
import { DATE_OPTS, downloadCsv, FigureCard, FilterPill, inDate, ListBar, ListHead, METHOD_LABEL } from "@/components/crm/jb";

const STATUS_TONE: Record<string, [string, string]> = { succeeded: ["green", "Succeeded"], pending: ["amber", "Pending"], refunded: ["gray", "Refunded"], failed: ["red", "Failed"] };

export default function PaymentsPage() {
  const { boot } = useBoot();
  const { data, reload } = useView<any>("payments");
  const sp = useSearchParams();
  const router = useRouter();
  const [tab, setTab] = useState(sp.get("tab") === "payouts" ? "payouts" : "overview");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("all");
  const [method, setMethod] = useState("all");
  const [date, setDate] = useState("all");
  const [stripe, setStripe] = useState<any>(null);
  useEffect(() => { if (sp.get("new")) router.replace("/crm/payments/collect"); }, [sp, router]);
  useEffect(() => {
    doAct("stripe.status").then((s) => { setStripe(s); if (s.connected) doAct("stripe.sync").then((r) => { if (!r.skipped) reload(); }).catch(() => {}); }).catch(() => setStripe({ connected: false }));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const today = boot?.today ?? "";
  const rows = useMemo(() => (data?.rows ?? []).filter((p: any) => {
    const st = p.amount < 0 ? "refund" : p.status || "succeeded";
    return (status === "all" || st === status || (status === "refunded" && st === "refund")) && (method === "all" || p.method === method) && inDate(date, p.date, today)
      && (!q || `${p.clientName} ${p.reference ?? ""} ${p.invoiceNum ?? ""} ${p.num}`.toLowerCase().includes(q.toLowerCase()));
  }), [data, q, status, method, date, today]);
  if (!data || !boot) return <Loading />;
  const o = data.overview;
  const sync = async () => { const r: any = await run(() => doAct("stripe.sync", { force: true }), "Up to date with Stripe"); if (r) { setStripe(await doAct("stripe.status")); reload(); } };
  const bal = stripe?.lastSync?.balance;
  return (
    <div>
      <ListHead title="Payments" actions={<>
        {boot.me.owner && <Btn href="/crm/settings?tab=payments">Settings</Btn>}
        {stripe?.connected && <Btn onClick={sync}><RefreshCw size={15} /> Sync with Stripe</Btn>}
        <Btn kind="primary" href="/crm/payments/collect">Collect Payment</Btn>
      </>} />
      {stripe && !stripe.connected && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#C9D6EA] bg-[#EEF3FA] px-4 py-3 text-[14px] text-[#0B1F3D]">
          <span><b>Get paid online.</b> Connect Stripe to charge cards and bank accounts from quotes, invoices and the client hub, with payouts to your bank.</span>
          {boot.me.owner && <Btn small kind="primary" href="/crm/settings?tab=payments">Connect Stripe</Btn>}
        </div>
      )}
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "overview", label: "Overview" }, { id: "payouts", label: "Payouts" }]} />
      {tab === "overview" ? (
        <>
          <div className="mb-7 grid gap-3 md:grid-cols-3">
            <FigureCard title="Upcoming payouts" sub={stripe?.connected ? "On the way to your bank" : "Online payments not paid out"} value={fmt$(bal ? bal.pending + bal.available : o.upcoming)} note={stripe?.connected ? `Usually arrives in 2 business days (card) or 4 (bank)${o.upcomingCount ? ` · ${o.upcomingCount} payment${o.upcomingCount === 1 ? "" : "s"}` : ""}` : undefined} />
            <FigureCard title="Invoice payment time" sub="Past 12 months" value={o.avgDays == null ? "–" : `${o.avgDays} days`} note={`From issue to paid in full, ${o.paidCount} invoice${o.paidCount === 1 ? "" : "s"}`} />
            <FigureCard title="Invoices paid on time" sub="Past 12 months" value={o.onTimePct == null ? "–" : `${o.onTimePct}%`} note={o.feesMonth ? `Processing fees this month ${fmt$(o.feesMonth)}` : undefined} />
          </div>
          <ListBar title="All payments" count={rows.length}
            filters={<>
              <FilterPill label="Status" value={status} onChange={setStatus} options={[{ id: "all", label: "All" }, { id: "succeeded", label: "Succeeded" }, { id: "pending", label: "Pending" }, { id: "refunded", label: "Refunded" }, { id: "failed", label: "Failed" }]} />
              <FilterPill label="Method" value={method} onChange={setMethod} options={[{ id: "all", label: "All" }, ...Object.entries(METHOD_LABEL).map(([id, label]) => ({ id, label }))]} />
              <FilterPill label="Date" value={date} onChange={setDate} options={DATE_OPTS} />
              <button className="crm-link text-[14px]" onClick={() => downloadCsv("payments.csv", [["Payment", "Client", "Date", "Status", "Method", "Reference", "Invoice", "Amount", "Tip", "Fee", "Payout date"], ...rows.map((p: any) => [p.num, p.clientName, p.date, p.status || "succeeded", METHOD_LABEL[p.method] || p.method, p.reference, p.invoiceNum, p.amount, p.tip, p.fee, p.stripe?.payoutDate])])}>Export CSV</button>
            </>}
            search={<SearchBox value={q} onChange={setQ} placeholder="Search payments…" />} />
          <div className="rounded-lg border border-[var(--crm-line)]">
            <Table rows={rows} empty="No payments match." initialSort={{ key: "date", dir: -1 }} columns={[
              { key: "clientName", label: "Client", render: (p: any) => <div><Link href={`/crm/clients/${p.clientId}`} className="font-semibold text-[var(--crm-ink)] hover:underline">{p.clientName}</Link>
                <div className="text-[13px]">{p.invoiceId ? <Link className="crm-link" href={`/crm/invoices/${p.invoiceId}`}>Invoice #{p.invoiceNum}</Link> : p.quoteId ? <Link className="crm-link" href={`/crm/quotes/${p.quoteId}`}>Quote #{p.quoteNum} deposit</Link> : <span className="text-[var(--crm-muted)]">On account</span>}</div></div> },
              { key: "date", label: "Payment date", render: (p: any) => fmtDate(p.date) },
              { key: "status", label: "Payment status", render: (p: any) => { if (p.amount < 0) return <Pill tone="gray">Refund</Pill>; const [tone, label] = STATUS_TONE[p.status || "succeeded"]; return <Pill tone={tone}>{label}</Pill>; } },
              { key: "method", label: "Method", hideSm: true, render: (p: any) => <div><div>{METHOD_LABEL[p.method] || p.method}</div>{p.reference && <div className="text-[12px] text-[var(--crm-muted)]">{p.reference}</div>}</div> },
              { key: "payout", label: "Payout date", hideSm: true, render: (p: any) => p.stripe ? (p.stripe.payoutDate ? fmtDate(p.stripe.payoutDate) : p.status === "failed" ? "" : <span className="text-[var(--crm-muted)]">Upcoming</span>) : <span className="text-[var(--crm-muted)]">–</span> },
              { key: "amount", label: "Amount", align: "right", sort: (p: any) => p.amount, render: (p: any) => <div><div className={p.amount < 0 ? "text-rose-600" : ""}>{fmt$(p.amount)}</div>{p.tip ? <div className="text-[12px] text-[var(--crm-muted)]">+ {fmt$(p.tip)} tip</div> : null}{p.fee ? <div className="text-[12px] text-[var(--crm-muted)]">fee {fmt$(p.fee)}</div> : null}</div> },
              { key: "x", label: "", render: (p: any) => p.amount > 0 && p.status !== "refunded" && p.status !== "failed" && <Menu label="" items={[
                boot.me.owner && { label: p.stripe ? "Refund to the client's card or bank" : "Record a refund", onClick: async () => { const amt = prompt("Refund how much?", String(p.amount)); if (amt && confirm(p.stripe ? `Send ${fmt$(Number(amt))} back to the client through Stripe? This can't be undone.` : `Record a ${fmt$(Number(amt))} refund?`)) { await run(() => doAct(p.stripe ? "stripe.refund" : "payment.refund", { id: p.id, amount: Number(amt) }), "Refund done"); reload(); } } },
                !p.stripe && { label: "Delete payment", danger: true, onClick: async () => { if (confirm("Delete this payment?")) { await run(() => delRec("payments", p.id), "Deleted"); reload(); } } },
              ]} /> },
            ]} />
          </div>
        </>
      ) : (
        <>
          <div className="mb-7 grid gap-3 md:grid-cols-3">
            <FigureCard title="Upcoming" sub="Not paid out yet" value={fmt$(bal ? bal.pending + bal.available : o.upcoming)} note={bal ? `${fmt$(bal.available)} ready now${bal.instant ? ` · ${fmt$(bal.instant)} can go out instantly` : ""}` : undefined} />
            <FigureCard title="Deposited" sub="This week" value={fmt$(o.depositedWeek)} />
            <FigureCard title="Deposited" sub="This month" value={fmt$(o.depositedMonth)} />
          </div>
          {stripe?.connected && <p className="mb-3 text-[14px] text-[var(--crm-text)]">Payouts go to {stripe.bank || "your bank account in Stripe"}{stripe.payoutSchedule ? `, ${stripe.payoutSchedule}${stripe.payoutDelay ? ` (${stripe.payoutDelay} day delay)` : ""}` : ""}. Instant payouts are made in your Stripe dashboard.</p>}
          <ListBar title="All payouts" count={data.payouts.length} filters={<button className="crm-link text-[14px]" onClick={() => downloadCsv("payouts.csv", [["Date", "Payout", "Type", "Status", "Amount"], ...data.payouts.map((x: any) => [x.arrival, x.id, x.method, x.status, x.amount])])}>Export CSV</button>} />
          <div className="rounded-lg border border-[var(--crm-line)]">
            <Table rows={data.payouts} empty={stripe?.connected ? "No payouts yet." : "Payouts show here once Stripe is connected."} columns={[
              { key: "arrival", label: "Date", render: (x: any) => <div><div className="font-semibold">{fmtDate(x.arrival, true)}</div><div className="text-[12px] text-[var(--crm-muted)]">{x.id}</div></div> },
              { key: "method", label: "Type", render: (x: any) => (x.method === "instant" ? "Instant" : "Standard") },
              { key: "status", label: "Status", render: (x: any) => <Pill tone={x.status === "paid" ? "green" : x.status === "failed" || x.status === "canceled" ? "red" : "amber"}>{x.status === "in_transit" ? "In transit" : x.status[0].toUpperCase() + x.status.slice(1)}</Pill> },
              { key: "count", label: "Payments", hideSm: true, render: (x: any) => data.rows.filter((p: any) => p.stripe?.payout === x.id).length || "" },
              { key: "amount", label: "Amount", align: "right", render: (x: any) => fmt$(x.amount) },
            ]} />
          </div>
        </>
      )}
    </div>
  );
}
