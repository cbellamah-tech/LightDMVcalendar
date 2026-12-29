import { NextRequest, NextResponse } from "next/server";
import { publicRequest } from "@/lib/crm/hub";
import { getSettings } from "@/lib/crm/setup";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const s = await getSettings();
  const { pickForm } = await import("@/lib/crm/forms");
  return NextResponse.json({ company: s.company, open: s.hub.requestWork, sources: s.leadSources, form: pickForm(s, req.nextUrl.searchParams.get("form")) ?? null });
}

export async function POST(req: NextRequest) {
  try {
    return NextResponse.json(await publicRequest(await req.json()));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong" }, { status: 400 });
  }
}
