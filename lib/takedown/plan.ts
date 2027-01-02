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

/** speed: how much faster than a normal crew (1.2 = 20% quicker on site, about 1 to 2 more houses a day). */
export type Lead = { id: string; name: string; crew: string; on: boolean; color?: string; speed?: number };
/** chris, 2026-12-31: Kenny is the quickest and can do an extra 1 or 2 houses a day. */
const DEFAULT_SPEED: Record<string, number> = { kenny: 1.2 };
/** Default crew colors on the calendar and routes, in lead order; each lead can pick their own under Leads. */
export const LEAD_COLORS = ["#2563EB", "#DC2626", "#059669", "#D97706", "#7C3AED", "#DB2777", "#0891B2", "#65A30D", "#475569"];
export type Settings = { leads: Lead[]; startAddress: string; dayStart: string; dayMinutes: number; maxStops: number; workdays: number[] };
export type DayRoute = { date: string; lead: string; stops: { id: string; start: string; end: string; driveMin: number }[]; driveMin: number; minutes: number };
export type PlanDoc = { days: DayRoute[]; at: number; by: string; start: string; v?: number };
/** 2 = planned by area (planAreas). A plan made by the older planner is redone once, keeping started and finished houses. */
export const MAX_A_DAY = 10;
/** First takedown day of the season: nothing is planned before it (chris: "Starting day Monday", 2027-01-01). */
export const FIRST_DAY = "2027-01-04";
const PLAN_V = 5; // 4: season starts Monday Jan 4. 5: no 1-house days, no-map houses planned by ZIP, big jobs weigh more. 3: at most 10 houses a day, installing crew does the takedown where it fits (chris, 2027-01-01)

const SET = "ldmv:td:settings";
const PLAN = "ldmv:td:plan";
const DEFAULT_LEADS = ["Gary", "Sayed", "Kenny", "Lupe", "Chris", "Liam"];

export async function getSettings(): Promise<Settings> {
  const s = await kvGet<Settings>(SET);
  if (s?.leads?.length) {
    // Crews work 8 AM to 6 PM (chris, 2026-12-31): move settings still on the first defaults (8:30, 9 hours).
    if (s.dayStart === "08:30" && s.dayMinutes === 540) { s.dayStart = "08:00"; s.dayMinutes = 600; }
    // "12 too many, max it out at 10 a day" (chris, 2027-01-01).
    if (!s.maxStops || s.maxStops > MAX_A_DAY) s.maxStops = MAX_A_DAY;
    s.leads = s.leads.map((l) => (l.speed == null && DEFAULT_SPEED[l.id] ? { ...l, speed: DEFAULT_SPEED[l.id] } : l));
    return s;
  }
  const users = await listUsers().catch(() => [] as User[]);
  const leads = DEFAULT_LEADS.map((name, i) => {
    const u = users.find((x) => x.name.toLowerCase() === name.toLowerCase() || x.jobberName?.toLowerCase() === name.toLowerCase());
    return { id: name.toLowerCase(), name, crew: u?.crew || `crew${i + 1}`, on: true, color: LEAD_COLORS[i % LEAD_COLORS.length], speed: DEFAULT_SPEED[name.toLowerCase()] };
  });
  return { leads, startAddress: s?.startAddress || "", dayStart: "08:00", dayMinutes: 600, maxStops: MAX_A_DAY, workdays: [1, 2, 3, 4, 5, 6], ...(s ?? {}), ...(s?.leads?.length ? {} : { leads }) };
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
  await ensurePlan();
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
  let start = opts.start && opts.start >= t ? opts.start : addDays(t, 1).endsWith("-01-01") ? addDays(t, 2) : addDays(t, 1);
  if (start < FIRST_DAY) start = FIRST_DAY;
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
  const installer = await installersFor(todo, leads);
  const pstops: AStop[] = todo.map((x, i) => ({ id: x.id, pt: pts[i], minutes: x.minutes, zip: x.address.match(/\b(\d{5})\b(?!.*\d{5})/)?.[1], pref: installer.get(x.id) }));
  const days = Math.min(Math.max(opts.days || 21, 1), 90);
  const plan = planAreas({ stops: pstops, leads: crews.map((c) => c.id), speed: Object.fromEntries(leads.map((l) => [l.id, l.speed || 1])), start, days, home, busy, s });
  const fresh: DayRoute[] = plan.days;
  // A lead's kept day and a fresh one on the same date become one route in driving order.
  const merged = mergeDays([...keepDays, ...fresh], (id) => ptMap.get(id) ?? null, (id) => mins.get(id) ?? 45, home, s);
  const doc: PlanDoc = { days: merged, at: Date.now(), by: opts.by, start, v: PLAN_V };
  await kvSet(PLAN, doc);
  await syncCrewJobs(doc, stops, s);
  return { planned: merged.reduce((n, d) => n + d.stops.length, 0), unplaced: plan.unplaced.length, days: merged.length, noMapPoint: todo.filter((x) => !ptMap.get(x.id)).length };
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
function retime(d: DayRoute, ptOf: (id: string) => P | null, minOf0: (id: string) => number, home: P | null, s: Settings): DayRoute {
  const sp = s.leads.find((l) => l.id === d.lead)?.speed || 1;
  const minOf = (id: string) => Math.round(minOf0(id) / sp);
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

/** Every takedown house assigned to a lead and a day: plans the season when nothing is planned yet, redoes a plan
    from the older planner once, and adds houses that are new since the last plan (keeping what's planned). */
export async function ensurePlan() {
  const old = await getPlan();
  const t = today();
  // New Year's Day off: a fresh plan starts the next workday after it.
  const next = (() => { let d = addDays(t, 1); if (d.endsWith("-01-01")) d = addDays(d, 1); return d < FIRST_DAY ? FIRST_DAY : d; })();
  if (!old.at || !old.days.length) return makePlan({ start: next, days: 45, by: "Auto plan" }).catch(() => null);
  if ((old.v ?? 1) < PLAN_V) return makePlan({ replan: true, start: old.start >= next ? old.start : next, days: 45, by: "Area planner" }).catch(() => null);
  return null;
}

/** Every morning (Jobber cron, before anyone starts): each lead's day in the shortest driving order from the start address. */
export async function reorderToday() {
  await ensurePlan();
  const t = today();
  const doc = await getPlan();
  for (const d of doc.days.filter((x) => x.date === t)) await reorderDay(t, d.lead, null, "Morning re-order").catch(() => {});
}

/** Which lead's crew installed each house (the Jobber install visit's assigned people, or its crew), so the same
    crew can take it down (chris, 2027-01-01: "for the jobs the crew installed try to put those crews on the same takedown"). */
async function installersFor(stops: Stop[], leads: Lead[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const { getJobs } = await import("../jobs");
  const jobs = Object.values(await getJobs().catch(() => ({} as Record<string, import("../jobs").Job>)));
  const users = await listUsers().catch(() => [] as User[]);
  const first = (x?: string) => (x ?? "").toLowerCase().trim().split(/\s+/)[0];
  const byJobber = new Map<string, { names: string[]; crew?: string }>();
  for (const j of jobs) {
    if (j.source !== "jobber" || !j.jobberJobId || j.kind === "takedown" || j.kind === "fix") continue;
    const cur = byJobber.get(j.jobberJobId) ?? { names: [] };
    cur.names.push(...j.assignedNames); cur.crew ||= j.crew;
    byJobber.set(j.jobberJobId, cur);
  }
  const leadNames = leads.map((l) => {
    const u = users.find((x) => x.name.toLowerCase() === l.name.toLowerCase() || x.jobberName?.toLowerCase() === l.name.toLowerCase());
    return { id: l.id, crew: l.crew, names: [l.name, u?.name, u?.jobberName].filter(Boolean).map((n) => n!.toLowerCase().trim()) };
  });
  for (const st of stops) {
    const v = st.jobberJobId ? byJobber.get(st.jobberJobId) : undefined;
    if (!v) continue;
    const assigned = v.names.map((n) => n.toLowerCase().trim());
    const hit = leadNames.find((l) => assigned.some((a) => l.names.includes(a)))
      ?? leadNames.find((l) => assigned.some((a) => l.names.some((n) => first(n) === first(a))))
      ?? (v.crew ? leadNames.find((l) => l.crew === v.crew) : undefined);
    if (hit) out.set(st.id, hit.id);
  }
  return out;
}

/* ---------- Grouping by area ----------
   1. Territories: the season's houses are cut into one compact area per lead (straight cuts across the map, each
      area about the same amount of work), so every lead works the same part of the map all season.
   2. Days: each area is cut again into day-sized neighborhoods (a full day of work and driving, at most maxStops).
   3. Order: a lead's days run neighborhood to next-door neighborhood, starting nearest the shop, and each day's
      houses are in driving order. Houses with no map point join the neighborhood with the same ZIP code. */
type AStop = PStop & { zip?: string; pref?: string };
/** How many of the day's 10 a house uses: a big job (over 1.5 hours on site) counts as 2, over 3 hours as 3. */
const slots = (x: { minutes: number }) => (x.minutes > 180 ? 3 : x.minutes > 90 ? 2 : 1);
const used = (xs: { minutes: number }[]) => xs.reduce((n, x) => n + slots(x), 0);
const dayCost = (xs: AStop[], home: P | null) => {
  if (!xs.length) return 0;
  const o = orderStops(home, xs.map((x) => ({ ...x })));
  let t = 0, prev = home;
  for (const x of o) { t += driveMin(prev, x.pt) + x.minutes; prev = x.pt ?? prev; }
  return t;
};
/** Cut a set of houses in two along its longer side, at the point where `share` of the work is on the first side. */
function cut(xs: AStop[], share: number): [AStop[], AStop[]] {
  const lat = xs.map((x) => x.pt!.lat), lng = xs.map((x) => x.pt!.lng);
  const midLat = (Math.max(...lat) + Math.min(...lat)) / 2;
  const wide = (Math.max(...lng) - Math.min(...lng)) * Math.cos((midLat * Math.PI) / 180) > Math.max(...lat) - Math.min(...lat);
  const s = [...xs].sort((a, b) => (wide ? a.pt!.lng - b.pt!.lng : a.pt!.lat - b.pt!.lat));
  const total = s.reduce((n, x) => n + x.minutes, 0);
  let acc = 0, k = 0;
  while (k < s.length - 1 && acc + s[k].minutes / 2 < total * share) acc += s[k++].minutes;
  k = Math.max(1, Math.min(s.length - 1, k));
  return [s.slice(0, k), s.slice(k)];
}
/** One compact area per lead, each with work in proportion to that lead's weight (speed). */
function territories(xs: AStop[], w: number[]): AStop[][] {
  if (w.length <= 1 || xs.length <= 1) return [xs];
  const a = Math.floor(w.length / 2);
  const wl = w.slice(0, a).reduce((n, x) => n + x, 0), wt = w.reduce((n, x) => n + x, 0);
  const [l, r] = cut(xs, wl / wt);
  return [...territories(l, w.slice(0, a)), ...territories(r, w.slice(a))];
}
/** Full days of next-door houses: start at the edge of the area (so no house is stranded at the end), then keep
    adding the closest house to the day while the day still has time for it. Days come out full, so the season
    finishes as early as possible, and each day stays in one neighborhood. */
function neighborhoods(xs: AStop[], home: P | null, dayMinutes: number, maxStops: number): AStop[][] {
  const out: AStop[][] = [];
  const left = new Map(xs.map((x) => [x.id, x]));
  const cen = (g: AStop[]) => ({ lat: g.reduce((n, x) => n + x.pt!.lat, 0) / g.length, lng: g.reduce((n, x) => n + x.pt!.lng, 0) / g.length });
  const mid = xs.length ? cen(xs) : null;
  while (left.size) {
    let seed: AStop | null = null, far = -1;
    for (const x of left.values()) { const d = mid ? meters(mid, x.pt!) : 0; if (d > far) { far = d; seed = x; } }
    const day: AStop[] = [seed!]; left.delete(seed!.id);
    while (used(day) < maxStops && left.size) {
      const c = cen(day);
      const near = [...left.values()].map((x) => ({ x, d: Math.min(meters(c, x.pt!), ...day.map((y) => meters(y.pt!, x.pt!))) })).sort((p, q) => p.d - q.d).slice(0, 8);
      const pick = near.find(({ x }) => used([...day, x]) <= maxStops && dayCost([...day, x], home) <= dayMinutes);
      // Stay in the neighborhood (15 km), but a day that is still nearly empty reaches further rather than
      // sending a crew out for one far-off house.
      if (!pick || pick.d > (day.length < 4 ? 40000 : 15000)) break;
      day.push(pick.x); left.delete(pick.x.id);
    }
    out.push(day);
  }
  // A short day (under 4 houses and under half a day of work) is folded into the closest days that have room.
  const short = (g: AStop[]) => g.length < 4 && dayCost(g, home) < dayMinutes / 2;
  for (let i = out.length - 1; i >= 0; i--) {
    if (!short(out[i]) || out.length < 2) continue;
    const rest: AStop[] = [];
    for (const x of out[i]) {
      const to = out.map((g, k) => ({ g, k, d: k === i || !g.length ? Infinity : Math.min(...g.map((y) => meters(y.pt!, x.pt!))) }))
        .sort((p, q) => p.d - q.d).find(({ g, d }) => d < 40000 && used([...g, x]) <= maxStops && dayCost([...g, x], home) <= dayMinutes);
      if (to) to.g.push(x); else rest.push(x);
    }
    out[i] = rest;
  }
  return out.filter((g) => g.length);
}

/** A house the lead's own crew installed moves into that lead's area when it sits close to houses already there
    (within 3 km), and that lead doesn't end up with much more than their share of the work. */
function preferInstallers(areas: AStop[][], leads: string[], sp: (l: string) => number) {
  const NEAR = 3000;
  const total = areas.flat().reduce((n, x) => n + x.minutes, 0);
  const wt = areas.reduce((n, _, i) => n + sp(leads[i]), 0);
  const cap = (i: number) => (total * sp(leads[i])) / wt * 1.15;
  const load = areas.map((a) => a.reduce((n, x) => n + x.minutes, 0));
  const moves: { x: AStop; from: number; to: number; d: number }[] = [];
  areas.forEach((a, ai) => {
    for (const x of a) {
      const to = x.pref ? leads.indexOf(x.pref) : -1;
      if (to < 0 || to === ai || !areas[to]) continue;
      const d = Math.min(Infinity, ...areas[to].filter((y) => y.pref === x.pref || !y.pref).map((y) => meters(x.pt!, y.pt!)));
      if (d <= NEAR) moves.push({ x, from: ai, to, d });
    }
  });
  for (const m of moves.sort((a, b) => a.d - b.d)) {
    if (load[m.to] + m.x.minutes > cap(m.to)) continue;
    const k = areas[m.from].indexOf(m.x);
    if (k < 0) continue;
    areas[m.from].splice(k, 1); areas[m.to].push(m.x);
    load[m.from] -= m.x.minutes; load[m.to] += m.x.minutes;
  }
}

export function planAreas(o: { stops: AStop[]; leads: string[]; speed?: Record<string, number>; start: string; days: number; home: P | null; busy: Record<string, number>; s: Pick<Settings, "dayStart" | "dayMinutes" | "maxStops" | "workdays"> }) {
  const out: DayRoute[] = [];
  const unplaced: { id: string; why: string }[] = [];
  if (!o.leads.length) return { days: out, unplaced: o.stops.map((x) => ({ id: x.id, why: "No crew leads turned on" })) };
  const withPt = o.stops.filter((x) => x.pt), noPt = o.stops.filter((x) => !x.pt);
  // A quicker lead gets a bigger area (more work in the same days).
  const sp = (lead: string) => o.speed?.[lead] || 1;
  const areas = withPt.length ? territories(withPt, o.leads.slice(0, withPt.length).map(sp)) : [];
  preferInstallers(areas, o.leads, sp);
  const centroid = (g: AStop[]) => (g.length ? { lat: g.reduce((n, x) => n + x.pt!.lat, 0) / g.length, lng: g.reduce((n, x) => n + x.pt!.lng, 0) / g.length } : null);
  // Each lead's days, neighborhood to the next-door one, starting nearest the shop (or the area's edge).
  const perLead = areas.map((area, li) => {
    const v = sp(o.leads[li]);
    // On-site time shrinks with speed (driving doesn't); a quicker lead can take a house or two more.
    const scaled = area.map((x) => ({ ...x, minutes: Math.round(x.minutes / v) }));
    const hoods = neighborhoods(scaled, o.home, o.s.dayMinutes, Math.min(o.s.maxStops, MAX_A_DAY)).map((g) => g.map((x) => area.find((y) => y.id === x.id)!));
    const chain: AStop[][] = [];
    // Start at the shop, else the middle of all the season's houses (where the shop would be), never at an outlier.
    let at = o.home ?? centroid(withPt);
    const full = (g: AStop[]) => dayCost(g, o.home) >= o.s.dayMinutes * 0.6 || used(g) >= o.s.maxStops - 1;
    const left = [...hoods.filter(full)];
    const tail = hoods.filter((g) => !full(g));
    while (left.length) {
      let bi = 0;
      left.forEach((g, i) => { if (at && meters(at, centroid(g)!) < meters(at, centroid(left[bi])!)) bi = i; });
      const g = left.splice(bi, 1)[0];
      chain.push(g); at = centroid(g);
    }
    // Part days go at the end of the lead's run.
    chain.push(...tail);
    return chain;
  });
  // Houses with no map point: same ZIP as a neighborhood, else the lead with the least work, as their own day.
  // Else they get days of their own by ZIP code, given to the lead with the fewest days.
  const zipDays = new Map<string, AStop[][]>();
  for (const x of noPt) {
    const room = (g: AStop[]) => used([...g, x]) <= o.s.maxStops && g.reduce((n, y) => n + y.minutes + 15, 0) + x.minutes + 15 <= o.s.dayMinutes;
    const same = perLead.flat().find((g) => x.zip && g.some((y) => y.zip === x.zip) && room(g));
    if (same) { same.push(x); continue; }
    const key = x.zip || "none";
    const gs = zipDays.get(key) ?? [];
    const g = gs.find(room);
    if (g) g.push(x); else gs.push([x]);
    zipDays.set(key, gs);
  }
  for (const gs of zipDays.values()) for (const g of gs) {
    if (!perLead.length) { unplaced.push(...g.map((x) => ({ id: x.id, why: "No map point for this address" }))); continue; }
    const li = perLead.map((c, i) => ({ i, n: c.length / sp(o.leads[i]) })).sort((a, b) => a.n - b.n)[0].i;
    perLead[li].push(g);
  }
  // Lay the days onto each lead's workdays.
  const dates: string[] = [];
  for (let i = 0; i < o.days; i++) { const d = addDays(o.start, i); if (o.s.workdays.includes(new Date(`${d}T12:00:00Z`).getUTCDay())) dates.push(d); }
  perLead.forEach((chain, li) => {
    const lead = o.leads[li];
    let di = 0;
    for (const g of chain) {
      const need = dayCost(g.map((x) => ({ ...x, minutes: Math.round(x.minutes / sp(lead)) })), o.home);
      while (di < dates.length && o.s.dayMinutes - (o.busy[`${dates[di]}|${lead}`] ?? 0) < need * 0.5) di++;
      if (di >= dates.length) { unplaced.push(...g.map((x) => ({ id: x.id, why: "Didn't fit in the days planned" }))); continue; }
      out.push({ date: dates[di++], lead, stops: orderStops(o.home, g).map((x) => ({ id: x.id, start: "", end: "", driveMin: 0 })), driveMin: 0, minutes: 0 });
    }
  });
  return { days: out, unplaced };
}
