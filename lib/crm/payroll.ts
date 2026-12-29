import { get, loadMany, meta, newId, nowIso, put, remove } from "./db";
import { addDays } from "./dates";
import { r2, totals } from "./money";
import { getSettings, SYS } from "./setup";
import { clientName } from "./status";
import type { Job, Member, PayRule } from "./types";

/* Weekly crew pay from finished work. Each person's pay rule (Settings > Manage Team) is one of:
   hourly (approved and unapproved time that week x rate), per job (a flat amount for each completed visit), or a
   percent of the job's total. Per-job and percent pay can be split evenly between everyone on the visit.
   A job paid by percent is paid once, on the visit that finished it (its last completed visit that week).
   Posting a week records one expense per person to Job labor, tagged to each job, so job costing and the books
   both see it. A posted week is locked until it's unposted. Crews only ever see their own amounts. */

export type PayLine = { date: string; jobId?: string; jobNum?: number; client?: string; what: string; amount: number };
export type PayRow = { memberId: string; name: string; rule: PayRule; lines: PayLine[]; total: number; minutes: number };

const key = (week: string) => `payroll:${week}`;

export async function payWeek(weekStart: string) {
  const s = await getSettings();
  const end = addDays(weekStart, 6);
  const d = await loadMany(["members", "visits", "jobs", "time", "clients"]);
  const jobs = new Map<string, Job>(d.jobs.map((j) => [j.id, j]));
  const cn = (id?: string) => clientName(d.clients.find((c) => c.id === id));
  const done = d.visits.filter((v) => v.completedAt && v.date >= weekStart && v.date <= end && v.jobId);
  const rows: PayRow[] = [];
  for (const m of d.members.filter((x: Member) => x.active !== false)) {
    const rule: PayRule = m.payRule ?? { kind: "none", rate: 0 };
    const lines: PayLine[] = [];
    const time = d.time.filter((t) => t.memberId === m.id && t.date >= weekStart && t.date <= end);
    const minutes = time.reduce((a, t) => a + (t.minutes || 0), 0);
    if (rule.kind === "hourly" && rule.rate > 0) {
      for (const t of time) { const j = t.jobId ? jobs.get(t.jobId) : undefined; lines.push({ date: t.date, jobId: j?.id, jobNum: j?.num, client: cn(j?.clientId), what: `${r2((t.minutes || 0) / 60)} h × $${rule.rate}`, amount: r2(((t.minutes || 0) / 60) * rule.rate) }); }
    } else if ((rule.kind === "per_job" || rule.kind === "pct") && rule.rate > 0) {
      const mine = done.filter((v) => v.assignees.includes(m.id));
      const seen = new Set<string>();
      for (const v of mine.sort((a, b) => b.date.localeCompare(a.date))) {
        const j = jobs.get(v.jobId!);
        if (!j) continue;
        const share = rule.split ? Math.max(1, v.assignees.length) : 1;
        if (rule.kind === "per_job") lines.push({ date: v.date, jobId: j.id, jobNum: j.num, client: cn(j.clientId), what: share > 1 ? `Visit, split ${share} ways` : "Visit", amount: r2(rule.rate / share) });
        else if (!seen.has(j.id)) {
          seen.add(j.id);
          const later = d.visits.some((x) => x.jobId === j.id && !x.completedAt);
          if (later && j.status === "active") continue; // job not finished yet: paid when it is
          const base = totals(j, s).subtotal;
          lines.push({ date: v.date, jobId: j.id, jobNum: j.num, client: cn(j.clientId), what: `${rule.rate}% of job${share > 1 ? `, split ${share} ways` : ""}`, amount: r2((base * rule.rate) / 100 / share) });
        }
      }
    }
    const total = r2(lines.reduce((a, l) => a + l.amount, 0));
    if (rule.kind !== "none" || minutes) rows.push({ memberId: m.id, name: m.name, rule, lines: lines.sort((a, b) => a.date.localeCompare(b.date)), total, minutes });
  }
  const posted = await meta.get<{ at: string; by: string; expenseIds: string[] }>(key(weekStart));
  return { week: weekStart, end, rows: rows.sort((a, b) => b.total - a.total), total: r2(rows.reduce((a, r) => a + r.total, 0)), posted: posted ?? null };
}

/** Records the week in the books: one expense per person (paid from checking unless set) to Job labor, by job. */
export async function postWeek(weekStart: string, who: string, fromAccountId?: string) {
  if (await meta.get(key(weekStart))) throw new Error("This week is already posted.");
  const w = await payWeek(weekStart);
  const ids: string[] = [];
  for (const r of w.rows.filter((x) => x.total > 0)) {
    const byJob = new Map<string, number>();
    for (const l of r.lines) byJob.set(l.jobId ?? "", r2((byJob.get(l.jobId ?? "") ?? 0) + l.amount));
    const id = newId("ex_");
    await put("expenses", { id, date: w.end, payee: r.name, memberId: r.memberId, accountId: fromAccountId || SYS.checking, method: "Payroll", memo: `Crew pay, week of ${weekStart}`,
      lines: [...byJob.entries()].map(([jobId, amount]) => ({ id: newId("sl_"), accountId: SYS.labor, amount, jobId: jobId || undefined, description: `Crew pay ${weekStart}` })), createdAt: nowIso() } as any);
    ids.push(id);
  }
  await meta.set(key(weekStart), { at: nowIso(), by: who, expenseIds: ids });
  return { posted: ids.length, total: w.total };
}

export async function unpostWeek(weekStart: string) {
  const p = await meta.get<{ expenseIds: string[] }>(key(weekStart));
  if (!p) return { ok: true };
  for (const id of p.expenseIds) if (await get("expenses", id)) await remove("expenses", id);
  await meta.del(key(weekStart));
  return { ok: true };
}
