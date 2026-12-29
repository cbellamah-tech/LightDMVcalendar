"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Btn, doAct, fmt$, fmtDate, PageHead, Pill, run, toast, useBoot } from "@/components/crm/ui";

/* Weekly crew pay from finished work: hourly, per job, or a percent of the job (Settings > Manage Team > pay).
   Post the week to put it in the books as Job labor, by job. */

const addDays = (ymd: string, n: number) => { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const RULE: Record<string, (r: any) => string> = {
  none: () => "No pay rule",
  hourly: (r) => `$${r.rate} an hour`,
  per_job: (r) => `$${r.rate} a visit${r.split ? ", split" : ""}`,
  pct: (r) => `${r.rate}% of each job${r.split ? ", split" : ""}`,
};

export default function CrewPay() {
  const { boot } = useBoot();
  const [week, setWeek] = useState(() => { const t = boot!.today; const d = new Date(t + "T12:00:00Z"); return addDays(t, -d.getUTCDay() - 7); });
  const [w, setW] = useState<any>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());
  const load = async () => { const r = await run(() => doAct("payroll.week", { week })); setW(r); };
  useEffect(() => { setW(null); load(); }, [week]); // eslint-disable-line react-hooks/exhaustive-deps
  const canPost = boot!.me.owner || (boot!.me.perms?.books ?? 0) >= 2;
  const csv = () => {
    const rows = [["Name", "Date", "Job", "Client", "For", "Amount"], ...w.rows.flatMap((r: any) => r.lines.map((l: any) => [r.name, l.date, l.jobNum ? `#${l.jobNum}` : "", l.client || "", l.what, l.amount.toFixed(2)]))];
    const blob = new Blob([rows.map((r) => r.map((c: string) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")], { type: "text/csv" });
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `crew-pay-${week}.csv`; a.click();
  };
  const post = async () => { const r: any = await run(() => doAct("payroll.post", { week })); if (r) { toast(`Posted ${fmt$(r.total)} to Job labor`); load(); } };
  const unpost = async () => { if (confirm("Take this week back out of the books?") && (await run(() => doAct("payroll.unpost", { week }), "Unposted"))) load(); };
  const toggle = (id: string) => { const n = new Set(open); n.has(id) ? n.delete(id) : n.add(id); setOpen(n); };
  return (
    <div>
      <PageHead title="Crew Pay" back={{ href: "/crm/timesheets", label: "Timesheets" }}
        sub="What each person earned for the week from finished visits and tracked time. Set each person's pay in Settings > Manage Team."
        actions={w && <><Btn onClick={csv}>Download CSV</Btn>{canPost && (w.posted ? <Btn onClick={unpost}>Unpost</Btn> : <Btn kind="primary" disabled={!w.total} onClick={post}>Post to the Books</Btn>)}</>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Btn small onClick={() => setWeek(addDays(week, -7))}>← Previous</Btn>
        <div className="min-w-[220px] text-center text-[16px] font-bold">{fmtDate(week, true)} – {fmtDate(addDays(week, 6), true)}</div>
        <Btn small onClick={() => setWeek(addDays(week, 7))}>Next →</Btn>
        {w?.posted && <Pill tone="green">Posted {fmtDate(w.posted.at.slice(0, 10), true)}</Pill>}
      </div>
      {!w ? <div className="text-[var(--crm-muted)]">Loading…</div> : !w.rows.length ? (
        <div className="rounded-lg border border-dashed border-[#CFD3DA] bg-white p-10 text-center text-[14px] text-[var(--crm-muted)]">Nobody has a pay rule yet. Set pay per person in <Link className="crm-link" href="/crm/settings?tab=team">Settings &gt; Manage Team</Link>.</div>
      ) : (
        <div className="rounded-lg border border-[var(--crm-line)] bg-white">
          {w.rows.map((r: any) => (
            <div key={r.memberId} className="border-b border-[var(--crm-line)] last:border-0">
              <button className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-[#F4F5F6]" onClick={() => toggle(r.memberId)}>
                {open.has(r.memberId) ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                <span className="min-w-0 flex-1">
                  <span className="block font-bold text-[var(--crm-ink)]">{r.name}</span>
                  <span className="text-[13px] text-[var(--crm-muted)]">{RULE[r.rule.kind](r.rule)} · {r.lines.length} line{r.lines.length === 1 ? "" : "s"}{r.minutes ? ` · ${Math.round(r.minutes / 6) / 10} h tracked` : ""}</span>
                </span>
                <b className="text-[16px] tabular-nums">{fmt$(r.total)}</b>
              </button>
              {open.has(r.memberId) && r.lines.length > 0 && (
                <table className="mb-2 ml-10 w-[calc(100%-56px)] text-[14px]"><tbody>
                  {r.lines.map((l: any, i: number) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="py-1.5 pr-3 text-[var(--crm-muted)]">{fmtDate(l.date, true)}</td>
                      <td className="py-1.5 pr-3">{l.jobId ? <Link className="crm-link" href={`/crm/jobs/${l.jobId}`}>#{l.jobNum} {l.client}</Link> : "No job"}</td>
                      <td className="py-1.5 pr-3 text-[var(--crm-muted)]">{l.what}</td>
                      <td className="py-1.5 text-right tabular-nums">{fmt$(l.amount)}</td>
                    </tr>
                  ))}
                </tbody></table>
              )}
            </div>
          ))}
          <div className="flex justify-between bg-[#F4F5F6] px-4 py-3 text-[16px] font-extrabold"><span>Week total</span><span className="tabular-nums">{fmt$(w.total)}</span></div>
        </div>
      )}
    </div>
  );
}
