"use client";

import Link from "next/link";
import { Btn, Card, doAct, fmt$, fmtDate, fmtWhen, Loading, PageHead, run, Stat, timeRange, useBoot, useView, Avatar } from "@/components/crm/ui";
import { CheckCircle2, Circle } from "lucide-react";

export default function CrmHome() {
  const { boot, reload: reloadBoot } = useBoot();
  const { data: d, reload } = useView<any>("home");
  if (!d) return <Loading />;
  const w = d.workflow;
  const hour = new Date().getHours();
  const empty = d.counts.clients === 0;
  return (
    <div>
      <PageHead title={`Good ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, ${boot?.me.name.split(" ")[0] ?? ""}`} sub={new Date(d.today + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" })} />

      {empty && (
        <Card className="mb-5" title="Get started">
          <p className="text-[14px] text-slate-600">Add your first client, or bring everything over from Jobber in one step. You can also try it with made-up sample data first.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn kind="primary" href="/crm/clients/new">Add a client</Btn>
            {boot?.me.owner && <Btn href="/crm/settings?tab=import">Import from Jobber or a spreadsheet</Btn>}
            {boot?.me.owner && <Btn onClick={async () => { await run(() => doAct("sample.load"), "Sample data loaded"); await reloadBoot(); reload(); }}>Load sample data</Btn>}
          </div>
        </Card>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Flow title="Requests" href="/crm/requests" rows={[["New", w.requests.new, "/crm/requests?f=new"], ["Assessments booked", w.requests.assessments, "/crm/requests?f=assessment"], ["Overdue", w.requests.overdue, "/crm/requests?f=overdue", "red"]]} />
        <Flow title="Quotes" href="/crm/quotes" rows={[["Approved", w.quotes.approved, "/crm/quotes?f=approved", undefined, fmt$(w.quotes.approvedValue, false)], ["Awaiting response", w.quotes.sent, "/crm/quotes?f=sent", undefined, fmt$(w.quotes.sentValue, false)], ["Changes requested", w.quotes.changes, "/crm/quotes?f=changes", "amber"], ["Drafts", w.quotes.draft, "/crm/quotes?f=draft"]]} />
        <Flow title="Jobs" href="/crm/jobs" rows={[["Today", w.jobs.today, "/crm/jobs?f=today"], ["Requires invoicing", w.jobs.toInvoice, "/crm/jobs?f=requires_invoicing", "amber", fmt$(w.jobs.toInvoiceValue, false)], ["Action required", w.jobs.action, "/crm/jobs?f=action_required", "amber"], ["Late", w.jobs.late, "/crm/jobs?f=late", "red"], ["Unscheduled", w.jobs.unscheduled, "/crm/jobs?f=unscheduled"]]} />
        <Flow title="Invoices" href="/crm/invoices" rows={[["Awaiting payment", w.invoices.awaiting, "/crm/invoices?f=awaiting"], ["Past due", w.invoices.pastDue, "/crm/invoices?f=past_due", "red", fmt$(w.invoices.pastDueValue, false)], ["Drafts", w.invoices.draft, "/crm/invoices?f=draft"]]} foot={`${fmt$(w.invoices.owed, false)} owed to you`} />
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-3">
        <Stat label="Collected this month" value={fmt$(d.money.collectedMonth, false)} href="/crm/payments" tone="green" />
        <Stat label="Invoiced this month" value={fmt$(d.money.invoicedMonth, false)} href="/crm/invoices" />
        <Stat label="Booked, not invoiced" value={fmt$(d.money.upcoming, false)} sub="Active jobs still to bill" href="/crm/reports?r=projected" />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Card title={`Today's visits (${d.visitsToday.length})`} actions={<Btn small href="/crm/schedule">Schedule</Btn>} className="lg:col-span-2" pad={false}>
          {!d.visitsToday.length ? <div className="p-6 text-center text-[14px] text-slate-500">Nothing on the schedule today.</div> : (
            <ul className="divide-y divide-slate-100">
              {d.visitsToday.map((v: any) => (
                <li key={v.id} className="flex items-center gap-3 px-4 py-3">
                  <button title={v.completedAt ? "Mark not done" : "Mark done"} onClick={async () => { await run(() => doAct("visit.complete", { id: v.id, undo: !!v.completedAt })); reload(); }}>
                    {v.completedAt ? <CheckCircle2 className="text-emerald-600" size={22} /> : <Circle className="text-slate-300" size={22} />}
                  </button>
                  <Link href={v.jobId ? `/crm/jobs/${v.jobId}` : "/crm/schedule"} className="min-w-0 flex-1">
                    <div className={`truncate text-[14px] font-semibold ${v.completedAt ? "text-slate-400 line-through" : "text-slate-800"}`}>{v.clientName} · {v.title}</div>
                    <div className="text-[12.5px] text-slate-500">{timeRange(v.startTime, v.endTime)}</div>
                  </Link>
                  <span className="flex -space-x-1.5">{v.assignees.map((id: string) => <Avatar key={id} m={boot?.members.find((m) => m.id === id)} />)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Needs a nudge" pad={false}>
          {!d.followQuotes.length && !d.chaseInvoices.length ? <div className="p-6 text-center text-[14px] text-slate-500">All caught up.</div> : (
            <ul className="divide-y divide-slate-100">
              {d.chaseInvoices.map((i: any) => (
                <li key={i.id}><Link href={`/crm/invoices/${i.id}`} className="block px-4 py-2.5 hover:bg-slate-50"><div className="text-[14px] font-semibold text-rose-700">Invoice #{i.num} past due · {fmt$(i.balance)}</div><div className="text-[12.5px] text-slate-500">{i.clientName} · due {fmtDate(i.dueDate)}</div></Link></li>
              ))}
              {d.followQuotes.map((q: any) => (
                <li key={q.id}><Link href={`/crm/quotes/${q.id}`} className="block px-4 py-2.5 hover:bg-slate-50"><div className="text-[14px] font-semibold text-slate-800">Follow up quote #{q.num} · {fmt$(q.total)}</div><div className="text-[12.5px] text-slate-500">{q.clientName} · sent {fmtWhen(q.sentAt)}</div></Link></li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Recent activity" className="mt-5">
        {!d.activity.length ? <div className="text-[14px] text-slate-500">Nothing yet.</div> : (
          <ul className="space-y-2">
            {d.activity.map((a: any) => (
              <li key={a.id} className="flex items-baseline justify-between gap-3 text-[13.5px]">
                <Link href={a.ref && a.ref.col !== "payments" ? `/crm/${a.ref.col}/${a.ref.id}` : a.clientId ? `/crm/clients/${a.clientId}` : "#"} className="text-slate-700 hover:underline">{a.text}</Link>
                <span className="shrink-0 text-[12px] text-slate-400">{fmtWhen(a.at)}{a.who ? ` · ${a.who}` : ""}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

function Flow({ title, href, rows, foot }: { title: string; href: string; rows: [string, number, string, string?, string?][]; foot?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white">
      <Link href={href} className="block border-b border-slate-100 px-4 py-2.5 text-[15px] font-bold text-slate-800 hover:underline">{title}</Link>
      <ul className="py-1">
        {rows.map(([label, n, h, tone, extra]) => (
          <li key={label}>
            <Link href={h} className="flex items-center justify-between px-4 py-1.5 text-[14px] hover:bg-slate-50">
              <span className="text-slate-600">{label}{extra && n ? <span className="ml-1.5 text-[12px] text-slate-400">{extra}</span> : null}</span>
              <span className={`font-bold tabular-nums ${n && tone === "red" ? "text-rose-600" : n && tone === "amber" ? "text-amber-600" : "text-slate-900"}`}>{n}</span>
            </Link>
          </li>
        ))}
      </ul>
      {foot && <div className="border-t border-slate-100 px-4 py-2 text-[12.5px] font-semibold text-slate-500">{foot}</div>}
    </div>
  );
}
