import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { checklistProgress, ensureSampleJobs, getChecklist, jobVisibleTo, recordMaterials, saveChecklist, jobOrTakedown } from "@/lib/jobs";
import { jobParts, SOPS, sopFor } from "@/lib/sops";
import { cachedJobParts, getJobDetail, jobBring, withDrive } from "@/lib/jobDetails";
import { isConnected } from "@/lib/jobber";
import { getBringRates } from "@/lib/bringRates";
import { loadDriveIndex } from "@/lib/drive";
import { loadLibrary } from "@/lib/mockups";
import { listUsers } from "@/lib/users";
import { isOffice, type Session } from "@/lib/session";
import { getPayOverrides, payFor, setPayOverride } from "@/lib/crewPay";
import { kvGet } from "@/lib/store";
import { bonusesByJob } from "@/lib/reviews";
import type { JobDetail } from "@/lib/jobDetails";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function load(id: string, s: Session) {
  const [all, users] = await Promise.all([ensureSampleJobs(), listUsers()]);
  const job = await jobOrTakedown(all, id);
  if (!job) return null;
  const me = users.find((u) => u.id === s.uid);
  return jobVisibleTo(job, s, me) ? job : null;
}

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const s = await requireRole();
  if (s instanceof NextResponse) return s;
  const job = await load(params.id, s);
  if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
  // The checklist, the saved Jobber detail and pay overrides side by side (the page re-polls every 5 s).
  const [checklist, cached, overrides, bonuses] = await Promise.all([
    getChecklist(job),
    job.jobberJobId ? kvGet<JobDetail>(`ldmv:jobdetail:${job.jobberJobId}`) : null,
    getPayOverrides(),
    bonusesByJob(),
  ]);
  // Job details only on the first load. A saved copy shows at once; a stale one is refreshed from Jobber after the answer.
  let detail = null;
  let bring = null;
  if (job.source !== "sample" && new URL(req.url).searchParams.get("detail") === "1") {
    const [connected, idx, lib] = await Promise.all([isConnected(), loadDriveIndex(), loadLibrary()]);
    const d = job.jobberJobId && connected ? await getJobDetail(job.jobberJobId, { stale: "background", have: cached }).catch(() => null) : null;
    detail = withDrive(idx, d, job.client, lib);
    // What to load for an install, worked out from the line items.
    if (job.kind === "install") bring = jobBring(d ?? cached, await getBringRates().catch(() => undefined));
  }
  const pay = payFor(job, cached, overrides);
  const parts = cached ? jobParts(cached.lines) : [];
  // Google review bonuses: the office sees how each was placed; a crew sees who earned it.
  const reviews = (bonuses[job.id] ?? []).map((b) => (isOffice(s) ? b : { ...b, how: undefined }));
  // The same job in the CRM (office only), so the page can link to it.
  const crmJobId = isOffice(s) && job.source !== "sample" ? await import("@/lib/crm/appLinks").then((m) => m.crmJobForJobber(job.jobberJobId)).catch(() => undefined) : undefined;
  return NextResponse.json({ job, checklist, sop: sopFor(job), progress: checklistProgress(checklist, job), detail, bring, pay, parts, reviews, crmJobId });
}

/* Body: { itemId, done?, addPhotos?: string[], part?: string (which part of the job the photos show), removePhoto?: string, note?, counts?: { c9Feet, c7Bulbs, miniStrands, stakeFeet } } or { complete: true } or { reopen: true } */
export async function POST(req: Request, { params }: { params: { id: string } }) {
  const s = await requireRole();
  if (s instanceof NextResponse) return s;
  const job = await load(params.id, s);
  if (!job) return NextResponse.json({ error: "Job not found" }, { status: 404 });
  const b = await req.json().catch(() => ({}));
  // Owners and the manager can set what the crew gets for this job (null goes back to the 20% rule).
  if ("crewPay" in b) {
    if (!isOffice(s)) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    const v = b.crewPay === null || b.crewPay === "" ? null : Number(b.crewPay);
    if (v !== null && (!Number.isFinite(v) || v < 0 || v > 100000)) return NextResponse.json({ error: "Enter a dollar amount." }, { status: 400 });
    await setPayOverride(job.id, v === null ? null : Math.round(v), s.name);
    const cached = job.jobberJobId ? await kvGet<JobDetail>(`ldmv:jobdetail:${job.jobberJobId}`) : null;
    return NextResponse.json({ pay: payFor(job, cached, await getPayOverrides()) });
  }
  const c = await getChecklist(job);
  const sop = sopFor(job);

  if (b.complete) {
    const p = checklistProgress(c, job);
    if (p.requiredLeft.length) {
      const names = sop.items.filter((i) => p.requiredLeft.includes(i.id)).map((i) => i.text);
      return NextResponse.json({ error: `Still required: ${names.join("; ")}` }, { status: 400 });
    }
    // A takedown on the route plan is done only once every line of the install is accounted for.
    if (job.source === "takedown" && !c.items["td-lines"]?.done) {
      const { cachedSeason } = await import("@/lib/takedown/season");
      const st = (await cachedSeason()).find((x) => x.id === job.id);
      if (st?.lines.some((l) => l.action !== "stays")) return NextResponse.json({ error: "Tick off every line in What comes down first." }, { status: 400 });
    }
    c.completedAt = Date.now();
    c.completedBy = s.name;
  } else if (b.reopen) {
    c.completedAt = undefined;
    c.completedBy = undefined;
  } else {
    const item = sop.items.find((i) => i.id === b.itemId);
    if (!item) return NextResponse.json({ error: "Unknown checklist item" }, { status: 400 });
    const e = (c.items[item.id] ??= { done: false, photos: [] });
    if (Array.isArray(b.addPhotos)) {
      const urls: string[] = b.addPhotos.filter((u: unknown) => typeof u === "string").slice(0, 20);
      e.photos.push(...urls);
      for (const u of urls) {
        (e.photoBy ??= {})[u] = s.name;
        if (typeof b.part === "string" && b.part.trim()) (e.parts ??= {})[u] = b.part.trim().slice(0, 120);
      }
    }
    if (typeof b.removePhoto === "string") {
      e.photos = e.photos.filter((u) => u !== b.removePhoto);
      if (e.parts) delete e.parts[b.removePhoto];
      if (e.photoBy) delete e.photoBy[b.removePhoto];
    }
    // Per-part photos: one for each part of the job Jobber lists (roofline, trees, wreaths...).
    const parts = item.perPart ? await cachedJobParts(job.jobberJobId) : [];
    const partsMissing = parts.map((p) => p.name).filter((p) => !Object.values(e.parts ?? {}).some((x) => x.toLowerCase() === p.toLowerCase()));
    if (typeof b.note === "string") e.note = b.note.slice(0, 500) || undefined;
    if (item.counts && b.counts && typeof b.counts === "object") {
      e.counts ??= {};
      for (const k of item.counts) {
        const raw = b.counts[k.key];
        if (raw === "" || raw === null) delete e.counts[k.key];
        else if (raw !== undefined) {
          const v = Number(raw);
          if (!Number.isFinite(v) || v < 0 || v > 100000) return NextResponse.json({ error: `${k.label}: enter a number.` }, { status: 400 });
          e.counts[k.key] = Math.round(v);
        }
      }
    }
    const countsEntered = !!item.counts?.some((k) => e.counts?.[k.key] != null);
    if (typeof b.done === "boolean") {
      if (b.done && item.photo && !e.photos.length) return NextResponse.json({ error: "Add a photo first." }, { status: 400 });
      if (b.done && item.noteRequired && !e.note) return NextResponse.json({ error: `${item.noteLabel || "Note"}: fill it in first.` }, { status: 400 });
      if (b.done && partsMissing.length) return NextResponse.json({ error: `Still need a photo of: ${partsMissing.join("; ")}` }, { status: 400 });
      e.done = b.done;
    }
    if (item.photo && !e.photos.length) e.done = false;
    if (item.noteRequired && !e.note) e.done = false;
    if (item.perPart) e.done = e.photos.length > 0 && !partsMissing.length; // checks itself once every part has a photo
    // Materials are "if any": the box checks itself once a number is in, and ticking it with all blank means none used.
    if (item.counts) {
      if (b.done === false) e.done = false;
      else if (b.done === true || countsEntered) { e.done = true; for (const k of item.counts) (e.counts ??= {})[k.key] ??= 0; }
    }
    e.by = s.uid; e.byName = s.name; e.at = Date.now();
    // Time on site: arrival is the arrival photo, or the first box touched on a checklist without one.
    const arrivalItem = sop.items.find((i) => i.id === "arrival-photo");
    if (c.kind !== "takedown" && !c.arrivedAt && (arrivalItem ? item.id === arrivalItem.id && e.photos.length > 0 : true)) c.arrivedAt = Date.now();
    if (!e.done && item.required) { c.completedAt = undefined; c.completedBy = undefined; }
  }
  c.rev = (c.rev || 0) + 1;
  await saveChecklist(c);
  if (b.complete && job.kind === "fix") {
    const { writeWorkDone } = await import("@/lib/serviceSheet");
    await writeWorkDone(job, c.items["work-done"]?.note || "").catch(() => {});
  }
  const m = sop.items.find((i) => i.counts && i.id === b.itemId);
  if (m && c.items[m.id]?.done) await recordMaterials(job, c.items[m.id].counts ?? {}, s.name);
  return NextResponse.json({ checklist: c, progress: checklistProgress(c, job) });
}
