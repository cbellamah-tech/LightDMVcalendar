import { NextRequest, NextResponse } from "next/server";
import { bad, colAllowed, crmCtx, isRes } from "@/lib/crm/access";
import { deleteRecord, saveRecord } from "@/lib/crm/save";
import { get } from "@/lib/crm/db";

export const dynamic = "force-dynamic";

/** Create or update any record the person may change. */
export async function POST(req: NextRequest) {
  const ctx = await crmCtx(req, "office");
  if (isRes(ctx)) return ctx;
  try {
    const { col, rec } = await req.json();
    if (!colAllowed(col, ctx)) return bad("Not allowed", 403);
    if (!rec || typeof rec !== "object") return bad("Nothing to save");
    const saved = await saveRecord(col, rec, ctx.who);
    return NextResponse.json(saved);
  } catch (e) { return bad(e); }
}

export async function GET(req: NextRequest) {
  const ctx = await crmCtx(req, "office");
  if (isRes(ctx)) return ctx;
  const col = req.nextUrl.searchParams.get("col") || "";
  if (!colAllowed(col, ctx)) return bad("Not allowed", 403);
  const r = await get(col, req.nextUrl.searchParams.get("id") || "");
  return r ? NextResponse.json(r) : bad("Not found", 404);
}

export async function DELETE(req: NextRequest) {
  const ctx = await crmCtx(req, "office");
  if (isRes(ctx)) return ctx;
  try {
    const col = req.nextUrl.searchParams.get("col") || "";
    if (!colAllowed(col, ctx)) return bad("Not allowed", 403);
    await deleteRecord(col, req.nextUrl.searchParams.get("id") || "");
    return NextResponse.json({ ok: true });
  } catch (e) { return bad(e); }
}
