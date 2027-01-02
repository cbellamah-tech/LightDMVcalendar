import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getJobs, getChecklist, jobVisibleTo, saveChecklist, jobOrTakedown } from "@/lib/jobs";
import { listUsers } from "@/lib/users";
import { cachedSeason, publicStop } from "@/lib/takedown/season";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/* One takedown stop for the crew: the lines to take down (with design pictures and counts), what stays at the
   house, and how many of each the crew has ticked off. Picks live on the checklist under "td-lines". */
async function load(id: string) {
  const s = await requireRole();
  if (s instanceof NextResponse) return { err: s };
  const [jobs, users] = await Promise.all([getJobs(), listUsers()]);
  const job = await jobOrTakedown(jobs, id);
  if (!job || !jobVisibleTo(job, s, users.find((u) => u.id === s.uid))) return { err: NextResponse.json({ error: "Job not found" }, { status: 404 }) };
  const stops = await cachedSeason();
  const stop = stops.find((x) => x.id === id) ?? (job.jobberJobId ? stops.find((x) => x.jobberJobId === job.jobberJobId) : undefined);
  return { s, job, stop };
}

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const r = await load(params.id);
  if ("err" in r) return r.err;
  const c = await getChecklist(r.job);
  return NextResponse.json({ stop: r.stop ? publicStop(r.stop) : null, picked: c.items["td-lines"]?.counts ?? {} });
}

/* Body: { key, n } (how many of that line are down and packed), or { all: true } */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const r = await load(params.id);
  if ("err" in r) return r.err;
  if (!r.stop) return NextResponse.json({ error: "This takedown has no line list." }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  const c = await getChecklist(r.job);
  const e = (c.items["td-lines"] ??= { done: false, photos: [] });
  e.counts ??= {};
  const need = r.stop.lines.filter((l) => l.action !== "stays");
  if (b.all) for (const l of need) e.counts[l.key] = l.qty;
  else {
    const l = need.find((x) => x.key === b.key);
    if (!l) return NextResponse.json({ error: "Unknown line" }, { status: 400 });
    const n = Math.max(0, Math.min(999, Math.round(Number(b.n) || 0)));
    e.counts[l.key] = n;
  }
  e.done = need.every((l) => (e.counts![l.key] ?? 0) >= l.qty);
  e.by = r.s.uid; e.byName = r.s.name; e.at = Date.now();
  // "Make sure we have all material before leaving" ticks itself once every line is accounted for.
  if (e.done) c.items["all-material"] = { ...(c.items["all-material"] ?? { photos: [] }), done: true, by: r.s.uid, byName: r.s.name, at: Date.now() };
  c.arrivedAt ??= Date.now();
  c.rev = (c.rev || 0) + 1;
  await saveChecklist(c);
  return NextResponse.json({ picked: e.counts, done: e.done });
}
