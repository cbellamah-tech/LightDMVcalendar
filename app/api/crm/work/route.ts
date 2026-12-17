import { NextRequest, NextResponse } from "next/server";
import { bad, crmCtx, isRes } from "@/lib/crm/access";
import { act } from "@/lib/crm/actions";
import { get, loadMany } from "@/lib/crm/db";
import { addDays, today } from "@/lib/crm/dates";
import { addressLine, clientName } from "@/lib/crm/status";
import { logActivity } from "@/lib/crm/save";

export const dynamic = "force-dynamic";

/* "My work" for anyone on the team, crew included: my visits for the week, my clock. Office staff can pick a person. */
export async function GET(req: NextRequest) {
  const ctx = await crmCtx(req, "any");
  if (isRes(ctx)) return ctx;
  const memberId = ctx.office ? req.nextUrl.searchParams.get("member") || ctx.memberId : ctx.memberId;
  const t = today();
  const d = await loadMany(["visits", "jobs", "clients", "time", "members"]);
  if (!memberId) return NextResponse.json({ member: null, visits: [], running: null, members: ctx.office ? d.members : [] });
  const visits = d.visits.filter((v) => v.assignees.includes(memberId) && v.date >= addDays(t, -1) && v.date <= addDays(t, 7) && (!v.completedAt || v.date >= t)).sort((a, b) => a.date.localeCompare(b.date) || (a.startTime || "99").localeCompare(b.startTime || "99")).map((v) => {
    const j = d.jobs.find((x) => x.id === v.jobId);
    const c = d.clients.find((x) => x.id === (v.clientId || j?.clientId));
    const prop = c?.properties.find((p) => p.id === j?.propertyId) || c?.properties[0];
    return { ...v, clientName: clientName(c), phone: c?.phone, address: addressLine(prop), jobNum: j?.num, items: j?.items.map((l) => ({ name: l.name, qty: l.qty, description: l.description })) ?? [], checklist: j?.checklist ?? [] };
  });
  const running = d.time.find((x) => x.memberId === memberId && x.start && !x.end) ?? null;
  const week = d.time.filter((x) => x.memberId === memberId && x.date >= addDays(t, -6)).reduce((a, x) => a + x.minutes, 0);
  return NextResponse.json({ member: d.members.find((m) => m.id === memberId), visits, running, weekMinutes: week, members: ctx.office ? d.members : [] });
}

export async function POST(req: NextRequest) {
  const ctx = await crmCtx(req, "any");
  if (isRes(ctx)) return ctx;
  const body = await req.json().catch(() => ({}));
  const memberId = ctx.office ? body.memberId || ctx.memberId : ctx.memberId;
  if (!memberId) return bad("Your login isn't on the team list yet. Ask the office to link it.");
  try {
    if (body.action === "clockIn") return NextResponse.json(await act("time.clockIn", { memberId, jobId: body.jobId, visitId: body.visitId }, ctx));
    if (body.action === "clockOut") return NextResponse.json(await act("time.clockOut", { memberId }, ctx));
    const v = await get("visits", String(body.visitId || ""));
    if (!v || (!ctx.office && !v.assignees.includes(memberId))) return bad("That visit isn't yours.", 403);
    if (body.action === "complete") return NextResponse.json(await act("visit.complete", { id: v.id, undo: !!body.undo, notes: body.notes }, ctx));
    if (body.action === "check" && v.jobId) return NextResponse.json(await act("job.checklist", { id: v.jobId, itemId: body.itemId, done: !!body.done }, ctx));
    if (body.action === "note") {
      const j = v.jobId ? await get("jobs", v.jobId) : null;
      await logActivity("note", String(body.text || "").slice(0, 2000), j ? { col: "jobs", id: j.id } : undefined, v.clientId || j?.clientId, ctx.who);
      return NextResponse.json({ ok: true });
    }
    return bad("Unknown action");
  } catch (e) { return bad(e); }
}
