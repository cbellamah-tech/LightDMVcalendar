import { NextRequest, NextResponse } from "next/server";
import { hubAct, hubView } from "@/lib/crm/hub";
import { originOf } from "@/lib/crm/access";

export const dynamic = "force-dynamic";

export async function GET(_: NextRequest, { params }: { params: { token: string } }) {
  const v = await hubView(params.token);
  return v ? NextResponse.json(v) : NextResponse.json({ error: "This link is no longer active." }, { status: 404 });
}

export async function POST(req: NextRequest, { params }: { params: { token: string } }) {
  try {
    const body = await req.json();
    return NextResponse.json(await hubAct(params.token, String(body.action || ""), body, originOf(req)));
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong" }, { status: 400 });
  }
}
