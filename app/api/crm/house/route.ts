import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { getHouseNotes } from "@/lib/houseNotes";

export const dynamic = "force-dynamic";

/** Office: the "For next year" notes for each of a client's addresses. Body: { name, addresses: string[] }. */
export async function POST(req: Request) {
  const s = await requireRole("owner", "manager");
  if (s instanceof NextResponse) return s;
  const b = await req.json().catch(() => ({}));
  const addrs: string[] = Array.isArray(b.addresses) ? b.addresses.filter((x: unknown) => typeof x === "string").slice(0, 10) : [];
  const out = await Promise.all(addrs.map(async (a) => ({ address: a, notes: await getHouseNotes(a, String(b.name || "")) })));
  return NextResponse.json({ houses: out.filter((x) => x.notes) });
}
