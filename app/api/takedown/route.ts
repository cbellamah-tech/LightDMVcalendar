import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { checklistProgress, ensureSampleJobs, getChecklists } from "@/lib/jobs";
import { kvGetMany } from "@/lib/store";
import { withDrive, type JobDetail } from "@/lib/jobDetails";
import { loadDriveIndex } from "@/lib/drive";
import { CREWS } from "@/lib/users";
import { ownerOf } from "@/lib/crm/takedown";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

const NOT_GEAR = /discount|deposit|tax|fee\b|travel|trip charge|storage|maintenance|warranty|service call/i;
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** Every takedown this season in one list: date, crew, bin, what to bring back vs leave at the house, checklist,
    photos (this visit and last season's), links to the crew checklist and the CRM job, plus every install this
    season that has no takedown booked yet. Office only. Never prices. */
export async function GET() {
  const s = await requireRole("owner", "manager");
  if (s instanceof NextResponse) return s;
  const now = new Date();
  const seasonStart = new Date(now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1, 7, 1).toISOString();
  const jobs = Object.values(await ensureSampleJobs()).filter((j) => j.start >= seasonStart);
  const all = jobs.filter((j) => j.kind === "takedown").sort((a, b) => a.start.localeCompare(b.start));
  const [checks, details, idx] = await Promise.all([
    getChecklists(all),
    kvGetMany<JobDetail>(all.map((j) => (j.jobberJobId ? `ldmv:jobdetail:${j.jobberJobId}` : "ldmv:none"))),
    loadDriveIndex(),
  ]);
  let crm: Map<string, string> = new Map();
  try {
    const { crmJobForJobber } = await import("@/lib/crm/appLinks");
    const ids = [...new Set(all.map((j) => j.jobberJobId).filter(Boolean) as string[])];
    const found = await Promise.all(ids.map((id) => crmJobForJobber(id)));
    crm = new Map(ids.map((id, i) => [id, found[i] || ""]).filter(([, v]) => v) as [string, string][]);
  } catch { /* no CRM */ }
  const rows = all.map((j, i) => {
    const c = checks[i], p = checklistProgress(c), d = details[i];
    const drive = withDrive(idx, d, j.client)?.drive;
    const gear = (d?.lines ?? []).filter((l) => l.name && !NOT_GEAR.test(l.name) && (l.quantity ?? 1) > 0)
      .map((l) => ({ qty: l.quantity ?? 1, name: l.name, description: l.description?.slice(0, 200), ...ownerOf({ name: l.name, description: l.description }) }));
    return {
      id: j.id, start: j.start, client: j.client || j.title, address: j.address, title: j.title, crew: j.crew ? CREWS[j.crew] ?? j.crew : j.assignedNames.join(", ") || "",
      sample: j.source === "sample", done: !!c.completedAt || !!j.doneInJobber, doneInJobber: !!j.doneInJobber, progress: p, started: !!c.arrivedAt,
      photos: Object.values(c.items).reduce((n, e) => n + (e.photos?.length ?? 0), 0),
      lastSeasonPhotos: drive?.photos.length ?? 0,
      bins: drive?.bins.map((b) => b.bin) ?? [],
      bringBack: gear.filter((g) => g.owner === "ours"),
      leave: gear.filter((g) => g.owner === "customer"),
      crmJobId: j.jobberJobId ? crm.get(j.jobberJobId) : undefined,
    };
  });
  // Installs this season whose customer has no takedown visit yet.
  const booked = new Set(all.map((j) => norm(j.client || "")).filter(Boolean));
  const seen = new Set<string>();
  const unbooked = jobs.filter((j) => j.kind === "install").sort((a, b) => a.start.localeCompare(b.start)).filter((j) => {
    const k = norm(j.client || ""); if (!k || booked.has(k) || seen.has(k)) return false; seen.add(k); return true;
  }).map((j) => ({ id: j.id, client: j.client, address: j.address, installed: j.start, bins: driveForBins(idx, j.client) }));
  // No Jobber detail cached for a stop: use the CRM's list (the client's install job or approved quote).
  await Promise.all(rows.filter((r) => !r.bringBack.length && !r.leave.length && r.crmJobId).map(async (r) => {
    try {
      const { get } = await import("@/lib/crm/db");
      const { installedFor } = await import("@/lib/crm/takedown");
      const cj: any = await get("jobs", r.crmJobId!);
      if (!cj) return;
      const got = await installedFor(cj.clientId, cj.id);
      const g = got.lines.map((l) => ({ qty: l.qty, name: l.name, description: l.description?.slice(0, 200), owner: l.owner, guessed: l.guessed }));
      r.bringBack = g.filter((x) => x.owner === "ours"); r.leave = g.filter((x) => x.owner === "customer");
    } catch { /* keep empty */ }
  }));
  return NextResponse.json({ rows, total: rows.length, done: rows.filter((r) => r.done).length, unbooked });
}

function driveForBins(idx: Awaited<ReturnType<typeof loadDriveIndex>>, client: string) {
  try { return withDrive(idx, null, client)?.drive.bins.map((b) => b.bin) ?? []; } catch { return []; }
}
