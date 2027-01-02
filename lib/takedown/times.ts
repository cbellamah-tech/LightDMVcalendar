/* Arrive, finish and minutes on site for one takedown, from its checklist (GPS times first). */
export type TdTimes = { arriveAt: number | null; finishAt: number | null; minutes: number | null; gps: boolean };
export type C = { arrivedAt?: number; completedAt?: number; gpsArriveAt?: number; gpsLeftAt?: number };

export function timesOf(c: C | null | undefined): TdTimes {
  // Only the crew lead's GPS on the scheduled day counts as arriving (anyone opening or tapping the checklist, an owner
  // looking at it at night included, is not an arrival).
  const arriveAt = c?.gpsArriveAt ?? null;
  const finishAt = c?.completedAt ?? c?.gpsLeftAt ?? null;
  const minutes = arriveAt && finishAt && finishAt > arriveAt ? Math.round((finishAt - arriveAt) / 60000) : null;
  return { arriveAt, finishAt, minutes, gps: !!c?.gpsArriveAt };
}


const clock = (ms: number) => new Date(ms).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
export const dur = (m: number) => (m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m} min`);
/** "Arrived 9:12 AM · Done 10:40 AM · Takedown 1h 28m", or what's known so far. */
export function timesLabel(t: TdTimes | null | undefined) {
  if (!t?.arriveAt) return null;
  return [`Arrived ${clock(t.arriveAt)}`, t.finishAt ? `Done ${clock(t.finishAt)}` : null, t.minutes != null ? `Takedown ${dur(t.minutes)}` : null].filter(Boolean).join(" · ");
}
