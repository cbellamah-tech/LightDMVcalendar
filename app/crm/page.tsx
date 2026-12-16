"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2, ChevronRight, Circle } from "lucide-react";
import { Avatar, Btn, doAct, fmt$, fmtDate, Loading, run, timeRange, useBoot, useView } from "@/components/crm/ui";
import { KIND, KindIcon, Trend } from "@/components/crm/jb";

export default function CrmHome() {
  const { boot, reload: reloadBoot } = useBoot();
  const { data: d, reload } = useView<any>("home");
  const [by, setBy] = useState<"visit" | "employee">("visit");
  const [more, setMore] = useState(false);
  if (!d) return <Loading />;
  const w = d.workflow;
  const hour = new Date().getHours();
  const empty = d.counts.clients === 0;
  const a = d.appointments;
  const p = d.performance;
  const groups: [string, string, any[]][] = [
    ["overdue", "Overdue", a.rows.filter((r: any) => r.group === "overdue")],
    ["active", "Active", a.rows.filter((r: any) => r.group === "active")],
    ["remaining", "Remaining", a.rows.filter((r: any) => r.group === "remaining")],
    ["completed", "Completed", a.rows.filter((r: any) => r.group === "completed")],
  ];
  const toggle = async (v: any) => { await run(() => doAct("visit.complete", { id: v.id, undo: !!v.completedAt })); reload(); };
  const members = boot?.members ?? [];
  return (
    <div>
      <div className="mb-6">
        <div className="text-[14px] font-semibold text-slate-500">{new Date(d.today + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" })}</div>
        <h1 className="text-[28px] font-black leading-[1.08] sm:text-[36px]">Good {hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, {boot?.me.name.split(" ")[0] ?? ""}</h1>
      </div>

      {empty && (
        <div className="mb-6 rounded-lg border border-[var(--crm-line)] bg-[#F7F7F4] p-5">
          <div className="text-[17px] font-extrabold text-[var(--crm-ink)]">Get started</div>
          <p className="mt-1 text-[14px] text-slate-600">Add your first client, or bring everything over from Jobber in one step. You can also try it with made-up sample data first.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn kind="primary" href="/crm/clients/new">Add a client</Btn>
            {boot?.me.owner && <Btn href="/crm/settings?tab=import">Import from Jobber or a spreadsheet</Btn>}
            {boot?.me.owner && <Btn onClick={async () => { await run(() => doAct("sample.load"), "Sample data loaded"); await reloadBoot(); reload(); }}>Load sample data</Btn>}
          </div>
        </div>
      )}

      <div className="grid gap-7 xl:grid-cols-[1fr_330px]">
        <div className="min-w-0">
          <h2 className="mb-3 text-[20px] font-bold">Workflow</h2>
          <div className="grid gap-px overflow-hidden rounded-lg border border-[var(--crm-line)] bg-[var(--crm-line)] grid-cols-2 lg:grid-cols-4">
            <Flow kind="request" href="/crm/requests" count={w.requests.new + w.requests.assessments} label="New" rows={[["Assessments booked", w.requests.assessments, "/crm/requests?f=assessment"], ["Overdue", w.requests.overdue, "/crm/requests?f=overdue"]]} big={w.requests.new} bigHref="/crm/requests?f=new" />
            <Flow kind="quote" href="/crm/quotes" count={w.quotes.approved} label="Approved" value={fmt$(w.quotes.approvedValue, false)} bigHref="/crm/quotes?f=approved" big={w.quotes.approved}
              rows={[["Draft", w.quotes.draft, "/crm/quotes?f=draft"], ["Awaiting response", w.quotes.sent, "/crm/quotes?f=sent", fmt$(w.quotes.sentValue, false)], ["Changes requested", w.quotes.changes, "/crm/quotes?f=changes"]]} />
            <Flow kind="job" href="/crm/jobs" count={w.jobs.toInvoice} label="Requires invoicing" value={fmt$(w.jobs.toInvoiceValue, false)} bigHref="/crm/jobs?f=requires_invoicing" big={w.jobs.toInvoice}
              rows={[["Active", w.jobs.today + w.jobs.late, "/crm/jobs?f=active"], ["Action required", w.jobs.action, "/crm/jobs?f=action_required"], ["Unscheduled", w.jobs.unscheduled, "/crm/jobs?f=unscheduled"]]} />
            <Flow kind="invoice" href="/crm/invoices" count={w.invoices.awaiting + w.invoices.pastDue} label="Awaiting payment" value={fmt$(w.invoices.owed, false)} bigHref="/crm/invoices?f=awaiting" big={w.invoices.awaiting + w.invoices.pastDue}
              rows={[["Draft", w.invoices.draft, "/crm/invoices?f=draft"], ["Past due", w.invoices.pastDue, "/crm/invoices?f=past_due", fmt$(w.invoices.pastDueValue, false)]]} />
          </div>

          <h2 className="mb-3 mt-9 text-[20px] font-bold">Today&apos;s appointments</h2>
          <div className="rounded-lg border border-[var(--crm-line)] bg-white p-4 sm:p-6">
            <div className="flex flex-wrap items-start gap-x-10 gap-y-3">
              {(() => { const g = (k: string) => (a.rows as any[]).filter((r) => r.group === k).reduce((n, r) => n + (r.value || 0), 0); return [["Total", a.totalValue ?? 0, a.total], ["Active", g("active"), a.active], ["Completed", g("completed"), a.completed], ["Overdue", g("overdue"), a.overdue], ["Remaining", a.remainingValue, null]] as [string, number, number | null][]; })().map(([k, v, n], i) => (
                <div key={k} title={n != null ? `${n} visit${n === 1 ? "" : "s"}` : undefined} className={i === 0 ? "min-w-[140px]" : ""}><div className="text-[12px] text-[var(--crm-muted)]">{k}</div><div className={`font-bold leading-tight text-[var(--crm-ink)] ${i === 0 ? "text-[36px]" : "text-[20px]"}`}>{fmt$(v, false)}</div></div>
              ))}
              <div className="ml-auto"><Btn small href="/crm/schedule">View Schedule</Btn></div>
            </div>
            <div className="mt-4 inline-flex rounded-lg bg-[#EEECE7] p-0.5">
              {(["visit", "employee"] as const).map((k) => <button key={k} onClick={() => setBy(k)} className={`h-8 w-[104px] rounded-md px-2 text-[14px] font-semibold ${by === k ? "bg-white text-[var(--crm-ink)] shadow-sm" : "text-[var(--crm-text)]"}`}>{k === "visit" ? "Visit" : "Employee"}</button>)}
            </div>
          <div className="mt-5">
            {!a.rows.length ? <div className="rounded-lg bg-[#F7F6F3] px-4 py-4 text-[14px] font-medium text-[var(--crm-muted)]">No scheduled events</div> : by === "visit" ? (
              groups.filter(([, , rows]) => rows.length).map(([k, label, rows]) => (
                <div key={k}>
                  <div className="mb-2 mt-4 text-[12px] font-bold uppercase text-[var(--crm-ink)] first:mt-0">{rows.length} {label}</div>
                  <div className="overflow-hidden rounded-lg border border-[var(--crm-line)]">{(more ? rows : rows.slice(0, 6)).map((v: any) => <ApptRow key={v.id} v={v} members={members} onToggle={() => toggle(v)} />)}</div>
                </div>
              ))
            ) : (
              members.filter((m) => a.rows.some((r: any) => r.assignees.includes(m.id))).concat(a.rows.some((r: any) => !r.assignees.length) ? [{ id: "", name: "Unassigned", color: "#94A3B8" } as any] : []).map((m) => (
                <div key={m.id}>
                  <div className="mb-2 mt-4 flex items-center gap-2 text-[12px] font-bold uppercase text-[var(--crm-ink)]"><Avatar m={m} size={20} />{m.name}</div>
                  {a.rows.filter((r: any) => (m.id ? r.assignees.includes(m.id) : !r.assignees.length)).map((v: any) => <ApptRow key={v.id} v={v} members={members} onToggle={() => toggle(v)} />)}
                </div>
              ))
            )}
            {by === "visit" && !more && a.rows.length > groups.reduce((n, [, , r]) => n + Math.min(6, r.length), 0) && <button onClick={() => setMore(true)} className="crm-link mt-3 block w-full py-2 text-center text-[14px]">See {a.rows.length - groups.reduce((n, [, , r]) => n + Math.min(6, r.length), 0)} more visits</button>}
          </div>
          </div>

          {d.reminders?.length > 0 && (
            <>
              <h2 className="mb-3 mt-9 text-[20px] font-bold">Reminders to send</h2>
              <div className="divide-y divide-[var(--crm-line)] rounded-lg border border-[var(--crm-line)] bg-white">
                {d.reminders.map((r: any) => (
                  <div key={r.key + r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <Link href={r.href} className="min-w-0 flex-1"><div className="text-[14px] font-semibold text-slate-900">{r.kind} reminder · {r.clientName}</div><div className="truncate text-[12.5px] text-slate-500">{fmtDate(r.date, true)} · {r.subject}</div></Link>
                    {r.phone && r.channel !== "email" && <Btn small href={`sms:${r.phone}?&body=${encodeURIComponent(r.sms || r.body)}`}>Text</Btn>}
                    {r.email && r.channel !== "text" && <Btn small href={`mailto:${r.email}?subject=${encodeURIComponent(r.subject)}&body=${encodeURIComponent(r.body)}`}>Email</Btn>}
                  </div>
                ))}
              </div>
            </>
          )}
          {(d.followQuotes.length > 0 || d.chaseInvoices.length > 0) && (
            <>
              <h2 className="mb-3 mt-9 text-[20px] font-bold">Needs a follow-up</h2>
              <div className="divide-y divide-[var(--crm-line)] rounded-lg border border-[var(--crm-line)] bg-white">
                {d.chaseInvoices.map((i: any) => <FollowRow key={i.id} kind="invoice" href={`/crm/invoices/${i.id}`} title={`Invoice #${i.num} is past due${i.steps > 1 && i.step ? ` · follow-up ${i.step} of ${i.steps}` : ""}`} sub={`${i.clientName} · ${fmt$(i.balance)} · due ${fmtDate(i.dueDate, true)}`} />)}
                {d.followQuotes.map((q: any) => <FollowRow key={q.id} kind="quote" href={`/crm/quotes/${q.id}`} title={`Follow up on quote #${q.num}${q.steps > 1 ? ` · follow-up ${q.step} of ${q.steps}` : ""}`} sub={`${q.clientName} · ${fmt$(q.total)} · sent ${fmtDate(q.sentAt?.slice(0, 10), true)}`} />)}
              </div>
            </>
          )}
        </div>

        <aside className="space-y-3">
          <h2 className="text-[24px] font-bold">Business Performance</h2>
          <Perf title="Receivables" sub={`${p.clientsOwing} client${p.clientsOwing === 1 ? "" : "s"} owe you`} value={fmt$(p.receivables, false)} href="/crm/invoices?f=awaiting">
            {p.top.length > 0 && (
              <table className="mt-3 w-full text-[13px]">
                <thead><tr className="text-left text-slate-500"><th className="pb-1 font-semibold">Client</th><th className="pb-1 text-right font-semibold">Balance</th><th className="pb-1 text-right font-semibold">Late</th></tr></thead>
                <tbody>{p.top.map((c: any) => <tr key={c.id} className="border-t border-[var(--crm-line)]"><td className="py-1.5"><Link className="crm-link" href={`/crm/clients/${c.id}`}>{c.name}</Link></td><td className="py-1.5 text-right tabular-nums">{fmt$(c.balance, false)}</td><td className={`py-1.5 text-right tabular-nums ${c.late ? "text-rose-600" : "text-slate-400"}`}>{fmt$(c.late, false)}</td></tr>)}</tbody>
              </table>
            )}
          </Perf>
          <Perf title="Upcoming jobs" sub="This week" value={fmt$(p.weekValue, false)} note={`${p.weekJobs} job${p.weekJobs === 1 ? "" : "s"}`} href="/crm/schedule?mode=week" />
          <Perf title="Revenue" sub="This month so far" value={<>{fmt$(p.revenueMonth, false)}<Trend pct={p.revenueLastMonth ? ((p.revenueMonth - p.revenueLastMonth) / p.revenueLastMonth) * 100 : null} /></>} note={`Last month by this day: ${fmt$(p.revenueLastMonth, false)}`} href="/crm/payments" />
          <Perf title="Upcoming payouts" sub="Online payments not paid out yet" value={fmt$(p.payouts, false)} href="/crm/payments?tab=payouts" />
        </aside>
      </div>
    </div>
  );
}

function Flow({ kind, href, count, label, value, rows, big, bigHref }: { kind: "request" | "quote" | "job" | "invoice"; href: string; count: number; label: string; value?: string; rows: [string, number, string, string?][]; big: number; bigHref: string }) {
  const K = KIND[kind];
  const Icon = K.icon;
  return (
    <div className="relative min-w-0 bg-white px-3 pb-4 pt-[22px] sm:px-6">
      <div className="absolute inset-x-0 top-0 h-1.5" style={{ background: K.color }} />
      <Link href={href} className="flex items-center gap-1.5 text-[12px] text-[var(--crm-muted)] hover:text-[var(--crm-ink)]"><Icon size={16} style={{ color: K.color }} />{K.label}s</Link>
      <Link href={bigHref} className="mt-3 block">
        <div className="flex flex-wrap items-baseline gap-x-2"><span className="crm-display text-[36px] font-black leading-[1.08] text-[var(--crm-ink)]">{big}</span>{value && big ? <span className="text-[14px] text-[var(--crm-muted)]">{value}</span> : null}</div>
        <div className="mt-1 text-[14px] font-bold text-[var(--crm-text)] sm:text-[16px]">{label}</div>
      </Link>
      <ul className="mt-3 space-y-1">
        {rows.map(([l, n, h, extra]) => (
          <li key={l}><Link href={h} className="flex items-center justify-between gap-2 text-[13px] text-[var(--crm-text)] hover:underline sm:text-[14px]"><span>{l} ({n})</span>{extra && n ? <span>{extra}</span> : null}</Link></li>
        ))}
      </ul>
      <span className="sr-only">{count}</span>
    </div>
  );
}

function ApptRow({ v, members, onToggle }: { v: any; members: any[]; onToggle: () => void }) {
  return (
    <div className="flex items-center gap-3 border-b border-[var(--crm-line)] px-4 py-2.5 last:border-0">
      <button onClick={onToggle} title={v.completedAt ? "Mark not done" : "Mark done"}>{v.completedAt ? <CheckCircle2 className="text-emerald-600" size={22} /> : <Circle className="text-slate-300" size={22} />}</button>
      <Link href={v.jobId ? `/crm/jobs/${v.jobId}` : "/crm/schedule"} className="min-w-0 flex-1">
        <div className={`truncate text-[14px] font-semibold ${v.completedAt ? "text-slate-400 line-through" : "text-slate-900"}`}>{v.clientName}{v.jobNum ? ` · Job #${v.jobNum}` : ""}</div>
        <div className="truncate text-[12.5px] text-slate-500">{timeRange(v.startTime, v.endTime)} · {v.title}{v.address ? ` · ${v.address}` : ""}</div>
      </Link>
      {v.value > 0 && <span className="hidden text-[13px] tabular-nums text-slate-500 sm:block">{fmt$(v.value, false)}</span>}
      <span className="flex -space-x-1.5">{v.assignees.map((id: string) => <Avatar key={id} m={members.find((m) => m.id === id)} />)}</span>
    </div>
  );
}

function FollowRow({ kind, href, title, sub }: { kind: "quote" | "invoice"; href: string; title: string; sub: string }) {
  return <Link href={href} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50"><KindIcon kind={kind} size={28} /><div className="min-w-0"><div className="text-[14px] font-semibold text-slate-900">{title}</div><div className="truncate text-[12.5px] text-slate-500">{sub}</div></div><ChevronRight size={16} className="ml-auto text-slate-400" /></Link>;
}

function Perf({ title, sub, value, note, href, children }: { title: string; sub: string; value: React.ReactNode; note?: string; href: string; children?: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-[var(--crm-line)] bg-white p-4">
      <Link href={href} className="block">
        <div className="flex items-center justify-between"><span className="text-[15px] font-extrabold text-[var(--crm-ink)]">{title}</span><ChevronRight size={16} className="text-slate-400" /></div>
        <div className="text-[13px] text-slate-500">{sub}</div>
        <div className="crm-display mt-2 text-[24px] font-extrabold text-[var(--crm-ink)]">{value}</div>
        {note && <div className="text-[12.5px] text-slate-500">{note}</div>}
      </Link>
      {children}
    </div>
  );
}
