import { kvGet, kvGetMany, kvSet } from "../store";
import { loadMany } from "./db";
import { totals } from "./money";
import { getSettings } from "./setup";
import { isTakedown } from "./takedown";
import { DEFAULT_BANDS } from "./planner";
import type { Job } from "./types";

/* Time on site, learned from real visits. Every finished visit with a start and an end becomes a sample: the app's
   crew checklists (arrival photo -> marked done) and CRM clock-ins on a visit. Samples are grouped by kind
   (install, takedown, fix) and job size band, and each crew gets a speed factor against the group median. The
   route planner uses the learned minutes once a band has enough samples, else the set price bands. Rebuilt daily
   from the Jobber cron and whenever someone opens the table. */

export type Kind = "install" | "takedown" | "fix";
type Sample = { kind: Kind; value: number; minutes: number; crew: string };
export type BandRow = { kind: Kind; upTo: number | null; label: string; n: number; median: number | null; set: number };
export type OnSite = { at: string; samples: number; rows: BandRow[]; crews: { crew: string; n: number; speed: number }[] };

const KEY = "crm:meta:onsite";
const MIN_SAMPLES = 4;
const edges = DEFAULT_BANDS.map((b) => b.upTo);
const bandOf = (v: number) => { const i = edges.findIndex((e) => v <= e); return i < 0 ? edges.length : i; };
const label = (i: number) => (i === 0 ? `Up to $${edges[0].toLocaleString()}` : i < edges.length ? `$${(edges[i - 1] + 1).toLocaleString()} to $${edges[i].toLocaleString()}` : `Over $${edges[edges.length - 1].toLocaleString()}`);
const median = (xs: number[]) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return Math.round(s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2); };
const ok = (m: number) => m >= 5 && m <= 600;

async function appSamples(): Promise<Sample[]> {
  try {
    const { getChecklists } = await import("../jobs");
    type AppJob = import("../jobs").Job;
    const all = Object.values((await kvGet<Record<string, AppJob>>("ldmv:jobs")) ?? {}).filter((j) => j.source === "jobber");
    const checks = await getChecklists(all);
    const fin = all.map((j, i) => ({ j, c: checks[i] })).filter(({ c }) => c.arrivedAt && c.completedAt && ok((c.completedAt - c.arrivedAt) / 60000));
    const det = await kvGetMany<{ value?: number }>(fin.map(({ j }) => (j.jobberJobId ? `ldmv:jobdetail:${j.jobberJobId}` : "ldmv:none")));
    return fin.map(({ j, c }, i) => ({ kind: j.kind as Kind, value: det[i]?.value ?? 0, minutes: Math.round((c.completedAt! - c.arrivedAt!) / 60000), crew: j.crew || j.assignedNames.join(" + ") || "?" }));
  } catch { return []; }
}

async function crmSamples(): Promise<Sample[]> {
  const s = await getSettings();
  const d = await loadMany(["jobs", "time", "members"]);
  const jobs = new Map(d.jobs.map((j) => [j.id, j]));
  const size = (j: Job) => {
    const own = totals(j, s).total; if (own > 0) return own;
    const prev = d.jobs.filter((x) => x.clientId === j.clientId && x.id !== j.id && !isTakedown(x.title)).sort((a, b) => (b.startDate || b.createdAt).localeCompare(a.startDate || a.createdAt))[0];
    return prev ? totals(prev, s).total : 0;
  };
  const byVisit = new Map<string, { job: Job; minutes: number; who: string[] }>();
  for (const t of d.time) {
    const job = t.jobId ? jobs.get(t.jobId) : undefined;
    if (!t.visitId || !job || !t.end || !ok(t.minutes)) continue;
    const cur = byVisit.get(t.visitId) ?? { job, minutes: 0, who: [] };
    cur.minutes = Math.max(cur.minutes, t.minutes); cur.who.push(t.memberId);
    byVisit.set(t.visitId, cur);
  }
  const names = new Map(d.members.map((m) => [m.id, m.name]));
  return [...byVisit.values()].map((v): Sample => ({
    kind: isTakedown(v.job.title) ? "takedown" : /repair|service|fix|warranty/i.test(v.job.title) ? "fix" : "install",
    value: size(v.job), minutes: v.minutes, crew: [...new Set(v.who)].map((w) => names.get(w) || w).sort().join(" + "),
  }));
}

export async function learnOnSite(): Promise<OnSite> {
  const s = await getSettings();
  const bands = s.planner?.bands?.length ? [...s.planner.bands].sort((a, b) => a.upTo - b.upTo) : DEFAULT_BANDS;
  const samples = [...(await appSamples()), ...(await crmSamples().catch(() => []))];
  const rows: BandRow[] = [];
  const med = new Map<string, number>();
  for (const kind of ["takedown", "install", "fix"] as Kind[]) {
    for (let i = 0; i <= edges.length; i++) {
      const xs = samples.filter((x) => x.kind === kind && bandOf(x.value) === i).map((x) => x.minutes);
      const m = median(xs);
      if (m != null) med.set(`${kind}:${i}`, m);
      rows.push({ kind, upTo: i < edges.length ? edges[i] : null, label: label(i), n: xs.length, median: m, set: bands[Math.min(i, bands.length - 1)]?.minutes ?? 0 });
    }
  }
  const byCrew = new Map<string, number[]>();
  for (const x of samples) { const m = med.get(`${x.kind}:${bandOf(x.value)}`); if (m) byCrew.set(x.crew, [...(byCrew.get(x.crew) ?? []), x.minutes / m]); }
  const crews = [...byCrew.entries()].map(([crew, r]) => ({ crew, n: r.length, speed: Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 100) / 100 })).sort((a, b) => b.n - a.n);
  const out: OnSite = { at: new Date().toISOString(), samples: samples.length, rows, crews };
  await kvSet(KEY, out);
  return out;
}

export const savedOnSite = () => kvGet<OnSite>(KEY);

/** Learned minutes for a job of this kind and size, once its band has enough finished visits. */
export function learnedMinutes(t: OnSite | null, kind: Kind, total: number): number | undefined {
  const r = t?.rows.find((x) => x.kind === kind && x.label === label(bandOf(total)));
  return r && r.n >= MIN_SAMPLES && r.median ? r.median : undefined;
}
export const ONSITE_MIN_SAMPLES = MIN_SAMPLES;
