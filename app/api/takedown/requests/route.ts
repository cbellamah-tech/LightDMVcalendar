import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { requestCheck } from "@/lib/takedown/requestCheck";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Office: each row of the "Takedown Requests" tab, checked against the saved plan. */
export async function GET() {
  const s = await requireRole("owner", "manager");
  if (s instanceof NextResponse) return s;
  return NextResponse.json(await requestCheck());
}

/** Office: give a sheet row a crew lead (kept in the app, not the sheet), then plan again so every request is met. */
export async function POST(req: Request) {
  const s = await requireRole("owner", "manager");
  if (s instanceof NextResponse) return s;
  const b = await req.json().catch(() => ({}));
  const { getRequestExtras, setRequestExtras } = await import("@/lib/takedown/requests");
  if (typeof b.row === "string") {
    const rest = (await getRequestExtras()).filter((e) => e.match.toLowerCase() !== b.row.toLowerCase());
    await setRequestExtras(typeof b.lead === "string" && b.lead ? [...rest, { match: b.row, add: b.lead }] : rest);
  }
  if (b.replan) {
    const { makePlan, FIRST_DAY } = await import("@/lib/takedown/plan");
    const t = new Date().toISOString().slice(0, 10);
    await makePlan({ replan: true, start: t < FIRST_DAY ? FIRST_DAY : undefined, days: 45, by: s.name });
  }
  return NextResponse.json(await requestCheck());
}
