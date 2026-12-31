import { NextResponse } from "next/server";
import { randomBytes, timingSafeEqual } from "node:crypto";
import { getSession } from "@/lib/auth";
import { isOffice } from "@/lib/session";
import { kvGet, kvSet } from "@/lib/store";
import { savePhoto } from "@/lib/photos";
import { IMG, cachedSeason, type Harvest } from "@/lib/takedown/season";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* Jobber's API has no line item pictures (Jobber support, Oct 2026), but Jobber's own job page shows them. A
   Claude session reads them off that page in an owner's browser and sends them here, one job at a time: the
   pictures are copied into our photo storage (Jobber's links expire) and land on that job's takedown lines.
   Signed in as an owner or the manager, or with a short-lived key an owner made here (for the Jobber tab). */

const KEY = "ldmv:td:harvestKey";
const ORIGIN = "https://secure.getjobber.com";
const cors = { "access-control-allow-origin": ORIGIN, "access-control-allow-headers": "authorization, content-type", "access-control-allow-methods": "POST, OPTIONS" };
const MAX = 6 * 1024 * 1024;
const OK_HOST = /(^|\.)amazonaws\.com$|(^|\.)getjobber\.com$|(^|\.)cloudfront\.net$|(^|\.)jobber\.com$/i;

async function keyOk(h: string | null) {
  const k = await kvGet<{ key: string; until: number }>(KEY);
  const got = h?.replace(/^Bearer\s+/i, "").trim() || "";
  return !!k && k.until > Date.now() && got.length === k.key.length && timingSafeEqual(Buffer.from(got), Buffer.from(k.key));
}

export async function OPTIONS() { return new NextResponse(null, { status: 204, headers: cors }); }

/* Body: { makeKey: true } (office session) -> { key }, or
         { jobberJobId? , jobNumber?, lines: [{ name, images: [url] }] } -> { saved } */
export async function POST(req: Request) {
  const s = await getSession();
  const office = isOffice(s);
  const b = await req.json().catch(() => ({}));
  if (b.makeKey) {
    if (!office) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    const key = randomBytes(24).toString("hex");
    await kvSet(KEY, { key, until: Date.now() + 12 * 3600_000 });
    return NextResponse.json({ key });
  }
  if (!office && !(await keyOk(req.headers.get("authorization")))) return NextResponse.json({ error: "Bad key" }, { status: 401, headers: cors });
  let id = String(b.jobberJobId || "");
  if (!id && b.jobNumber) id = (await cachedSeason(6 * 3600_000)).find((x) => x.jobNumber === Number(b.jobNumber))?.jobberJobId || "";
  if (!id) return NextResponse.json({ error: "Which job? Send jobberJobId or jobNumber." }, { status: 400, headers: cors });
  const lines = (Array.isArray(b.lines) ? b.lines : []).slice(0, 60).map((l: any) => ({ name: String(l?.name || "").slice(0, 300), images: (Array.isArray(l?.images) ? l.images : []).filter((u: unknown) => typeof u === "string").slice(0, 6) as string[] }));
  const prev = await kvGet<Harvest>(IMG + id);
  const saved: Harvest = { at: Date.now(), lines: [] };
  let copied = 0;
  for (const l of lines) {
    const out: string[] = [];
    for (const u of l.images) {
      try {
        const url = new URL(u);
        if (url.protocol !== "https:" || !OK_HOST.test(url.hostname)) continue;
        // Already copied on an earlier pass (same picture, by its path): keep our copy.
        const had = prev?.lines.find((p) => p.name === l.name)?.images.find((x) => x.includes(url.pathname.split("/").pop() || "\u0000"));
        if (had) { out.push(had); continue; }
        const r = await fetch(url, { signal: AbortSignal.timeout(15_000) });
        const type = r.headers.get("content-type") || "";
        if (!r.ok || !/^image\/(jpeg|png|webp|gif|heic)/i.test(type)) continue;
        const buf = Buffer.from(await r.arrayBuffer());
        if (buf.length > MAX) continue;
        const name = url.pathname.split("/").pop() || "line.jpg";
        out.push(await savePhoto(new File([buf], name, { type }), `takedown/${id.slice(-12).replace(/[^a-zA-Z0-9]/g, "")}`));
        copied++;
      } catch { /* skip this picture */ }
    }
    saved.lines.push({ name: l.name, images: out });
  }
  await kvSet(IMG + id, saved);
  return NextResponse.json({ saved: saved.lines.filter((l) => l.images.length).length, copied }, { headers: cors });
}
