import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { kvDel, kvUpdate } from "@/lib/store";
import { INSTALLED_OK } from "@/lib/takedown/season";
import { editPlan, getSettings, makePlan, saveSettings, type Settings } from "@/lib/takedown/plan";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* Body, one of:
   { action: "plan", start?: "yyyy-mm-dd", days?: number, leads?: string[], replan?: boolean }
   { action: "move", id, date, lead, index? }   { action: "unplan", id }   { action: "optimize", date, lead }
   { action: "settings", settings: Partial<Settings> }
   { action: "installed", jobberJobId, how: "yes" | "partial" | null }  (an install not checked off in Jobber that did happen) */
export async function POST(req: Request) {
  const s = await requireRole("owner", "manager");
  if (s instanceof NextResponse) return s;
  const b = await req.json().catch(() => ({}));
  try {
    if (b.action === "plan") return NextResponse.json(await makePlan({ start: b.start, days: Number(b.days) || undefined, leads: Array.isArray(b.leads) ? b.leads : undefined, replan: !!b.replan, by: s.name }));
    if (b.action === "move" && b.id && b.date && b.lead) return NextResponse.json(await editPlan({ move: { id: String(b.id), date: String(b.date), lead: String(b.lead), index: b.index == null ? undefined : Number(b.index) } }, s.name));
    if (b.action === "unplan" && b.id) return NextResponse.json(await editPlan({ unplan: String(b.id) }, s.name));
    if (b.action === "optimize" && b.date && b.lead) return NextResponse.json(await editPlan({ optimize: { date: String(b.date), lead: String(b.lead) } }, s.name));
    if (b.action === "installed" && b.jobberJobId) {
      const id = String(b.jobberJobId), how = b.how === "yes" || b.how === "partial" ? b.how : null;
      await kvUpdate<Record<string, "yes" | "partial">>(INSTALLED_OK, {}, (m) => { const n = { ...m }; if (how) n[id] = how; else delete n[id]; return n; });
      await kvDel("ldmv:td:seasonCache").catch(() => {});
      return NextResponse.json({ ok: true });
    }
    if (b.action === "settings" && b.settings) {
      const cur = await getSettings();
      const x = b.settings as Partial<Settings>;
      const next: Settings = {
        ...cur,
        leads: Array.isArray(x.leads) ? x.leads.filter((l) => l?.name?.trim()).map((l, i) => ({ id: l.id || l.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-"), name: l.name.trim().slice(0, 40), crew: l.crew || `crew${i + 1}`, on: l.on !== false, color: /^#[0-9a-fA-F]{6}$/.test(l.color || "") ? l.color : undefined, speed: Number(l.speed) >= 0.7 && Number(l.speed) <= 1.5 ? Number(l.speed) : 1, dayRate: Number(l.dayRate) > 0 && Number(l.dayRate) < 10000 ? Math.round(Number(l.dayRate)) : undefined })) : cur.leads,
        startAddress: typeof x.startAddress === "string" ? x.startAddress.slice(0, 200) : cur.startAddress,
        dayStart: /^\d\d:\d\d$/.test(x.dayStart || "") ? x.dayStart! : cur.dayStart,
        dayMinutes: Number(x.dayMinutes) >= 120 && Number(x.dayMinutes) <= 900 ? Number(x.dayMinutes) : cur.dayMinutes,
        maxStops: Number(x.maxStops) >= 1 && Number(x.maxStops) <= 10 ? Number(x.maxStops) : cur.maxStops,
        workdays: Array.isArray(x.workdays) && x.workdays.length ? x.workdays.map(Number).filter((d) => d >= 0 && d <= 6) : cur.workdays,
      };
      await saveSettings(next);
      return NextResponse.json({ settings: next });
    }
    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || String(e) }, { status: 500 });
  }
}
