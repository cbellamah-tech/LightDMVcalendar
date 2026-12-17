/* Plain calendar dates as yyyy-mm-dd strings, so a visit on the 5th stays on the 5th in every time zone.
   "Today" is the business's local day (America/New_York unless CRM_TZ says otherwise). */

export const TZ = process.env.CRM_TZ || process.env.NEXT_PUBLIC_CRM_TZ || "America/New_York";

export function today(tz = TZ): string {
  return ymdIn(new Date(), tz);
}
export function ymdIn(d: Date, tz = TZ): string {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
  return p; // en-CA gives yyyy-mm-dd
}
export const parse = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1));
};
export const fmt = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (ymd: string, n: number) => { const d = parse(ymd); d.setUTCDate(d.getUTCDate() + n); return fmt(d); };
export const addMonths = (ymd: string, n: number) => {
  const d = parse(ymd);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + n);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return fmt(d);
};
export const dow = (ymd: string) => parse(ymd).getUTCDay();
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86400000);
export const startOfWeek = (ymd: string) => addDays(ymd, -dow(ymd));
export const startOfMonth = (ymd: string) => ymd.slice(0, 8) + "01";
export const endOfMonth = (ymd: string) => addDays(addMonths(startOfMonth(ymd), 1), -1);
export const isYmd = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s);

/** The first day of the fiscal year that holds `ymd`. */
export function fiscalYearStart(ymd: string, startMonth = 1) {
  const y = Number(ymd.slice(0, 4));
  const m = Number(ymd.slice(5, 7));
  const year = m >= startMonth ? y : y - 1;
  return `${year}-${String(startMonth).padStart(2, "0")}-01`;
}

export function niceDate(ymd?: string | null, withYear = false) {
  if (!ymd) return "";
  const d = parse(ymd.slice(0, 10));
  return d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) });
}
export function niceTime(hm?: string) {
  if (!hm) return "";
  const [h, m] = hm.split(":").map(Number);
  const ap = h >= 12 ? "pm" : "am";
  const hh = h % 12 || 12;
  return m ? `${hh}:${String(m).padStart(2, "0")}${ap}` : `${hh}${ap}`;
}

/** Every date a recurring rule lands on, from start, capped at `max` dates and the given horizon. */
export function occurrences(start: string, rule: { freq: string; interval: number; weekdays?: number[]; until?: string; count?: number }, horizon: string, max = 400): string[] {
  const out: string[] = [];
  const iv = Math.max(1, Math.floor(rule.interval || 1));
  const end = rule.until && rule.until < horizon ? rule.until : horizon;
  const cap = Math.min(max, rule.count || max);
  if (rule.freq === "weekly") {
    const days = rule.weekdays?.length ? [...rule.weekdays].sort() : [dow(start)];
    let week = startOfWeek(start);
    for (let guard = 0; guard < 2000 && out.length < cap; guard++) {
      for (const wd of days) {
        const d = addDays(week, wd);
        if (d < start) continue;
        if (d > end || out.length >= cap) return out;
        out.push(d);
      }
      week = addDays(week, 7 * iv);
      if (week > end) break;
    }
    return out;
  }
  for (let i = 0; out.length < cap && i < 5000; i++) {
    const d = rule.freq === "daily" ? addDays(start, i * iv) : rule.freq === "monthly" ? addMonths(start, i * iv) : addMonths(start, i * iv * 12);
    if (d > end) break;
    out.push(d);
  }
  return out;
}
