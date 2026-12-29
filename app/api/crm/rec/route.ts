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
    if (!colAllowed(col, ctx, 2)) return bad("You don't have permission to change this.", 403);
    if (!rec || typeof rec !== "object") return bad("Nothing to save");
    const prev: any = col === "members" && rec.id ? await get(col, rec.id) : null;
    const saved = await saveRecord(col, rec, ctx.who);
    if (col === "members") {
      const { logAccount } = await import("@/lib/crm/accountLog");
      const m: any = saved;
      if (!prev) await logAccount(ctx.who, "team", `Added ${m.name} to the team`).catch(() => {});
      else {
        const lines: [string, string, string][] = [];
        const ROLE: Record<string, string> = { admin: "Admin", manager: "Manager", dispatcher: "Dispatcher", worker: "Field worker" };
        if (prev.role !== m.role) lines.push(["Role", ROLE[prev.role] || prev.role, ROLE[m.role] || m.role]);
        if (!!prev.active !== !!m.active) lines.push(["Status", prev.active ? "Active" : "Deactivated", m.active ? "Active" : "Deactivated"]);
        if ((prev.appUserId || "") !== (m.appUserId || "")) lines.push(["App login", prev.appUserId ? "Linked" : "None", m.appUserId ? "Linked" : "None"]);
        if (lines.length) await logAccount(ctx.who, "team", `Changed ${m.name}`, lines).catch(() => {});
      }
    }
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
    if (!colAllowed(col, ctx, 3)) return bad("You don't have permission to delete this.", 403);
    const id = req.nextUrl.searchParams.get("id") || "";
    const before: any = await get(col, id);
    await deleteRecord(col, id);
    if (before) {
      const { logDelete } = await import("@/lib/crm/accountLog");
      const { clientName } = await import("@/lib/crm/status");
      const c: any = before.clientId ? await get("clients", before.clientId) : col === "clients" ? before : null;
      const noun: Record<string, string> = { clients: "Client", requests: "Request", quotes: "Quote", jobs: "Job", invoices: "Invoice", payments: "Payment", visits: "Visit", items: "Product or service", members: "Team member", expenses: "Expense", bills: "Bill", templates: "Quote template", time: "Time entry" };
      const label = `${noun[col] || col}${before.num ? ` #${before.num}` : ""}${before.title || before.subject || before.name ? `: ${before.title || before.subject || before.name}` : ""}`;
      await logDelete({ who: ctx.who, col, id, label, clientName: c ? clientName(c) : undefined }).catch(() => {});
      if (col === "members") { const { logAccount } = await import("@/lib/crm/accountLog"); await logAccount(ctx.who, "team", `Removed ${before.name} from the team`).catch(() => {}); }
    }
    return NextResponse.json({ ok: true });
  } catch (e) { return bad(e); }
}
