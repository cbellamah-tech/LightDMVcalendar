import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { today } from "@/lib/crm/dates";
import { dayView, leadFor, reorderDay } from "@/lib/takedown/plan";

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
  const { lead, leads, office } = await leadFor(s, u.searchParams.get("lead") || undefined);
  if (!lead) return NextResponse.json({ lead: null, leads, office, day: null });
  const day = await dayView(lead.id, okDate(u.searchParams.get("date")));
  return NextResponse.json({ lead, leads: leads.map((l) => ({ id: l.id, name: l.name, color: l.color, on: l.on })), office, day });
}

export async function POST(req: Request) {
  const s = await requireRole("owner", "manager", "lead");
  if (s instanceof NextResponse) return s;
  const b = await req.json().catch(() => ({}));
  if (b.action !== "reorder") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const { lead } = await leadFor(s, b.lead);
  if (!lead) return NextResponse.json({ error: "You're not set up as a crew lead." }, { status: 403 });
  const lat = Number(b.lat), lng = Number(b.lng);
  const from = Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng) ? { lat, lng } : null;
  const date = okDate(b.date);
  await reorderDay(date, lead.id, from, s.name);
  return NextResponse.json({ day: await dayView(lead.id, date) });
}
