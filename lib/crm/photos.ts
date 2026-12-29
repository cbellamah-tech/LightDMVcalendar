import { get, list, newId, nowIso, put, remove } from "./db";
import { isOurPhotoUrl } from "../photos";
import type { Photo, PhotoPhase } from "./types";

/* The company photo library. Every photo and video the crew takes in the app's camera (or a client sends with a
   service request) is one record: who, when, where, which client, job and visit, before/during/after, and a
   caption saying what it shows. Files live in the app's photo storage; only links are kept here. */

const PHASES: PhotoPhase[] = ["before", "during", "after", "takedown", "issue", "other"];
const str = (x: unknown, n: number) => (typeof x === "string" && x.trim() ? x.trim().slice(0, n) : undefined);
const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : undefined);

export type NewPhoto = { url: string; kind?: string; clientId?: string; jobId?: string; visitId?: string; requestId?: string; phase?: string; caption?: string; takenAt?: string; lat?: number; lng?: number; checkItemId?: string };

/** Saves one photo record. The job or visit fills in the client and property when they're missing. */
export async function addPhoto(p: NewPhoto, who: { by: string; memberId?: string; fromClient?: boolean }): Promise<Photo> {
  if (!isOurPhotoUrl(p.url)) throw new Error("Upload the photo first.");
  const visit = p.visitId ? await get("visits", p.visitId) : null;
  const job = p.jobId || visit?.jobId ? await get("jobs", (p.jobId || visit?.jobId)!) : null;
  const t = Date.parse(String(p.takenAt || ""));
  const rec: Photo = {
    id: newId("ph_"), url: p.url, kind: p.kind === "video" ? "video" : "photo",
    clientId: p.clientId || visit?.clientId || job?.clientId, propertyId: job?.propertyId, jobId: job?.id, visitId: visit?.id, requestId: p.requestId,
    phase: PHASES.includes(p.phase as PhotoPhase) ? (p.phase as PhotoPhase) : "other", caption: str(p.caption, 500),
    takenAt: Number.isFinite(t) && Math.abs(t - Date.now()) < 7 * 86400_000 ? new Date(t).toISOString() : nowIso(),
    lat: num(p.lat), lng: num(p.lng), by: who.by.slice(0, 120), memberId: who.memberId, fromClient: who.fromClient || undefined, createdAt: nowIso(),
  };
  await put("photos", rec);
  // A checklist box that asks for a photo ticks itself once it has one.
  if (job && p.checkItemId) {
    const fresh = await get("jobs", job.id);
    if (fresh?.checklist?.some((c) => c.id === p.checkItemId)) await put("jobs", { ...fresh, checklist: fresh.checklist.map((c) => (c.id === p.checkItemId ? { ...c, done: true, photoIds: [...(c.photoIds ?? []), rec.id] } : c)), updatedAt: nowIso() });
  }
  return rec;
}

export async function editPhoto(id: string, patch: { caption?: string; phase?: string; hideFromClient?: boolean }) {
  const ph = await get("photos", id);
  if (!ph) throw new Error("That photo is gone.");
  const next: Photo = { ...ph, updatedAt: nowIso() };
  if ("caption" in patch) next.caption = str(patch.caption, 500);
  if (patch.phase && PHASES.includes(patch.phase as PhotoPhase)) next.phase = patch.phase as PhotoPhase;
  if ("hideFromClient" in patch) next.hideFromClient = !!patch.hideFromClient || undefined;
  await put("photos", next);
  return next;
}

export const deletePhoto = (id: string) => remove("photos", id);

export async function photosFor(f: { clientId?: string; jobId?: string; visitId?: string; requestId?: string }) {
  return (await list("photos")).filter((p) => (!f.clientId || p.clientId === f.clientId) && (!f.jobId || p.jobId === f.jobId) && (!f.visitId || p.visitId === f.visitId) && (!f.requestId || p.requestId === f.requestId))
    .sort((a, b) => b.takenAt.localeCompare(a.takenAt));
}
