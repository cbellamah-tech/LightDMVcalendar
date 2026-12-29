"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, ChevronRight, Circle } from "lucide-react";
import { Avatar, Btn, doAct, fmt$, fmtDate, Loading, run, timeRange, toast, useBoot, useView } from "@/components/crm/ui";
import { uploadFile } from "@/components/crm/Camera";
import { KIND, KindIcon, Trend } from "@/components/crm/jb";
import { SendDialog, type Draft } from "@/components/crm/editors";

export default function CrmHome() {
  const { boot, reload: reloadBoot } = useBoot();
  const { data: d, reload } = useView<any>("home");
  const [draft, setDraft] = useState<Draft | null>(null);
  const follow = async (kind: "quote" | "invoice", id: string) => { const r: any = await run(() => doAct(kind === "quote" ? "quote.send" : "invoice.remind", kind === "quote" ? { id, followup: true, markSent: false } : { id })); if (r?.draft) setDraft(r.draft); };
  const asked = async (id: string) => { await run(() => doAct("invoice.reviewAsked", { id })); reload(); };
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
      <div className="mb-[47px]">
        <h3 className="mb-2 text-[20px] font-bold leading-6 text-[var(--crm-text)]">{new Date(d.today + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "long", day: "numeric" })}</h3>
        <h1 className="text-[28px] font-black leading-[1.08] sm:text-[36px]">Good {hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, {boot?.me.name.split(" ")[0] ?? ""}</h1>
      </div>

      <JobberBanner onDone={reload} />
      {empty && !(boot?.jobber?.running || (boot?.jobber?.state && boot.jobber.state.phase !== "done")) && (
        <div className="mb-6 rounded-lg border border-[var(--crm-line)] bg-[#F7F7F4] p-5">
          <div className="text-[17px] font-extrabold text-[var(--crm-ink)]">Get started</div>
          <p className="mt-1 text-[14px] text-[var(--crm-text)]">Add your first client, or bring everything over from Jobber in one step. You can also try it with made-up sample data first.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Btn kind="primary" href="/crm/clients/new">Add a client</Btn>
            {boot?.me.owner && <Btn href="/crm/settings?tab=import">Import from Jobber or a spreadsheet</Btn>}
            {boot?.me.owner && <Btn onClick={async () => { await run(() => doAct("sample.load"), "Sample data loaded"); await reloadBoot(); reload(); }}>Load sample data</Btn>}
          </div>
        </div>
      )}

        <h2 className="mb-[17px] text-[24px] font-bold leading-[27px]">Workflow</h2>
        <div className="grid gap-px overflow-hidden rounded-lg border border-[var(--crm-line)] bg-[var(--crm-line)] grid-cols-2 lg:grid-cols-4">
          <Flow kind="request" href="/crm/requests" count={w.requests.new + w.requests.assessments} label="New" rows={[["Assessments booked", w.requests.assessments, "/crm/requests?f=assessment"], ["Overdue", w.requests.overdue, "/crm/requests?f=overdue"]]} big={w.requests.new} bigHref="/crm/requests?f=new" />
          <Flow kind="quote" href="/crm/quotes" count={w.quotes.approved} label="Approved" value={fmt$(w.quotes.approvedValue, false)} bigHref="/crm/quotes?f=approved" big={w.quotes.approved}
            rows={[["Draft", w.quotes.draft, "/crm/quotes?f=draft", w.quotes.draftValue != null ? fmt$(w.quotes.draftValue, false) : undefined], ["Changes requested", w.quotes.changes, "/crm/quotes?f=changes", w.quotes.changesValue != null ? fmt$(w.quotes.changesValue, false) : undefined]]} />
          <Flow kind="job" href="/crm/jobs" count={w.jobs.toInvoice} label="Requires invoicing" value={fmt$(w.jobs.toInvoiceValue, false)} bigHref="/crm/jobs?f=requires_invoicing" big={w.jobs.toInvoice}
            rows={[["Active", w.jobs.active ?? w.jobs.today + w.jobs.late, "/crm/jobs?f=active", w.jobs.activeValue != null ? fmt$(w.jobs.activeValue, false) : undefined], ["Action required", w.jobs.action, "/crm/jobs?f=action_required", w.jobs.actionValue != null ? fmt$(w.jobs.actionValue, false) : undefined]]} />
          <Flow kind="invoice" href="/crm/invoices" count={w.invoices.awaiting + w.invoices.pastDue} label="Awaiting payment" value={fmt$(w.invoices.owed, false)} bigHref="/crm/invoices?f=awaiting" big={w.invoices.awaiting + w.invoices.pastDue}
            rows={[["Draft", w.invoices.draft, "/crm/invoices?f=draft", w.invoices.draftValue != null ? fmt$(w.invoices.draftValue, false) : undefined], ["Past due", w.invoices.pastDue, "/crm/invoices?f=past_due", fmt$(w.invoices.pastDueValue, false)]]} />
        </div>


      <div className="mt-12 grid gap-12 xl:grid-cols-[minmax(0,1fr)_470px]">
        <div className="min-w-0">
          <h2 className="mb-4 text-[24px] font-bold leading-[27px]">Today&apos;s appointments</h2>
          <div className="rounded-lg border border-[var(--crm-line)] bg-white p-4 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
              {(() => { const g = (k: string) => (a.rows as any[]).filter((r) => r.group === k).reduce((n, r) => n + (r.value || 0), 0); return [["Total", a.totalValue ?? 0, a.total], ["Active", g("active"), a.active], ["Completed", g("completed"), a.completed], ["Overdue", g("overdue"), a.overdue], ["Remaining", a.remainingValue, null]] as [string, number, number | null][]; })().map(([k, v, n], i) => (
                <div key={k} title={n != null ? `${n} visit${n === 1 ? "" : "s"}` : undefined} ><div className="text-[12px] leading-[14px] text-[var(--crm-muted)]">{k}</div><div className={`mt-1 font-bold text-[var(--crm-ink)] ${i === 0 ? "text-[36px] leading-[39px]" : "text-[24px] leading-[27px]"}`}>{fmt$(v, false)}</div></div>
              ))}
              <Btn href="/crm/schedule">View Schedule</Btn>
            </div>
            <div className="mt-6 inline-flex rounded-lg bg-[#EEECE7]">
              {(["visit", "employee"] as const).map((k) => <button key={k} onClick={() => setBy(k)} className={`h-8 w-[108px] rounded-lg border-2 px-2 text-[14px] font-semibold text-[var(--crm-text)] ${by === k ? "border-[#EEECE7] bg-white" : "border-transparent"}`}>{k === "visit" ? "Visit" : "Employee"}</button>)}
            </div>
          <div className="mt-8">
            {!a.rows.length ? <div className="rounded-lg bg-[#F9F8F6] px-4 py-6 text-[14px] font-medium text-[var(--crm-muted)]">No scheduled events</div> : by === "visit" ? (
              groups.filter(([, , rows]) => rows.length).map(([k, label, rows]) => (
                <div key={k}>
                  <div className="mb-[15px] mt-8 text-[12px] font-bold uppercase leading-[14px] text-[var(--crm-ink)] first:mt-0">{rows.length} {label}</div>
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
              <h2 className="mb-4 mt-12 text-[24px] font-bold leading-[27px]">Reminders to send</h2>
              <div className="divide-y divide-[var(--crm-line)] rounded-lg border border-[var(--crm-line)] bg-white">
                {d.reminders.map((r: any) => (
                  <div key={r.key + r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <Link href={r.href} className="min-w-0 flex-1"><div className="text-[14px] font-semibold text-[var(--crm-ink)]">{r.kind} reminder · {r.clientName}</div><div className="truncate text-[12px] text-[var(--crm-muted)]">{fmtDate(r.date, true)} · {r.subject}</div></Link>
                    {r.phone && r.channel !== "email" && <Btn small href={`sms:${r.phone}?&body=${encodeURIComponent(r.sms || r.body)}`}>Text</Btn>}
                    {r.email && r.channel !== "text" && <Btn small href={`mailto:${r.email}?subject=${encodeURIComponent(r.subject)}&body=${encodeURIComponent(r.body)}`}>Email</Btn>}
                  </div>
                ))}
              </div>
            </>
          )}
          <SendDialog draft={draft} onClose={() => { setDraft(null); reload(); }} title="Send a follow-up" />
          {(boot!.me.owner || (boot!.me.perms?.books ?? 0) >= 2) && <ReceiptsCard />}
          {d.reviewAsks?.length > 0 && (
            <>
              <h2 className="mb-4 mt-12 text-[24px] font-bold leading-[27px]">Ask for a review</h2>
              <div className="divide-y divide-[var(--crm-line)] rounded-lg border border-[var(--crm-line)] bg-white">
                {d.reviewAsks.map((r: any) => (
                  <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
                    <Link href={`/crm/invoices/${r.id}`} className="min-w-0 flex-1"><div className="text-[14px] font-semibold text-[var(--crm-ink)]">Review request · {r.clientName}</div><div className="truncate text-[12px] text-[var(--crm-muted)]">Invoice #{r.num} paid {fmtDate(r.paidOn, true)}{r.noLink ? " · add your review link in Settings > Business Profile" : ""}</div></Link>
                    {r.phone && r.channel !== "email" && <Btn small href={`sms:${r.phone}?&body=${encodeURIComponent(r.sms || r.body)}`} onClick={() => asked(r.id)}>Text</Btn>}
                    {r.email && r.channel !== "text" && <Btn small href={`mailto:${r.email}?subject=${encodeURIComponent(r.subject)}&body=${encodeURIComponent(r.body)}`} onClick={() => asked(r.id)}>Email</Btn>}
                    <Btn small kind="ghost" onClick={() => asked(r.id)}>Done</Btn>
                  </div>
                ))}
              </div>
            </>
          )}
          {(d.followQuotes.length > 0 || d.chaseInvoices.length > 0) && (
            <>
              <h2 className="mb-4 mt-12 text-[24px] font-bold leading-[27px]">Needs a follow-up</h2>
              <div className="divide-y divide-[var(--crm-line)] rounded-lg border border-[var(--crm-line)] bg-white">
                {d.chaseInvoices.map((i: any) => <FollowRow key={i.id} onSend={() => follow("invoice", i.id)} kind="invoice" href={`/crm/invoices/${i.id}`} title={`Invoice #${i.num} is past due${i.steps > 1 && i.step ? ` · follow-up ${i.step} of ${i.steps}` : ""}`} sub={`${i.clientName} · ${fmt$(i.balance)} · due ${fmtDate(i.dueDate, true)}`} />)}
                {d.followQuotes.map((q: any) => <FollowRow key={q.id} onSend={() => follow("quote", q.id)} kind="quote" href={`/crm/quotes/${q.id}`} title={`Follow up on quote #${q.num}${q.steps > 1 ? ` · follow-up ${q.step} of ${q.steps}` : ""}`} sub={`${q.clientName} · ${fmt$(q.total)} · sent ${fmtDate(q.sentAt?.slice(0, 10), true)}`} />)}
              </div>
            </>
          )}
        </div>

        <aside>
          <h2 className="mb-4 text-[24px] font-bold leading-[27px]">Business Performance</h2>
          <div className="divide-y divide-[var(--crm-line)] rounded-lg border border-[var(--crm-line)] bg-white px-4">
          <Perf title="Receivables" sub={`${p.clientsOwing} client${p.clientsOwing === 1 ? "" : "s"} owe you`} value={fmt$(p.receivables, false)} href="/crm/invoices?f=awaiting">
            {p.top.length > 0 && (
              <table className="mt-3 w-full text-[12px] leading-[14px]">
                <thead><tr className="text-left text-[var(--crm-muted)]"><th className="pb-1 font-normal">Client</th><th className="pb-1 text-right font-normal">Balance</th><th className="pb-1 text-right font-normal">Late</th></tr></thead>
                <tbody>{p.top.map((c: any) => <tr key={c.id}><td className="py-[2.5px]"><Link className="hover:underline" href={`/crm/clients/${c.id}`}>{c.name}</Link></td><td className="py-[2.5px] text-right tabular-nums">{fmt$(c.balance, false)}</td><td className={`py-[2.5px] text-right tabular-nums ${c.late ? "text-[#D24232]" : "text-[var(--crm-muted)]"}`}>{fmt$(c.late, false)}</td></tr>)}</tbody>
              </table>
            )}
          </Perf>
          <Perf title="Upcoming jobs" sub="This week" value={fmt$(p.weekValue, false)} note={`${p.weekJobs} job${p.weekJobs === 1 ? "" : "s"}`} href="/crm/schedule?mode=week" />
          <Perf title="Revenue" sub="This month so far" value={<>{fmt$(p.revenueMonth, false)}<Trend pct={p.revenueLastMonth ? ((p.revenueMonth - p.revenueLastMonth) / p.revenueLastMonth) * 100 : null} /></>} note={`Last month by this day: ${fmt$(p.revenueLastMonth, false)}`} href="/crm/payments" />
          <Perf title="Upcoming payouts" sub="Online payments not paid out yet" value={fmt$(p.payouts, false)} href="/crm/payments?tab=payouts" />
          </div>
        </aside>
      </div>
    </div>
  );
}

function Flow({ kind, href, count, label, value, rows, big, bigHref }: { kind: "request" | "quote" | "job" | "invoice"; href: string; count: number; label: string; value?: string; rows: [string, number, string, string?][]; big: number; bigHref: string }) {
  const K = KIND[kind];
  const Icon = K.icon;
  return (
    <div className="relative min-w-0 bg-white px-3 pb-4 pt-[22px] sm:min-h-[213px] sm:px-6">
      <div className="absolute inset-x-0 top-0 h-1.5" style={{ background: K.color }} />
      <Link href={href} className="flex items-center gap-[5px] text-[12px] leading-[14px] text-[var(--crm-muted)] hover:text-[var(--crm-ink)]"><Icon size={24} strokeWidth={1.5} style={{ color: K.color }} />{K.label}s</Link>
      <Link href={bigHref} className="mt-[17px] block">
        <div className="flex flex-wrap items-baseline gap-x-2"><span className="crm-display text-[36px] font-black leading-[1.08] text-[var(--crm-ink)]">{big}</span>{value && big ? <span className="text-[14px] text-[var(--crm-muted)]">{value}</span> : null}</div>
        <div className="mt-2 text-[14px] font-bold leading-[21px] text-[var(--crm-text)] sm:text-[16px]">{label}</div>
      </Link>
      <ul className="mt-4 space-y-[9px]">
        {rows.map(([l, n, h, extra]) => (
          <li key={l}><Link href={h} className="flex items-center justify-between gap-2 text-[13px] leading-[18px] text-[var(--crm-text)] hover:underline sm:text-[14px]"><span>{l} ({n})</span>{extra && n ? <span className="text-[var(--crm-muted)]">{extra}</span> : null}</Link></li>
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
        <div className={`truncate text-[14px] font-semibold ${v.completedAt ? "text-[var(--crm-muted)] line-through" : "text-[var(--crm-ink)]"}`}>{v.clientName}{v.jobNum ? ` · Job #${v.jobNum}` : ""}</div>
        <div className="truncate text-[14px] text-[var(--crm-text)]">{timeRange(v.startTime, v.endTime)} · {v.title}{v.address ? ` · ${v.address}` : ""}</div>
      </Link>
      {v.value > 0 && <span className="hidden text-[14px] tabular-nums text-[var(--crm-text)] sm:block">{fmt$(v.value, false)}</span>}
      <span className="flex -space-x-1.5">{v.assignees.map((id: string) => <Avatar key={id} m={members.find((m) => m.id === id)} />)}</span>
    </div>
  );
}

function FollowRow({ kind, href, title, sub, onSend }: { kind: "quote" | "invoice"; href: string; title: string; sub: string; onSend: () => void }) {
  return <div className="flex items-center gap-3 px-4 py-3 hover:bg-[#EEECE7]"><Link href={href} className="flex min-w-0 flex-1 items-center gap-3"><KindIcon kind={kind} size={28} /><div className="min-w-0"><div className="text-[14px] font-semibold text-[var(--crm-ink)]">{title}</div><div className="truncate text-[12px] text-[var(--crm-muted)]">{sub}</div></div></Link><Btn small onClick={onSend}>Send Follow-up</Btn><ChevronRight size={16} className="text-[var(--crm-muted)]" /></div>;
}

function Perf({ title, sub, value, note, href, children }: { title: string; sub: string; value: React.ReactNode; note?: string; href: string; children?: React.ReactNode }) {
  return (
    <div className="py-[25px] first:pt-[25px]">
      <Link href={href} className="block">
        <div className="flex items-center justify-between gap-2"><h3 className="text-[20px] font-bold leading-6">{title}</h3><ChevronRight size={20} className="text-[var(--crm-text)]" /></div>
        <div className="mt-4 text-[12px] leading-[14px] text-[var(--crm-text)]">{sub}</div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-[24px] font-bold leading-[27px] text-[var(--crm-ink)]">{value}</div>
        {note && <div className="mt-1 text-[12px] leading-[14px] text-[var(--crm-muted)]">{note}</div>}
      </Link>
      {children}
    </div>
  );
}

/** "Snap a receipt": every charge from the last 60 days with no receipt yet. One tap opens the camera; the photo
    goes to photo storage and onto the bank line and its expense. Charges show here as soon as a statement is
    imported (Bookkeeping > Banking), or live once a bank feed is connected. */
function ReceiptsCard() {
  const { data, reload } = useView<any[]>("receipts");
  const [busy, setBusy] = useState("");
  const [all, setAll] = useState(false);
  if (!data?.length) return null;
  const snap = async (r: any, f: File) => {
    setBusy(r.id);
    try { const url = await uploadFile("/api/crm/photos", f, f.type || "image/jpeg", "receipts"); if (await run(() => doAct("receipt.attach", { kind: r.kind, id: r.id, url }))) { toast("Receipt saved"); reload(); } }
    catch (e: any) { toast(e.message || "Upload failed", true); } finally { setBusy(""); }
  };
  const rows = all ? data : data.slice(0, 6);
  return (
    <>
      <h2 className="mb-1 mt-12 text-[24px] font-bold leading-[27px]">Snap your receipts</h2>
      <p className="mb-4 text-[14px] text-[var(--crm-muted)]">{data.length} charge{data.length === 1 ? "" : "s"} in the last 60 days with no receipt. Your accountant will thank you.</p>
      <div className="divide-y divide-[var(--crm-line)] rounded-lg border border-[var(--crm-line)] bg-white">
        {rows.map((r) => (
          <div key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
            <div className="min-w-0 flex-1"><div className="truncate text-[14px] font-semibold text-[var(--crm-ink)]">{r.payee}</div><div className="text-[12px] text-[var(--crm-muted)]">{fmtDate(r.date, true)}{r.account ? ` · ${r.account}` : ""}</div></div>
            <b className="tabular-nums">{fmt$(r.amount)}</b>
            <label className={`inline-flex h-8 cursor-pointer items-center rounded-lg bg-[var(--crm-accent)] px-3 text-[13px] font-semibold text-white ${busy === r.id ? "opacity-60" : ""}`}>{busy === r.id ? "Saving…" : "Snap Receipt"}<input type="file" accept="image/*" capture="environment" className="hidden" disabled={!!busy} onChange={(e) => e.target.files?.[0] && snap(r, e.target.files[0])} /></label>
            <Btn small kind="ghost" onClick={async () => { if (await run(() => doAct("receipt.skip", { kind: r.kind, id: r.id }))) reload(); }}>No receipt</Btn>
          </div>
        ))}
      </div>
      {data.length > 6 && <button className="crm-link mt-2 text-[14px]" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${data.length}`}</button>}
    </>
  );
}

/** Your Jobber data coming into the CRM: shown while the first load runs, when it failed, or when sample data is in the way. */
function JobberBanner({ onDone }: { onDone: () => void }) {
  const { boot, reload } = useBoot();
  const [sure, setSure] = useState(false);
  const j = boot?.jobber;
  const busy = !!j && !j.sample && (j.running || (!!j.state && j.state.phase !== "done" && !j.state.error));
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => { reload().then(onDone).catch(() => {}); }, 8000);
    return () => clearInterval(t);
  }, [busy, reload, onDone]);
  if (!j) return null;
  const box = "mb-6 rounded-lg border border-[var(--crm-line)] bg-[#F7F7F4] p-5";
  if (j.sample) {
    if (!boot?.me.owner) return null;
    return (
      <div className={box}>
        <div className="text-[17px] font-extrabold text-[var(--crm-ink)]">This CRM is showing made-up sample data</div>
        <p className="mt-1 text-[14px] text-[var(--crm-text)]">The sample clients and jobs are keeping your real Jobber data out. Erase the sample and your Jobber clients, quotes, jobs, invoices and payments come in by themselves. Jobber is only read, never changed.</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {!sure ? <Btn kind="primary" onClick={() => setSure(true)}>Erase sample data and load my Jobber data</Btn>
            : <Btn kind="primary" onClick={async () => { await run(() => doAct("wipe.all", { confirm: "ERASE" }), "Sample erased. Loading Jobber…"); setSure(false); await reload(); onDone(); }}>Tap again to erase the sample</Btn>}
        </div>
      </div>
    );
  }
  const st = j.state;
  if (busy) {
    const got = st?.fetched ? Object.entries(st.fetched).map(([k, v]) => `${v} ${k}`).join(", ") : "";
    return (
      <div className={box}>
        <div className="text-[17px] font-extrabold text-[var(--crm-ink)]">Bringing in your Jobber data…</div>
        <p className="mt-1 text-[14px] text-[var(--crm-text)]">Clients, quotes, jobs, invoices and payments. This page fills in by itself as it goes{got ? ` (read so far: ${got})` : ""}. After this it refreshes from Jobber once a day.</p>
      </div>
    );
  }
  if (st?.error) {
    return (
      <div className={box}>
        <div className="text-[17px] font-extrabold text-[var(--crm-ink)]">Jobber didn't finish loading</div>
        <p className="mt-1 text-[14px] text-[var(--crm-text)]">{st.error}</p>
        {boot?.me.owner && <div className="mt-3"><Btn kind="primary" onClick={async () => { await run(() => doAct("import.jobber", {})); await reload(); onDone(); }}>Try again</Btn></div>}
      </div>
    );
  }
  return null;
}
