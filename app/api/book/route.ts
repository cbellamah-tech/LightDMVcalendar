import { NextRequest, NextResponse } from "next/server";
import { publicRequest } from "@/lib/crm/hub";
import { getSettings } from "@/lib/crm/setup";

export const dynamic = "force-dynamic";

export async function GET() {
  const s = await getSettings();
  return NextResponse.json({ company: s.company, open: s.hub.requestWork, sources: s.leadSources });
}

export async function POST(req: NextRequest) {
  try {
    return NextResponse.json(await publicRequest(await req.json()));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong" }, { status: 400 });
  }
}
