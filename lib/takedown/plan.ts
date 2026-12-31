import { kvGet, kvGetMany, kvSet, kvUpdate } from "../store";
import { listUsers, type User } from "../users";
import type { Job } from "../jobs";
import { orderStops, driveMin, meters, type Crew, type P, type Stop as PStop } from "../crm/planner";
import { addDays, today } from "../crm/dates";
import { loadSeason as loadFresh, publicStop, saveSeasonCache, type Stop } from "./season";

const loadSeason = async () => { const r = await loadFresh(); await saveSeasonCache(r.stops).catch(() => {}); return r; };

/* Takedown routes: the crew leads (Gary, Sayed, Kenny, Lupe, Chris, Liam by default), which days each works,
   where the vans start, and the plan itself (which stop is whose, which day, in what driving order).
   A planned stop becomes a takedown checklist on the crew's Jobs tab (id td_..., source "takedown"), linked to the
   install job it takes down, so the crew sees the install's line items, design pictures and bin. */

export type Lead = { id: string; name: string; crew: string; on: boolean; color?: string };
/** Default crew colors on the calendar and routes, in lead order; each lead can pick their own under Leads. */
export const LEAD_COLORS = ["#2563EB", "#DC2626", "#059669", "#D97706", "#7C3AED", "#DB2777", "#0891B2", "#65A30D", "#475569"];
export type Settings = { leads: Lead[]; startAddress: string; dayStart: string; dayMinutes: number; maxStops: number; workdays: number[] };
export type DayRoute = { date: string; lead: string; stops: { id: string; start: string; end: string; driveMin: number }[]; driveMin: number; minutes: number };
export type PlanDoc = { days: DayRoute[]; at: number; by: string; start: string };

const SET = "ldmv:td:settings";
const PLAN = "ldmv:td:plan";
const DEFAULT_LEADS = ["Gary", "Sayed", "Kenny", "Lupe", "Chris", "Liam"];

export async function getSettings(): Promise<Settings> {
  const s = await kvGet<Settings>(SET);
  if (s?.leads?.length) return s;
  const users = await listUsers().catch(() => [] as User[]);
  const leads = DEFAULT_LEADS.map((name, i) => {
    const u = users.find((x) => x.name.toLowerCase() === name.toLowerCase() || x.jobberName?.toLowerCase() === name.toLowerCase());
    return { id: name.toLowerCase(), name, crew: u?.crew || `crew${i + 1}`, on: true, color: LEAD_COLORS[i % LEAD_COLORS.length] };
  });
  return { leads, startAddress: s?.startAddress || "", dayStart: "08:30", dayMinutes: 540, maxStops: 12, workdays: [1, 2, 3, 4, 5, 6], ...(s ?? {}), ...(s?.leads?.length ? {} : { leads }) };
}
export const saveSettings = (s: Settings) => kvSet(SET, s);
export const getPlan = async () => (await kvGet<PlanDoc>(PLAN)) ?? { days: [], at: 0, by: "", start: today() };

async function points(stops: Stop[]): Promise<(P | null)[]> {
  const { pointsFor } = await import("../crm/geo");
  return pointsFor(stops.map((s) => ({ address: s.address, lat: s.lat, lng: s.lng })));
}
async function homePoint(addr: string): Promise<P | null> {
  if (!addr.trim()) return null;
  const { pointsFor } = await import("../crm/geo");
  return (await pointsFor([{ address: addr }]))[0];
}

/** The whole picture for the office page: every stop with its plan slot, checklist progress, and the lists. */
export async function overview() {
  // Fresh bin sheets and takedown photos from Drive (no-op when read in the last 6 hours).
  const { syncDriveIndex } = await import("../driveSync");
  await syncDriveIndex().catch(() => {});
  const [{ stops, source, range, photoReport }, plan, s] = await Promise.all([loadSeason(), getPlan(), getSettings()]);
  const slot = new Map<string, { date: string; lead: string; order: number; start: string }>();
  for (const d of plan.days) d.stops.forEach((x, i) => slot.set(x.id, { date: d.date, lead: d.lead, order: i + 1, start: x.start }));
  const route = stops.filter((x) => x.cls === "takedown");
  const [checks, pts] = await Promise.all([
    kvGetMany<{ completedAt?: number; arrivedAt?: number; items: Record<string, { counts?: Record<string, number>; photos?: string[] }> }>(route.map((x) => `ldmv:check:${x.id}`)),
    points(route),
  ]);
  const rows = route.map((x, i) => {
    const c = checks[i];
    const picked = c?.items?.["td-lines"]?.counts ?? {};
    const need = x.lines.filter((l) => l.action !== "stays");
    return {
      ...publicStop(x), slot: slot.get(x.id) ?? null, pt: pts[i],
      done: !!c?.completedAt, started: !!c?.arrivedAt, photos: c?.items?.["takedown-photos"]?.photos?.length ?? 0,
      picked: need.filter((l) => (picked[l.key] ?? 0) >= l.qty).length, toPick: need.length,
    };
  });
  return {
    rows, source, range, settings: s, noMapPoint: rows.filter((r) => !r.pt).length, plan: { at: plan.at, by: plan.by, start: plan.start, days: plan.days },
    // Holiday jobs only: service calls, permanent and bistro jobs are never part of takedown, so they aren't counted or listed.
    jobsInSeason: stops.filter((x) => x.cls !== "skip" || x.notInstalled).length + stops.reduce((n, x) => n + (x.merged?.length ?? 0), 0),
    leaveUp: stops.filter((x) => x.cls === "leave_up").map(publicStop),
    photoReport,
    skipped: stops.filter((x) => x.cls === "skip" && x.notInstalled).map((x) => ({ id: x.id, client: x.client, title: x.title, why: x.why, jobNumber: x.jobNumber, jobberJobId: x.jobberJobId, never: x.notInstalled })),
  };
}

/** Plan every takedown that isn't done or already planned (or all of them with replan) across the leads that are on. */
export async function makePlan(opts: { start?: string; days?: number; leads?: string[]; replan?: boolean; by: string }) {
  const s = await getSettings();
  const { stops } = await loadSeason();
  const prev = await getPlan();
  const t = today();
  const start = opts.start && opts.start >= t ? opts.start : addDays(t, 1);
  const leads = s.leads.filter((l) => l.on && (!opts.leads?.length || opts.leads.includes(l.id)));
  const checks = await kvGetMany<{ completedAt?: number; arrivedAt?: number }>(stops.map((x) => `ldmv:check:${x.id}`));
  const doneOrStarted = new Set(stops.filter((_, i) => checks[i]?.completedAt || checks[i]?.arrivedAt).map((x) => x.id));
  // Keep what's done, started, or (without replan) already planned from today on; plan the rest.
  const keepDays = prev.days.map((d) => ({ ...d, stops: d.stops.filter((x) => doneOrStarted.has(x.id) || (!opts.replan && d.date >= t)) })).filter((d) => d.stops.length);
  const kept = new Set(keepDays.flatMap((d) => d.stops.map((x) => x.id)));
  const todo = stops.filter((x) => x.cls === "takedown" && !kept.has(x.id) && !doneOrStarted.has(x.id));
  // Houses with no map point yet are looked up in one batch first, so the plan groups them by area.
  let allPts = await points(stops);
  if (allPts.some((x, i) => !x && stops[i].address)) {
    const { geocodeBatch } = await import("./geocode");
    if (await geocodeBatch(stops.filter((_, i) => !allPts[i]).map((x) => x.address)).catch(() => 0)) allPts = await points(stops);
  }
  const ptMap = new Map(stops.map((x, i) => [x.id, allPts[i]]));
  const mins = new Map(stops.map((x) => [x.id, x.minutes]));
  const pts = todo.map((x) => ptMap.get(x.id) ?? null);
  const home = await homePoint(s.startAddress);
  const busy: Record<string, number> = {};
  for (const d of keepDays) busy[`${d.date}|${d.lead}`] = (busy[`${d.date}|${d.lead}`] ?? 0) + d.minutes;
  const crews: Crew[] = leads.map((l) => ({ id: l.id, name: l.name, skills: [] }));
  const pstops: PStop[] = todo.map((x, i) => ({ id: x.id, pt: pts[i], minutes: x.minutes }));
  const days = Math.min(Math.max(opts.days || 21, 1), 90);
  const plan = planBalanced({ stops: pstops, leads: crews.map((c) => c.id), start, days, home, busy, s });
  const fresh: DayRoute[] = plan.days;
  // A lead's kept day and a fresh one on the same date become one route in driving order.
  const merged = mergeDays([...keepDays, ...fresh], (id) => ptMap.get(id) ?? null, (id) => mins.get(id) ?? 45, home, s);
  const doc: PlanDoc = { days: merged, at: Date.now(), by: opts.by, start };
  await kvSet(PLAN, doc);
  await syncCrewJobs(doc, stops, s);
  return { planned: merged.reduce((n, d) => n + d.stops.length, 0), unplaced: plan.unplaced.length, days: merged.length, noMapPoint: todo.filter((x) => !ptMap.get(x.id)).length };
}

/** Each workday, every lead that's on gets a share of the houses: the leads start in different parts of the map (the
    houses farthest from each other), then take turns adding the nearest house to their route while the day has room.
    So the work is split evenly and each route stays in one area, instead of one van filling up and the rest getting
    scraps. Each route is then put in driving order from the start address. */
export function planBalanced(o: { stops: PStop[]; leads: string[]; start: string; days: number; home: P | null; busy: Record<string, number>; s: Pick<Settings, "dayStart" | "dayMinutes" | "maxStops" | "workdays"> }) {
  const left = new Map(o.stops.map((x) => [x.id, x]));
  const out: DayRoute[] = [];
  const dist = (a: P | null, b: P | null) => (a && b ? meters(a, b) : 5000);
  for (let i = 0; i < o.days && left.size && o.leads.length; i++) {
    const date = addDays(o.start, i);
    if (!o.s.workdays.includes(new Date(`${date}T12:00:00Z`).getUTCDay())) continue;
    const routes = o.leads.map((lead) => ({ lead, stops: [] as PStop[], used: o.busy[`${date}|${lead}`] ?? 0 })).filter((r) => o.s.dayMinutes - r.used >= 30);
    if (!routes.length) continue;
    // Seeds: the house farthest from the start, then each next one farthest from the seeds already picked.
    const pool = [...left.values()];
    for (const r of routes) {
      if (!pool.length) break;
      const seeds = routes.flatMap((x) => x.stops.map((y) => y.pt));
      let best = 0, bestD = -1;
      pool.forEach((x, k) => { const d = seeds.length ? Math.min(...seeds.map((p) => dist(p, x.pt))) : dist(o.home, x.pt); if (d > bestD) { bestD = d; best = k; } });
      const x = pool.splice(best, 1)[0];
      r.stops.push(x); r.used += driveMin(o.home, x.pt) + x.minutes; left.delete(x.id);
    }
    // Turns: the closest house to any route joins it, with a nudge toward lighter days, if it still fits the day.
    // Balanced days, and each route stays in one area.
    for (let guard = 0; guard < 2000 && left.size; guard++) {
      const fitsIn = routes.filter((r) => r.stops.length < o.s.maxStops);
      if (!fitsIn.length) break;
      const light = Math.min(...fitsIn.map((r) => r.used));
      let best: { r: (typeof routes)[number]; x: PStop; d: number } | null = null;
      for (const r of fitsIn) {
        const last = r.stops[r.stops.length - 1]?.pt ?? o.home;
        for (const x of left.values()) {
          if (r.used + driveMin(last, x.pt) + x.minutes > o.s.dayMinutes) continue;
          // Distance to the route's area, plus a nudge toward the lighter days (an hour ahead counts like ~9 km).
          const d = Math.min(...r.stops.map((y) => dist(y.pt, x.pt))) + 150 * (r.used - light);
          if (!best || d < best.d) best = { r, x, d };
        }
      }
      if (!best) {
        // The light routes are full: let any route with room take the closest house.
        for (const r of fitsIn) { const last = r.stops[r.stops.length - 1]?.pt ?? o.home; for (const x of left.values()) { if (r.used + driveMin(last, x.pt) + x.minutes > o.s.dayMinutes) continue; const d = Math.min(...r.stops.map((y) => dist(y.pt, x.pt))); if (!best || d < best.d) best = { r, x, d }; } }
        if (!best) break;
      }
      const last = best.r.stops[best.r.stops.length - 1]?.pt ?? o.home;
      best.r.stops.push(best.x); best.r.used += driveMin(last, best.x.pt) + best.x.minutes; left.delete(best.x.id);
    }
    for (const r of routes) if (r.stops.length) {
      const ordered = orderStops(o.home, r.stops);
      out.push({ date, lead: r.lead, stops: ordered.map((x) => ({ id: x.id, start: "", end: "", driveMin: 0 })), driveMin: 0, minutes: 0 });
    }
  }
  return { days: out, unplaced: [...left.keys()].map((id) => ({ id, why: "Didn't fit in the days planned" })) };
}

function mergeDays(days: DayRoute[], ptOf: (id: string) => P | null, minOf: (id: string) => number, home: P | null, s: Settings): DayRoute[] {
  const byKey = new Map<string, DayRoute>();
  for (const d of days) {
    const k = `${d.date}|${d.lead}`;
    const cur = byKey.get(k);
    if (!cur) { byKey.set(k, { ...d, stops: [...d.stops] }); continue; }
    cur.stops.push(...d.stops.filter((x) => !cur.stops.some((y) => y.id === x.id)));
  }
  return [...byKey.values()].map((d) => retime(d, ptOf, minOf, home, s)).sort((a, b) => a.date.localeCompare(b.date) || a.lead.localeCompare(b.lead));
}

const hm = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
const fmt = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;
/** Times along a route in its order (no reordering). */
function retime(d: DayRoute, ptOf: (id: string) => P | null, minOf: (id: string) => number, home: P | null, s: Settings): DayRoute {
  let t = hm(s.dayStart), prev = home, drive = 0, used = 0;
  const stops = d.stops.map((x) => {
    const p = ptOf(x.id), dm = driveMin(prev, p); drive += dm; t += dm;
    const st = t; t += minOf(x.id); used += dm + minOf(x.id); prev = p ?? prev;
    return { id: x.id, start: fmt(st), end: fmt(t), driveMin: dm };
  });
  return { ...d, stops, driveMin: drive, minutes: used };
}

/** Office edits: move a stop to another lead or day (or off the plan), reorder a route, or put a route in best driving order. */
export async function editPlan(op: { move?: { id: string; date?: string; lead?: string; index?: number }; unplan?: string; optimize?: { date: string; lead: string } }, by: string) {
  const s = await getSettings();
  const { stops } = await loadSeason();
  const pts = await points(stops);
  const ptMap = new Map(stops.map((x, i) => [x.id, pts[i]]));
  const mins = new Map(stops.map((x) => [x.id, x.minutes]));
  const home = await homePoint(s.startAddress);
  const doc = await getPlan();
  const strip = (id: string) => { for (const d of doc.days) d.stops = d.stops.filter((x) => x.id !== id); };
  if (op.unplan) strip(op.unplan);
  if (op.move?.date && op.move.lead) {
    strip(op.move.id);
    let d = doc.days.find((x) => x.date === op.move!.date && x.lead === op.move!.lead);
    if (!d) { d = { date: op.move.date, lead: op.move.lead, stops: [], driveMin: 0, minutes: 0 }; doc.days.push(d); }
    const at = op.move.index == null ? d.stops.length : Math.max(0, Math.min(d.stops.length, op.move.index));
    d.stops.splice(at, 0, { id: op.move.id, start: "", end: "", driveMin: 0 });
  }
  if (op.optimize) {
    const d = doc.days.find((x) => x.date === op.optimize!.date && x.lead === op.optimize!.lead);
    if (d) d.stops = orderStops(home, d.stops.map((x) => ({ ...x, pt: ptMap.get(x.id) ?? null }))).map(({ pt: _p, ...x }) => x);
  }
  doc.days = doc.days.filter((d) => d.stops.length).map((d) => retime(d, (id) => ptMap.get(id) ?? null, (id) => mins.get(id) ?? 45, home, s)).sort((a, b) => a.date.localeCompare(b.date) || a.lead.localeCompare(b.lead));
  doc.at = Date.now(); doc.by = by;
  await kvSet(PLAN, doc);
  await syncCrewJobs(doc, stops, s);
  return doc;
}

/** ET wall time to an ISO instant (DST-safe enough for 8am-6pm work). */
function etIso(date: string, time: string) {
  const guess = new Date(`${date}T${time || "08:30"}:00Z`);
  const et = new Date(guess.toLocaleString("en-US", { timeZone: "America/New_York" }));
  return new Date(guess.getTime() + (guess.getTime() - et.getTime())).toISOString();
}

/** The plan as crew checklists on the Jobs tab. Takedowns no longer planned go away unless the crew already started them. */
export async function syncCrewJobs(doc: PlanDoc, stops: Stop[], s: Settings) {
  const byId = new Map(stops.map((x) => [x.id, x]));
  const leads = new Map(s.leads.map((l) => [l.id, l]));
  const users = await listUsers().catch(() => [] as User[]);
  const planned: Job[] = [];
  for (const d of doc.days) {
    const lead = leads.get(d.lead);
    const u = users.find((x) => lead && (x.name.toLowerCase() === lead.name.toLowerCase() || x.jobberName?.toLowerCase() === lead.name.toLowerCase()));
    d.stops.forEach((x) => {
      const st = byId.get(x.id);
      if (!st) return;
      planned.push({
        id: st.id, source: "takedown", jobberJobId: st.jobberJobId, jobNumber: st.jobNumber, title: `Takedown · ${st.title}`.slice(0, 160),
        client: st.client, address: st.address, start: etIso(d.date, x.start), end: etIso(d.date, x.end), kind: "takedown",
        crew: u?.crew || lead?.crew, assignedNames: lead ? [lead.name] : [], updatedAt: Date.now(),
      });
    });
  }
  const keep = new Set(planned.map((j) => j.id));
  const started = await kvGetMany<{ arrivedAt?: number; completedAt?: number }>([...byId.keys()].map((id) => `ldmv:check:${id}`));
  const startedIds = new Set([...byId.keys()].filter((_, i) => started[i]?.arrivedAt || started[i]?.completedAt));
  await kvUpdate<Record<string, Job>>("ldmv:jobs", {}, (all) => {
    for (const [id, j] of Object.entries(all)) if (j.source === "takedown" && !keep.has(id) && !startedIds.has(id)) delete all[id];
    for (const j of planned) all[j.id] = { ...(all[j.id] ?? {}), ...j };
  });
}

/* ---------- The crew lead's day (the /route page) ---------- */

/** Which lead a signed-in person is: by name (or Jobber name), else by crew. Office can look at any lead. */
export async function leadFor(sess: { uid: string; name: string; role: string; crew?: string }, want?: string): Promise<{ lead: Lead | null; leads: Lead[]; office: boolean }> {
  const s = await getSettings();
  const office = sess.role === "owner" || sess.role === "manager";
  if (office) return { lead: s.leads.find((l) => l.id === want) ?? s.leads.find((l) => l.on) ?? null, leads: s.leads, office };
  const users = await listUsers().catch(() => [] as User[]);
  const me = users.find((u) => u.id === sess.uid);
  const names = [sess.name, me?.name, me?.jobberName].filter(Boolean).map((n) => n!.toLowerCase().trim());
  const first = names.map((n) => n.split(" ")[0]);
  const lead = s.leads.find((l) => names.includes(l.name.toLowerCase()))
    ?? s.leads.find((l) => first.includes(l.name.toLowerCase().split(" ")[0]))
    ?? s.leads.find((l) => !!(me?.crew || sess.crew) && l.crew === (me?.crew || sess.crew)) ?? null;
  return { lead, leads: lead ? [lead] : [], office };
}

/** One lead's day: the stops in driving order with times, status, map point, bin and last year's photo. Plus which days they have work. */
export async function dayView(leadId: string, date: string) {
  const { cachedSeason } = await import("./season");
  const [doc, s, stops] = await Promise.all([getPlan(), getSettings(), cachedSeason()]);
  const mine = doc.days.filter((d) => d.lead === leadId);
  const d = mine.find((x) => x.date === date);
  const byId = new Map(stops.map((x) => [x.id, x]));
  const list = (d?.stops ?? []).map((x) => ({ slot: x, st: byId.get(x.id) })).filter((x) => x.st) as { slot: DayRoute["stops"][number]; st: Stop }[];
  const [checks, pts, home] = await Promise.all([
    kvGetMany<{ completedAt?: number; arrivedAt?: number }>(list.map((x) => `ldmv:check:${x.st.id}`)),
    points(list.map((x) => x.st)),
    homePoint(s.startAddress),
  ]);
  return {
    date, home, startAddress: s.startAddress,
    days: mine.map((x) => ({ date: x.date, n: x.stops.length })).sort((a, b) => a.date.localeCompare(b.date)),
    driveMin: d?.driveMin ?? 0, minutes: d?.minutes ?? 0,
    stops: list.map(({ slot, st }, i) => ({
      id: st.id, client: st.client, address: st.address, bin: st.bin ?? null, start: slot.start, end: slot.end, driveMin: slot.driveMin,
      title: st.title, pieces: st.lines.filter((l) => l.action !== "stays").reduce((n, l) => n + l.qty, 0), partial: !!st.partial,
      status: checks[i]?.completedAt ? "done" as const : checks[i]?.arrivedAt ? "started" as const : "todo" as const,
      pt: pts[i], photo: st.past.find((p) => p.kind === "takedown")?.thumb ?? null,
    })),
  };
}

/** Best driving order for what's left of a lead's day: houses already started or finished stay where they are,
    the rest are ordered from `from` (the lead's phone), else the last finished house, else the start address. */
export async function reorderDay(date: string, leadId: string, from: P | null, by: string) {
  const s = await getSettings();
  const { cachedSeason } = await import("./season");
  const stops = await cachedSeason();
  const doc = await getPlan();
  const d = doc.days.find((x) => x.date === date && x.lead === leadId);
  if (!d || d.stops.length < 2) return doc;
  const byId = new Map(stops.map((x) => [x.id, x]));
  const inDay = d.stops.map((x) => byId.get(x.id)).filter(Boolean) as Stop[];
  const pts = await points(inDay);
  const ptMap = new Map(inDay.map((x, i) => [x.id, pts[i]]));
  const checks = await kvGetMany<{ completedAt?: number; arrivedAt?: number }>(d.stops.map((x) => `ldmv:check:${x.id}`));
  const fixed = d.stops.filter((_, i) => checks[i]?.completedAt || checks[i]?.arrivedAt);
  const rest = d.stops.filter((_, i) => !(checks[i]?.completedAt || checks[i]?.arrivedAt));
  const home = await homePoint(s.startAddress);
  const start = from ?? (fixed.length ? ptMap.get(fixed[fixed.length - 1].id) ?? null : null) ?? home;
  const ordered = orderStops(start, rest.map((x) => ({ ...x, pt: ptMap.get(x.id) ?? null }))).map(({ pt: _p, ...x }) => x);
  d.stops = [...fixed, ...ordered];
  const mins = new Map(inDay.map((x) => [x.id, x.minutes]));
  Object.assign(d, retime(d, (id) => ptMap.get(id) ?? null, (id) => mins.get(id) ?? 45, home, s));
  doc.at = Date.now(); doc.by = by;
  await kvSet(PLAN, doc);
  await syncCrewJobs(doc, stops, s);
  return doc;
}

/** Every morning (Jobber cron, before anyone starts): each lead's day in the shortest driving order from the start address. */
export async function reorderToday() {
  const t = today();
  const doc = await getPlan();
  for (const d of doc.days.filter((x) => x.date === t)) await reorderDay(t, d.lead, null, "Morning re-order").catch(() => {});
}
