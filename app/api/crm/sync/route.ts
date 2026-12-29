import { NextResponse } from "next/server";
import { checkSyncKey, continueCrmSync } from "@/lib/crm/jobberSync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** The CRM's Jobber refresh handing the rest of a long read to a fresh run of itself. Only the app knows the key. */
export async function POST(req: Request) {
  if (!(await checkSyncKey(req.headers.get("authorization")))) return NextResponse.json({ error: "Bad key" }, { status: 401 });
  await continueCrmSync(new URL(req.url).origin);
  return NextResponse.json({ ok: true }, { status: 202 });
}
