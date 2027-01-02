import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { today } from "@/lib/crm/dates";
import { dayView, leadFor, reorderDay } from "@/lib/takedown/plan";
import { ensureLeadLogins, hideLeadPins, resetLeadPin } from "@/lib/takedown/logins";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* The crew lead's day on their phone (/route). A lead only ever gets their own route; the office can pick any lead
   (that's how an owner sees exactly what Gary will see).
   GET  ?date=yyyy-mm-dd&lead=<id>
   POST { action: "reorder", date, lead?, lat?, lng? }  best order for what's left, from where the phone is */
const okDate = (d: unknown) => (typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today());

export async function GET(req: Request) {
  const s = await requireRole("owner", "manager", "lead", "crew");
  if (s instanceof NextResponse) return s;
  const u = new URL(req.url);
  // Owners: every crew lead has a sign-in that shows only their own jobs; new PINs show here until hidden.
  const logins = s.role === "owner" ? await ensureLeadLogins().catch(() => null) : null;
  const office0 = s.role === "owner" || s.role === "manager";
  const want = u.searchParams.get("lead") || (office0 ? "all" : undefined); // the office opens on every crew at once
  const { lead, leads, office } = await leadFor(s, want === "all" ? undefined : want);
  const slim = leads.map((l) => ({ id: l.id, name: l.name, color: l.color, on: l.on, ...(office ? { dayRate: l.dayRate } : {}) }));
  // Owners and the office: every lead's day at once.
  if (office && want === "all") {
    const date = okDate(u.searchParams.get("date"));
    const on = leads.filter((l) => l.on !== false);
    const days = await Promise.all(on.map((l) => dayView(l.id, date)));
    return NextResponse.json({ lead: null, all: true, leads: slim, office, day: null, logins, crews: on.map((l, i) => ({ lead: slim.find((x) => x.id === l.id), day: days[i] })) });
  }
  if (!lead) return NextResponse.json({ lead: null, leads: slim, office, day: null, logins });
  const day = await dayView(lead.id, okDate(u.searchParams.get("date")));
  return NextResponse.json({ lead, leads: slim, office, day, logins });
}

export async function POST(req: Request) {
  const s = await requireRole("owner", "manager", "lead");
  if (s instanceof NextResponse) return s;
  const b = await req.json().catch(() => ({}));
  if (b.action === "newPin" || b.action === "hidePins") {
    if (s.role !== "owner") return NextResponse.json({ error: "Owners only" }, { status: 403 });
    if (b.action === "hidePins") await hideLeadPins();
    else if (!(await resetLeadPin(String(b.userId || "")))) return NextResponse.json({ error: "Not a crew lead" }, { status: 404 });
    return NextResponse.json({ logins: await ensureLeadLogins() });
  }
  if (b.action !== "reorder") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const { lead } = await leadFor(s, b.lead);
  if (!lead) return NextResponse.json({ error: "You're not set up as a crew lead." }, { status: 403 });
  const lat = Number(b.lat), lng = Number(b.lng);
  const from = Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) ? { lat, lng } : null;
  const date = okDate(b.date);
  await reorderDay(date, lead.id, from, s.name);
  return NextResponse.json({ day: await dayView(lead.id, date) });
}
