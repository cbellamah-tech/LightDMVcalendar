import { NextResponse } from "next/server";
import { isConnected, jobberConfigured, syncJobber } from "@/lib/jobber";
import { scanReviews } from "@/lib/reviews";
import { kickCustomers } from "@/lib/cxSync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Daily sync from Vercel Cron (vercel.json). Vercel signs it with CRON_SECRET when that's set. */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  const fromCron = secret ? auth === `Bearer ${secret}` : /vercel-cron/i.test(req.headers.get("user-agent") || "");
  if (!fromCron) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  // New Google reviews: credit the installer whose review card was tapped (needs only Google).
  const reviews = await scanReviews().catch((e) => ({ error: e.message }));
  // The owners' customer database (Jobber and GoHighLevel), in the background.
  await kickCustomers(new URL(req.url).origin, 0).catch(() => {});
  // The CRM's copy of Jobber (clients, quotes, jobs, invoices, payments), refreshed once a day.
  const { kickCrmSync } = await import("@/lib/crm/jobberSync");
  await kickCrmSync(new URL(req.url).origin, true).catch(() => {});
  await import("@/lib/crm/onsite").then((m) => m.learnOnSite()).catch(() => {});
  // Today's takedown routes in the shortest driving order before the crews start.
  await import("@/lib/takedown/plan").then((m) => m.reorderToday()).catch(() => {});
  if (!jobberConfigured() || !(await isConnected())) return NextResponse.json({ skipped: "Jobber not connected", reviews });
  try {
    return NextResponse.json({ count: await syncJobber(40) });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
