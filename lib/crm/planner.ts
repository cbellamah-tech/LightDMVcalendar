import { addDays } from "./dates";
import type { PlannerSettings } from "./types";

/* The route planner. Given the work to place (each with a map point, a size in minutes and any window the client
   asked for) and the crews, it fills each crew's day with nearby stops: the stop with the nearest deadline (or a
   starred client) seeds the day, then the closest stops that still fit join it, up to the day's time and stop
   limits. A big job takes most of a day by its own minutes, so it is never stacked with five others. Each day's
   stops are then put in driving order, starred clients first. Work that doesn't fit rolls to the next workday.
   Pure: no database here, so it can be tested and reused for any season-wide work. */

export type P = { lat: number; lng: number };
export type Stop = { id: string; pt: P | null; minutes: number; from?: string; to?: string; after?: string; starred?: boolean; skill?: string; fixedDate?: string; fixedCrew?: string };
export type Crew = { id: string; name: string; skills: string[]; speed?: number };
export type PlannedStop = { id: string; start: string; end: string; driveMin: number };
export type PlannedDay = { date: string; crewId: string; stops: PlannedStop[]; minutes: number; driveMin: number };
export type Plan = { days: PlannedDay[]; unplaced: { id: string; why: string }[] };

export const DEFAULT_BANDS = [{ upTo: 1400, minutes: 30 }, { upTo: 2500, minutes: 60 }, { upTo: 4000, minutes: 90 }, { upTo: 6000, minutes: 120 }];
export const plannerDefaults = (p?: PlannerSettings) => ({ dayStart: p?.dayStart || "08:30", dayMinutes: p?.dayMinutes || 540, maxStops: p?.maxStops || 10, workdays: p?.workdays?.length ? p.workdays : [1, 2, 3, 4, 5, 6], bands: p?.bands?.length ? [...p.bands].sort((a, b) => a.upTo - b.upTo) : DEFAULT_BANDS, perThousandOver: p?.perThousandOver ?? 20 });

/** On-site minutes for a job of this size: the band it falls in, then a set amount per $1,000 past the last band. */
export function minutesForTotal(total: number, p?: PlannerSettings) {
  const d = plannerDefaults(p);
  const b = d.bands.find((x) => total <= x.upTo);
  if (b) return b.minutes;
  const last = d.bands[d.bands.length - 1];
  return Math.round(last.minutes + Math.max(0, (total - last.upTo) / 1000) * d.perThousandOver);
}

const R = 6371000, rad = Math.PI / 180;
export const meters = (a: P, b: P) => { const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad), y = (b.lat - a.lat) * rad; return Math.sqrt(x * x + y * y) * R; };
/** Driving minutes, roughly: road distance ~1.35x straight line at ~25 mph average, plus 3 minutes to park and walk up. */
export const driveMin = (a: P | null, b: P | null) => (!a || !b ? 15 : Math.round((meters(a, b) * 1.35) / 11.2 / 60 + 3));
const hm = (t: string) => { const [h, m] = t.split(":").map(Number); return h * 60 + (m || 0); };
const fmt = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(Math.round(m % 60)).padStart(2, "0")}`;
const dow = (d: string) => new Date(d + "T12:00:00Z").getUTCDay();

/** Open-path order: nearest neighbour then 2-opt, from the start point. Starred stops go first (in their own best order). */
export function orderStops<T extends { pt: P | null; starred?: boolean }>(from: P | null, xs: T[]): T[] {
  const plan = (start: P | null, list: T[]) => {
    const left = [...list], out: T[] = [];
    let cur = start;
    while (left.length) { let bi = 0; for (let i = 1; i < left.length; i++) if (driveMin(cur, left[i].pt) < driveMin(cur, left[bi].pt)) bi = i; cur = left[bi].pt ?? cur; out.push(left.splice(bi, 1)[0]); }
    for (let improved = true, n = 0; improved && n < 30; n++) {
      improved = false;
      const pts = [start, ...out.map((x) => x.pt)];
      for (let i = 1; i < pts.length - 1; i++) for (let k = i + 1; k < pts.length; k++) {
        const before = driveMin(pts[i - 1], pts[i]) + (k + 1 < pts.length ? driveMin(pts[k], pts[k + 1]) : 0);
        const after = driveMin(pts[i - 1], pts[k]) + (k + 1 < pts.length ? driveMin(pts[i], pts[k + 1]) : 0);
        if (after + 0.5 < before) { out.splice(i - 1, k - i + 1, ...out.slice(i - 1, k).reverse()); pts.splice(i, k - i + 1, ...pts.slice(i, k + 1).reverse()); improved = true; }
      }
    }
    return out;
  };
  const star = xs.filter((x) => x.starred), rest = xs.filter((x) => !x.starred);
  const a = plan(from, star);
  return [...a, ...plan(a.length ? a[a.length - 1].pt : from, rest)];
}

export function planRoutes(input: { stops: Stop[]; crews: Crew[]; start: string; days: number; home: P | null; settings?: PlannerSettings; busy?: Record<string, number> }): Plan {
  const cfg = plannerDefaults(input.settings);
  const left = new Map(input.stops.map((s) => [s.id, s]));
  const out: PlannedDay[] = [];
  const unplaced: Plan["unplaced"] = [];
  if (!input.crews.length) return { days: [], unplaced: input.stops.map((s) => ({ id: s.id, why: "No crews set up (Settings > Team > Crews)" })) };
  for (let i = 0; i < input.days && left.size; i++) {
    const date = addDays(input.start, i);
    if (!cfg.workdays.includes(dow(date))) continue;
    for (const crew of input.crews) {
      const fits = (s: Stop) => (!s.from || s.from <= date) && (!s.fixedDate || s.fixedDate === date) && (!s.fixedCrew || s.fixedCrew === crew.id);
      const pool = [...left.values()].filter(fits);
      if (!pool.length) continue;
      const cap = cfg.dayMinutes - (input.busy?.[`${date}|${crew.id}`] ?? 0);
      if (cap < 30) continue;
      // Seed: fixed to today, then the nearest deadline, starred, matching skill, the biggest job (so big ones get a day of their own first).
      const skillOk = (s: Stop) => !s.skill || crew.skills.some((k) => k.toLowerCase() === s.skill!.toLowerCase());
      const score = (s: Stop) => [s.fixedDate === date ? 0 : 1, s.to || "9999", s.starred ? 0 : 1, skillOk(s) ? 0 : 1, -s.minutes] as const;
      const seed = [...pool].sort((a, b) => { const x = score(a), y = score(b); for (let k = 0; k < x.length; k++) if (x[k] !== y[k]) return x[k] < y[k] ? -1 : 1; return 0; })[0];
      const day: Stop[] = [seed];
      let used = seed.minutes + driveMin(input.home, seed.pt);
      left.delete(seed.id);
      while (day.length < cfg.maxStops) {
        const last = day[day.length - 1];
        let best: Stop | null = null, bestCost = Infinity;
        for (const s of left.values()) {
          if (!fits(s) || !skillOk(s) && s.skill) continue;
          const d = driveMin(last.pt, s.pt);
          // Must-do-soon work and starred clients are pulled in a little more eagerly.
          const cost = d - (s.to && s.to <= addDays(date, 2) ? 20 : 0) - (s.starred ? 5 : 0);
          if (used + d + s.minutes <= cap && cost < bestCost) { best = s; bestCost = cost; }
        }
        if (!best) break;
        used += driveMin(last.pt, best.pt) + best.minutes;
        day.push(best); left.delete(best.id);
      }
      const ordered = orderStops(input.home, day);
      let t = hm(cfg.dayStart), prev = input.home, drive = 0;
      const stops: PlannedStop[] = ordered.map((s) => {
        const d = driveMin(prev, s.pt); drive += d; t += d;
        if (s.after && t < hm(s.after)) t = hm(s.after);
        const st = t; t += s.minutes; prev = s.pt;
        return { id: s.id, start: fmt(st), end: fmt(t), driveMin: d };
      });
      out.push({ date, crewId: crew.id, stops, minutes: used, driveMin: drive });
    }
  }
  for (const s of left.values()) unplaced.push({ id: s.id, why: s.to && s.to < addDays(input.start, input.days) ? "Couldn't fit before the date the client asked for" : "Didn't fit in the days planned" });
  return { days: out, unplaced };
}

/* "First week of January", "end of March", "1/4/2026 after 10 am", "after Jan 15", "by 2/1": what the client asked for. */
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
export function parseWindow(text: string, seasonStart: string): { from?: string; to?: string; after?: string; text: string } {
  const t = text.toLowerCase();
  const y0 = Number(seasonStart.slice(0, 4));
  const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  const yearFor = (m: number) => (ymd(y0, m, 28) < seasonStart ? y0 + 1 : y0);
  const last = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
  const after = t.match(/after\s+(\d{1,2})(?::(\d\d))?\s*(am|pm)?/);
  const time = after && !/after\s+\d{1,2}\/|after\s+(jan|feb|mar)/.test(t) ? `${String((Number(after[1]) % 12) + (after[3] === "pm" ? 12 : 0)).padStart(2, "0")}:${after[2] || "00"}` : undefined;
  const md = t.match(/(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?/);
  if (md) {
    const m = Number(md[1]), d = Number(md[2]);
    const y = md[3] ? (Number(md[3]) < 100 ? 2000 + Number(md[3]) : Number(md[3])) : yearFor(m);
    const day = ymd(y, m, d);
    if (/\bafter\b|\bstarting\b|\bfrom\b/.test(t.slice(0, t.indexOf(md[0]))) && !time) return { from: addDays(day, 1), text };
    if (/\bby\b|\bbefore\b/.test(t.slice(0, t.indexOf(md[0])))) return { to: day, text };
    return { from: day, to: day, after: time, text };
  }
  const mi = MONTHS.findIndex((m) => t.includes(m));
  if (mi >= 0) {
    const m = mi + 1, y = yearFor(m), end = last(y, m);
    const dm = t.slice(t.indexOf(MONTHS[mi])).match(/^[a-z]+\.?\s+(\d{1,2})(st|nd|rd|th)?\b/);
    if (dm && Number(dm[1]) >= 1 && Number(dm[1]) <= end) {
      const day = ymd(y, m, Number(dm[1])), pre = t.slice(0, t.indexOf(MONTHS[mi]));
      if (/\bby\b|\bbefore\b/.test(pre)) return { to: day, text };
      if (/\bafter\b|\bstarting\b|\bfrom\b/.test(pre) && !time) return { from: addDays(day, 1), text };
      return { from: day, to: day, after: time, text };
    }
    const n = t.match(/(first|1st|second|2nd|third|3rd|fourth|4th|last)\s+week/);
    if (n) { const w = { first: 0, "1st": 0, second: 1, "2nd": 1, third: 2, "3rd": 2, fourth: 3, "4th": 3, last: -1 }[n[1]]!; const from = w < 0 ? end - 6 : 1 + w * 7; return { from: ymd(y, m, from), to: ymd(y, m, Math.min(end, from + 6)), text }; }
    if (/\bend\b|\blate\b/.test(t)) return { from: ymd(y, m, end - 9), to: ymd(y, m, end), text };
    if (/\bmid\b|middle/.test(t)) return { from: ymd(y, m, 10), to: ymd(y, m, 20), text };
    if (/\bearly\b|beginning|start/.test(t)) return { from: ymd(y, m, 1), to: ymd(y, m, 10), text };
    if (/\bafter\b/.test(t)) return { from: ymd(y, m, last(y, m)), text };
    if (/\bby\b|before/.test(t)) return { to: ymd(y, m, 1), text };
    return { from: ymd(y, m, 1), to: ymd(y, m, end), text };
  }
  return { text };
}
