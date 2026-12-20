import { NextRequest, NextResponse } from "next/server";
import { bad, can, crmCtx, isRes } from "@/lib/crm/access";
import { runReport } from "@/lib/crm/reports";
import { isTableReport, tableReport } from "@/lib/crm/jbReports";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const ctx = await crmCtx(req, "office");
  if (isRes(ctx)) return ctx;
  const money = ctx.owner || can(ctx, "books", 1);
  if (!money && !can(ctx, "reports", 1)) return bad("You don't have permission to see reports.", 403);
  const q = Object.fromEntries(req.nextUrl.searchParams.entries());
  try {
    if (isTableReport(q.name || "")) return NextResponse.json(await tableReport(q.name, q, money));
    return NextResponse.json(await runReport(q.name || "", q, money));
  } catch (e) { return bad(e); }
}
