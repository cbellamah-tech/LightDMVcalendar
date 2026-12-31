import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { kvGet, kvSet } from "@/lib/store";
import { getPlan, getSettings } from "@/lib/takedown/plan";
import { cachedSeason } from "@/lib/takedown/season";
import { ghlConfigured, ghlSendSms } from "@/lib/ghl";
import { clientFor, e164, pickPhone } from "@/lib/onMyWay";
import { rows } from "@/lib/jobberSchema";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/* Text every customer on a takedown day (one lead's route or all of them). Jobber's API can read a client's phone
   but can't send texts, so the texts go from the GoHighLevel number customers already hear from. GET shows who
   gets it and the words; nothing is sent until an owner or the manager presses Send (POST with confirm). */

const LOG = (date: string) => `ldmv:td:texts:${date}`;
type Sent = { id: string; client: string; ok: boolean; error?: string; at: number; by: string };
const DEFAULT_TEXT = "Hi {first}, it's Light DMV. We're taking down your holiday lights on {day}. You don't need to be home. Reply here if that day doesn't work for you.";

const dayWords = (date: string) => new Date(`${date}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const firstOf = (name: string) => (/\b(llc|inc|church|association|hoa|condo|apartments|lp|school|company)\b/i.test(name) ? "" : name.replace(/\(.*?\)/g, "").trim().split(/\s+/)[0] || "");
const fill = (t: string, first: string, date: string) => t.replace(/\{first\}/g, first || "there").replace(/\{day\}/g, dayWords(date)).replace(/Hi there,/, "Hi,").slice(0, 600);

async function recipients(date: string, lead?: string) {
  const [plan, stops, s] = await Promise.all([getPlan(), cachedSeason(), getSettings()]);
  const byId = new Map(stops.map((x) => [x.id, x]));
  const names = new Map(s.leads.map((l) => [l.id, l.name]));
  return plan.days.filter((d) => d.date === date && (!lead || d.lead === lead)).flatMap((d) => d.stops.map((x) => ({ st: byId.get(x.id), lead: names.get(d.lead) || d.lead }))).filter((x) => x.st).map((x) => ({ ...x, st: x.st! }));
}

export async function GET(req: Request) {
  const s = await requireRole("owner", "manager");
  if (s instanceof NextResponse) return s;
  const u = new URL(req.url);
  const date = u.searchParams.get("date") || "";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Pick a day." }, { status: 400 });
  const lead = u.searchParams.get("lead") || undefined;
  const list = await recipients(date, lead);
  const log = (await kvGet<Sent[]>(LOG(date))) ?? [];
  return NextResponse.json({
    ghl: ghlConfigured(), template: DEFAULT_TEXT, example: fill(DEFAULT_TEXT, firstOf(list[0]?.st.client || "Pat"), date),
    people: list.map(({ st, lead }) => ({ id: st.id, client: st.client, lead, phone: !!st.phone || !!st.jobberJobId, sent: log.some((l) => l.id === st.id && l.ok) })),
    log: log.map(({ by, ...l }) => ({ ...l, by })),
  });
}

/* Body: { date, lead?, text, confirm: true, skipSent?: boolean (default true) } */
export async function POST(req: Request) {
  const s = await requireRole("owner", "manager");
  if (s instanceof NextResponse) return s;
  const b = await req.json().catch(() => ({}));
  const date = String(b.date || "");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "Pick a day." }, { status: 400 });
  if (b.confirm !== true) return NextResponse.json({ error: "Press Send to confirm." }, { status: 400 });
  if (!ghlConfigured()) return NextResponse.json({ error: "GoHighLevel isn't connected, so the app can't send texts." }, { status: 400 });
  const text = String(b.text || DEFAULT_TEXT).trim();
  if (text.length < 10) return NextResponse.json({ error: "Write the text first." }, { status: 400 });
  const log = (await kvGet<Sent[]>(LOG(date))) ?? [];
  const list = (await recipients(date, b.lead || undefined)).filter(({ st }) => b.skipSent === false || !log.some((l) => l.id === st.id && l.ok));
  const out: Sent[] = [];
  for (const { st } of list) {
    const e: Sent = { id: st.id, client: st.client, ok: false, at: Date.now(), by: s.name };
    try {
      let phone = st.phone ? e164(st.phone) : null, first = firstOf(st.client);
      if (!phone && st.jobberJobId) {
        const c = await clientFor(st.jobberJobId);
        phone = c ? pickPhone(rows(c.phones)) : null;
        if (c?.firstName && !c.isCompany) first = String(c.firstName);
      }
      if (!phone) throw new Error("No phone number in Jobber");
      await ghlSendSms({ phone, firstName: first || undefined, name: st.client }, fill(text, first, date));
      e.ok = true;
    } catch (err: any) { e.error = String(err?.message || err).slice(0, 200); }
    out.push(e);
  }
  await kvSet(LOG(date), [...log, ...out]);
  return NextResponse.json({ sent: out.filter((x) => x.ok).length, failed: out.filter((x) => !x.ok).map((x) => ({ client: x.client, error: x.error })) });
}
