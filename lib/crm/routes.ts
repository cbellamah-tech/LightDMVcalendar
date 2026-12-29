import { list, loadMany, newId, nowIso, put } from "./db";
import { addDays, today } from "./dates";
import { totals } from "./money";
import { getSettings } from "./setup";
import { addressLine, clientName } from "./status";
import { pointsFor } from "./geo";
import { isTakedown } from "./takedown";
import { learnedMinutes, savedOnSite } from "./onsite";
import { minutesForTotal, planRoutes, plannerDefaults, type Crew, type Plan, type Stop } from "./planner";
import type { Job, Settings, Visit } from "./types";

/* Season-wide routing on CRM data: which jobs to place (takedowns by default, or any open job with no visit),
   how long each takes, the crews and where they start. planNow() previews; applyPlan() books the visits. */

export type PlanKind = "takedown" | "unscheduled";
/** Crews from Settings > Team > Crews; with none set up, each active field worker is a crew of one (so the planner works out of the box). */
type CrewDef = { id: string; name: string; memberIds: string[] };
export const crewDefs = (s: Settings, members: { id: string; name: string; role?: string; active?: boolean }[]): CrewDef[] => {
  const set = (s.crews ?? []).filter((c) => c.memberIds.length && (!s.planner?.crewIds?.length || s.planner.crewIds.includes(c.id)));
  if (set.length) return set;
  const field = members.filter((m) => m.active !== false && m.role === "worker");
  return field.length ? field.map((m) => ({ id: `m:${m.id}`, name: m.name, memberIds: [m.id] })) : [{ id: "crew1", name: "Crew 1", memberIds: [] }];
};
const crewsOf = (s: Settings, members: { id: string; name: string; role?: string; active?: boolean; skills?: string[] }[]): Crew[] =>
  crewDefs(s, members).map((c) => ({ id: c.id, name: c.name, skills: [...new Set(c.memberIds.flatMap((id) => members.find((m) => m.id === id)?.skills ?? []))] }));

export async function planNow(opts: { kind?: PlanKind; start?: string; days?: number }) {
  const s = await getSettings();
  const d = await loadMany(["jobs", "visits", "clients", "members", "quotes"]);
  const t = today();
  const start = opts.start && opts.start >= t ? opts.start : addDays(t, 1);
  const days = Math.min(Math.max(1, opts.days || 30), 120);
  const kind = opts.kind || "takedown";
  const cs = new Map(d.clients.map((c) => [c.id, c]));
  const done = new Set(d.visits.filter((v) => v.completedAt).map((v) => v.jobId));
  const jobs = d.jobs.filter((j) => j.status === "active" && !done.has(j.id) && (kind === "takedown" ? isTakedown(j.title) : !d.visits.some((v) => v.jobId === j.id)));
  // Size: the job's own minutes, else its total, else the client's latest install (a takedown's own total is often $0).
  const installTotal = (j: Job) => {
    const own = totals(j, s).total;
    if (own > 0) return own;
    const prev = d.jobs.filter((x) => x.clientId === j.clientId && x.id !== j.id && !isTakedown(x.title)).sort((a, b) => (b.startDate || b.createdAt).localeCompare(a.startDate || a.createdAt))[0];
    if (prev) return totals(prev, s).total;
    const q = d.quotes.filter((x) => x.clientId === j.clientId && ["approved", "converted"].includes(x.status)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    return q ? totals(q, s).total : 0;
  };
  const props = jobs.map((j) => { const c = cs.get(j.clientId); return c?.properties.find((p) => p.id === j.propertyId) || c?.properties[0]; });
  const pts = await pointsFor(props.map((p) => ({ address: addressLine(p), lat: p?.lat, lng: p?.lng })));
  const homeAddr = s.planner?.startAddress || addressLine(s.company.address);
  const [home] = await pointsFor([{ address: homeAddr }]);
  // Learned time on site (finished visits of this kind and size) wins over the set price bands once there are enough.
  const learned = await savedOnSite().catch(() => null);
  const sizeMin = (j: Job) => { const t = installTotal(j); return learnedMinutes(learned, isTakedown(j.title) ? "takedown" : "install", t) ?? minutesForTotal(t, s.planner); };
  const stops: Stop[] = jobs.map((j, i) => ({
    id: j.id, pt: pts[i], minutes: j.minutes || sizeMin(j), starred: !!cs.get(j.clientId)?.starred,
    from: j.window?.from && j.window.from > start ? j.window.from : undefined, to: j.window?.to, after: j.window?.after,
  }));
  // Time already booked on each crew's days (other work) comes off the day.
  const crews = crewsOf(s, d.members);
  const busy: Record<string, number> = {};
  for (const v of d.visits) {
    if (v.completedAt || v.date < start || jobs.some((j) => j.id === v.jobId)) continue;
    const crew = crews.find((c) => (s.crews ?? []).find((x) => x.id === c.id)?.memberIds.some((m) => v.assignees.includes(m)));
    if (!crew || !v.startTime || !v.endTime) continue;
    const [a, b] = [v.startTime, v.endTime].map((x) => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5)));
    busy[`${v.date}|${crew.id}`] = (busy[`${v.date}|${crew.id}`] ?? 0) + Math.max(0, b - a);
  }
  const plan = planRoutes({ stops, crews, start, days, home, settings: s.planner, busy });
  const info = Object.fromEntries(jobs.map((j, i) => { const c = cs.get(j.clientId); return [j.id, { jobNum: j.num, title: j.title, clientName: clientName(c), bin: c?.bin, address: addressLine(props[i]), minutes: stops[i].minutes, starred: stops[i].starred, window: j.window?.text, located: !!pts[i] }]; }));
  return { plan, info, crews: crews.map((c) => ({ id: c.id, name: c.name, skills: c.skills })), start, days, kind, settings: plannerDefaults(s.planner), missingPoints: stops.filter((x) => !x.pt).length, homeFound: !!home };
}

/** Books the plan: each job's open visit moves to its day, time and crew (or a visit is made). */
export async function applyPlan(plan: Plan, who: string) {
  const s = await getSettings();
  const d = await loadMany(["jobs", "visits", "members"]);
  const defs = crewDefs(s, d.members);
  let n = 0;
  for (const day of plan.days) {
    const crew = defs.find((c) => c.id === day.crewId);
    if (!crew) continue;
    for (const st of day.stops) {
      const j = d.jobs.find((x) => x.id === st.id);
      if (!j) continue;
      const open = d.visits.find((v) => v.jobId === j.id && !v.completedAt);
      const v: Visit = open ? { ...open, date: day.date, startTime: st.start, endTime: st.end, assignees: crew.memberIds } :
        { id: newId("vi_"), jobId: j.id, clientId: j.clientId, title: j.title, date: day.date, startTime: st.start, endTime: st.end, assignees: crew.memberIds, instructions: j.instructions, kind: "visit", manual: true, createdAt: nowIso() };
      await put("visits", { ...v, planned: true });
      n++;
    }
  }
  const { logActivity } = await import("./save");
  await logActivity("planned", `Route planner booked ${n} visit${n === 1 ? "" : "s"} across ${plan.days.length} crew day${plan.days.length === 1 ? "" : "s"}`, undefined, undefined, who);
  return { booked: n };
}

/** Planned work that wasn't finished rolls to the next workday on its own (once a day, from the home page). */
export async function rollForward() {
  const s = await getSettings();
  const t = today();
  const wd = plannerDefaults(s.planner).workdays;
  let next = t;
  while (!wd.includes(new Date(next + "T12:00:00Z").getUTCDay())) next = addDays(next, 1);
  let n = 0;
  for (const v of (await list("visits")).filter((v) => v.planned && !v.completedAt && v.date < t)) { await put("visits", { ...v, date: next, rolled: (v.rolled ?? 0) + 1 }); n++; }
  return n;
}
