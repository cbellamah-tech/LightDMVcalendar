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
  const everyone = ctx.perms.schedule === "all" && req.nextUrl.searchParams.get("all") === "1";
  const visits = d.visits.filter((v) => (everyone || v.assignees.includes(memberId)) && v.date >= addDays(t, -1) && v.date <= addDays(t, 7) && (!v.completedAt || v.date >= t)).sort((a, b) => a.date.localeCompare(b.date) || (a.startTime || "99").localeCompare(b.startTime || "99")).map((v) => {
    const j = d.jobs.find((x) => x.id === v.jobId);
    const c = d.clients.find((x) => x.id === (v.clientId || j?.clientId));
    const prop = c?.properties.find((p) => p.id === j?.propertyId) || c?.properties[0];
    return { ...v, clientName: clientName(c), lastName: c?.lastName, phone: c?.phone, address: addressLine(prop), lat: prop?.lat, lng: prop?.lng, jobNum: j?.num, items: j?.items.filter((l) => !l.optional || l.selected).map((l) => ({ name: l.name, qty: l.qty, description: l.description, ...(ctx.perms.prices ? { unitPrice: l.unitPrice } : {}) })) ?? [], checklist: j?.checklist ?? [], checklistName: j?.checklistName };
  });
  const { binsForClients } = await import("@/lib/crm/bins");
  const binMap = await binsForClients(d.clients.filter((c) => visits.some((v: any) => v.clientId === c.id || d.jobs.find((j) => j.id === v.jobId)?.clientId === c.id)));
  visits.forEach((v: any) => { const cid = v.clientId || d.jobs.find((j) => j.id === v.jobId)?.clientId; v.bin = cid ? binMap.get(cid) : undefined; });
  // Map points so the phone can tell when the crew pulls up to a house.
  const { pointsFor } = await import("@/lib/crm/geo");
  const pts = await pointsFor(visits.map((v: any) => ({ address: v.address || "", lat: v.lat, lng: v.lng })));
  visits.forEach((v: any, i: number) => { if (pts[i]) { v.lat = pts[i]!.lat; v.lng = pts[i]!.lng; } });
  // Takedown visits carry the list of what we put up, split into bring back and leave at the house.
  const { installedFor, isTakedown } = await import("@/lib/crm/takedown");
  for (const v of visits as any[]) if (isTakedown(v.title) || isTakedown(d.jobs.find((x) => x.id === v.jobId)?.title)) { const j = d.jobs.find((x) => x.id === v.jobId); const r = await installedFor(v.clientId || j?.clientId || "", j?.id); v.takedown = { ...r, picked: v.pickedUp ?? [] }; }
  const running = d.time.find((x) => x.memberId === memberId && x.start && !x.end) ?? null;
  const week = d.time.filter((x) => x.memberId === memberId && x.date >= addDays(t, -6)).reduce((a, x) => a + x.minutes, 0);
  return NextResponse.json({ member: d.members.find((m) => m.id === memberId), visits, running, weekMinutes: week, members: ctx.office ? d.members : [], prices: ctx.perms.prices, canAll: ctx.perms.schedule === "all" });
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
    if (body.action === "pickup") {
      const { put } = await import("@/lib/crm/db");
      const ids = new Set(v.pickedUp ?? []);
      if (body.done) ids.add(String(body.lineId)); else ids.delete(String(body.lineId));
      await put("visits", { ...v, pickedUp: [...ids].slice(0, 300) });
      return NextResponse.json({ ok: true });
    }
    if (body.action === "note") {
      const j = v.jobId ? await get("jobs", v.jobId) : null;
      await logActivity("note", String(body.text || "").slice(0, 2000), j ? { col: "jobs", id: j.id } : undefined, v.clientId || j?.clientId, ctx.who);
      return NextResponse.json({ ok: true });
    }
    return bad("Unknown action");
  } catch (e) { return bad(e); }
}
