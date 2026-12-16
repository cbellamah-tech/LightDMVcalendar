import { NextRequest, NextResponse } from "next/server";
import { bad, crmCtx, isRes } from "@/lib/crm/access";
import { runReport } from "@/lib/crm/reports";
import { isTableReport, tableReport } from "@/lib/crm/jbReports";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const ctx = await crmCtx(req, "office");
  if (isRes(ctx)) return ctx;
  const q = Object.fromEntries(req.nextUrl.searchParams.entries());
  try {
    if (isTableReport(q.name || "")) return NextResponse.json(await tableReport(q.name, q, ctx.owner));
    return NextResponse.json(await runReport(q.name || "", q, ctx.owner));
  } catch (e) { return bad(e); }
}
