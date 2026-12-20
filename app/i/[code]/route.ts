import { NextResponse } from "next/server";
import { resolveLink } from "@/lib/crm/links";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: { code: string } }) {
  const to = await resolveLink("invoice", String(params.code || "").toLowerCase());
  const url = new URL(req.url);
  if (!to) return new NextResponse("This link isn't valid any more. Please contact us for a new one.", { status: 404, headers: { "content-type": "text/plain; charset=utf-8" } });
  return NextResponse.redirect(new URL(to, url.origin), 302);
}
