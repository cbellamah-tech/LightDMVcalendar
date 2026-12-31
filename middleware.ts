import { NextRequest, NextResponse } from "next/server";
import { COOKIE, verifySession } from "./lib/session";

// /hub/ is a client's private CRM page (long random link) and /book the public work-request form.
// The bot drop box checks its own key; the crons check CRON_SECRET; the callbacks check the session themselves; /r/ is a review card tapped by a customer's phone; /t/ is a customer's live tracker link.
const PUBLIC = ["/login", "/api/auth/", "/api/jobber/callback", "/api/jobber/cron", "/api/marketing/bot", "/api/marketing/cron", "/api/bots/cron", "/api/marketing/linkedin/cron", "/api/jobs/crew-notes/cron", "/api/marketing/runner/", "/api/google/callback", "/api/customers/run", "/api/mockups/runner", "/api/takedown/harvest", "/api/public/", "/hub/", "/api/hub/", "/api/crm-cal/", "/api/crm/sync", "/book", "/api/book", "/manifest.webmanifest", "/icon", "/r/", "/t/", "/api/t/", "/q/", "/i/", "/ref/"];
const OWNER_ONLY = ["/crm", "/api/crm", "/takedown", "/api/takedown", "/tracker", "/api/track", "/calendar", "/api/board", "/insurance", "/api/insurance", "/people", "/api/people", "/settings", "/api/jobber", "/marketing", "/api/marketing", "/api/google", "/briefing", "/reviews", "/api/reviews", "/calls", "/api/calls"];

// Crew leads and crew see their home page, their own jobs and the install course, nothing else.
const CREW_OK = ["/", "/route", "/api/route", "/jobs", "/api/jobs", "/install", "/api/install", "/api/me", "/api/upload", "/api/photos", "/api/training/img", "/crm/work", "/api/crm/work", "/api/crm/boot", "/api/crm/photos"];
// Crew leads also see their crew's course progress and sign people off.
const CREW_NEVER = ["/install/team", "/api/install/team", "/api/install/signoff"];

// The yard sign placer sees the sign routes, his own pay and his photos, nothing else.
const SIGNS_OK = ["/signs", "/api/signs", "/api/me", "/api/upload", "/api/photos", "/api/geocode"];

// Owners only, not the manager either.
const STRICT_OWNER = ["/crm/books", "/bots", "/api/bots", "/calendar", "/api/board", "/insurance", "/api/insurance", "/costs", "/api/costs", "/expenses", "/api/expenses", "/customers", "/api/customers"];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((p) => pathname.startsWith(p))) return NextResponse.next();

  const s = await verifySession(req.cookies.get(COOKIE)?.value);
  // Connect Jobber is opened as a page (and may hop to the branch URL), so send it to sign-in like a page.
  const isApi = pathname.startsWith("/api/") && pathname !== "/api/jobber/connect" && pathname !== "/api/google/connect";
  if (!s) {
    if (isApi) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  if (s.role === "signs") {
    if (SIGNS_OK.some((p) => pathname === p || pathname.startsWith(`${p}/`)) && !pathname.startsWith("/api/signs/import") && !pathname.startsWith("/api/signs/assign")) return NextResponse.next();
    if (isApi) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    return NextResponse.redirect(new URL("/signs", req.url));
  }
  if (s.role === "lead" || s.role === "crew") {
    const asset = !pathname.startsWith("/api/") && /\.(png|jpe?g|webp|svg|gif|ico)$/i.test(pathname); // course drawings and icons
    const ok = asset || CREW_OK.some((p) => pathname === p || pathname.startsWith(`${p}/`)) && (s.role === "lead" || !CREW_NEVER.some((p) => pathname.startsWith(p)));
    if (ok) return NextResponse.next();
    if (isApi) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    return NextResponse.redirect(new URL("/", req.url));
  }
  // The owners' Briefing and the Google connection stay with owners, managers included.
  if (["/briefing", "/api/google"].some((p) => pathname.startsWith(p)) && s.role !== "owner") {
    if (isApi) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    return NextResponse.redirect(new URL("/", req.url));
  }
  // Maria (manager) can see People and Jobber settings too; the owner calendar and insurance stay owners-only.
  const ownerOnly = [...OWNER_ONLY, ...STRICT_OWNER].some((p) => pathname.startsWith(p));
  const officeOk = s.role === "manager" && !STRICT_OWNER.some((p) => pathname.startsWith(p));
  if (ownerOnly && s.role !== "owner" && !officeOk) {
    if (isApi) return NextResponse.json({ error: "Not allowed" }, { status: 403 });
    return NextResponse.redirect(new URL("/", req.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|leaflet/).*)"],
};
