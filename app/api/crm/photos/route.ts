import { NextRequest, NextResponse } from "next/server";
import { bad, crmCtx, isRes } from "@/lib/crm/access";
import { get, loadMany } from "@/lib/crm/db";
import { addPhoto, deletePhoto, editPhoto } from "@/lib/crm/photos";
import { savePhoto, signedUpload } from "@/lib/photos";
import { addressLine, clientName } from "@/lib/crm/status";

export const dynamic = "force-dynamic";
const MAX = 4 * 1024 * 1024;
const OK_TYPE = /^(image\/(jpeg|png|webp|heic|heif)|video\/(mp4|quicktime|webm))$/;

/* The photo library. Office staff see and edit everything; crew see and add photos on their own visits. */
async function mineOnly(ctx: { office: boolean; memberId?: string }, visitId?: string, jobId?: string) {
  if (ctx.office) return true;
  if (!ctx.memberId) return false;
  const vs = (await loadMany(["visits"])).visits.filter((v) => v.assignees.includes(ctx.memberId!));
  return vs.some((v) => (visitId && v.id === visitId) || (jobId && v.jobId === jobId));
}

export async function GET(req: NextRequest) {
  const ctx = await crmCtx(req, "any");
  if (isRes(ctx)) return ctx;
  const q = req.nextUrl.searchParams;
  const d = await loadMany(["photos", "clients", "jobs", "visits"]);
  const mine = ctx.office ? null : new Set(d.visits.filter((v) => v.assignees.includes(ctx.memberId || "-")).flatMap((v) => [v.id, v.jobId || ""]));
  const cs = new Map(d.clients.map((c) => [c.id, c]));
  const js = new Map(d.jobs.map((j) => [j.id, j]));
  const rows = d.photos.filter((p) => (!mine || mine.has(p.visitId || "") || mine.has(p.jobId || ""))
    && (!q.get("clientId") || p.clientId === q.get("clientId")) && (!q.get("jobId") || p.jobId === q.get("jobId")) && (!q.get("visitId") || p.visitId === q.get("visitId")) && (!q.get("requestId") || p.requestId === q.get("requestId")))
    .sort((a, b) => b.takenAt.localeCompare(a.takenAt))
    .map((p) => { const c = cs.get(p.clientId || ""); const j = js.get(p.jobId || ""); return { ...p, clientName: c ? clientName(c) : "", address: addressLine(c?.properties.find((x) => x.id === (p.propertyId || j?.propertyId)) || c?.properties[0]), jobNum: j?.num, jobTitle: j?.title }; });
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  const ctx = await crmCtx(req, "any");
  if (isRes(ctx)) return ctx;
  try {
    if ((req.headers.get("content-type") || "").startsWith("multipart/")) {
      // Small files on storage without signed uploads (local testing, Blob).
      const form = await req.formData();
      const file = form.get("file");
      if (!(file instanceof File) || !OK_TYPE.test(file.type)) return bad("Send a photo or video.");
      if (file.size > MAX) return bad("That file is too big to send here.", 413);
      return NextResponse.json({ url: await savePhoto(file, `crm/${String(form.get("folder") || "misc")}`) });
    }
    const b = await req.json().catch(() => ({}));
    if (b.action === "sign") {
      if (!OK_TYPE.test(String(b.type || ""))) return bad("Send a photo or video.");
      return NextResponse.json((await signedUpload(`crm/${String(b.folder || "misc")}`, String(b.type))) ?? { direct: true });
    }
    if (b.action === "add") {
      if (!(await mineOnly(ctx, b.visitId, b.jobId))) return bad("That visit isn't yours.", 403);
      return NextResponse.json(await addPhoto(b, { by: ctx.who, memberId: ctx.memberId }));
    }
    const ph = await get("photos", String(b.id || ""));
    if (!ph) return bad("That photo is gone.", 404);
    const own = ph.memberId && ph.memberId === ctx.memberId;
    if (b.action === "edit") {
      if (!ctx.office && !own) return bad("Not allowed", 403);
      return NextResponse.json(await editPhoto(ph.id, ctx.office ? b : { caption: b.caption, phase: b.phase }));
    }
    if (b.action === "delete") {
      if (!ctx.office && !own) return bad("Not allowed", 403);
      await deletePhoto(ph.id);
      return NextResponse.json({ ok: true });
    }
    return bad("Unknown action");
  } catch (e) { return bad(e); }
}
