import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { overview } from "@/lib/takedown/plan";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** The takedown season for the office: every stop (planned or not) with its checklist, the routes by day and lead,
    the "Not taking down" list and what was left off (permanent, bistro, service). No prices, no phone numbers. */
export async function GET() {
  const s = await requireRole("owner", "manager");
  if (s instanceof NextResponse) return s;
  try {
    return NextResponse.json(await overview());
  } catch (e: any) {
    return NextResponse.json({ error: `Couldn't build the takedown list: ${e?.message || e}` }, { status: 500 });
  }
}
