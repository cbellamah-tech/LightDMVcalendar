import { kvGetMany, kvUpdate } from "../store";
import type { Checklist } from "../jobs";
import { meters, type P } from "../crm/planner";
import { dayView, leadFor } from "./plan";
import { timesOf, type C } from "./times";
export { timesOf };

/* Takedown times from the crew lead's phone GPS (the same pings that move the office map).
   Arrive = the first ping within reach of the house. Finish = the checklist marked done, else the first ping
   well away from the house after arriving. A crew that comes back before finishing clears the "left" time. */
const NEAR = 120, AWAY = 300; // meters
export const timesFor = async (ids: string[]) =>
  (await kvGetMany<C>(ids.map((id) => `ldmv:check:${id}`))).map(timesOf);

/** Called after each GPS ping from a crew lead's phone on a takedown day. */
export async function gpsPing(sess: { uid: string; name: string; role: string; crew?: string }, p: P & { acc?: number }, date: string) {
  if (p.acc != null && p.acc > 250) return; // too rough to tell one house from the next
  const h = Number(new Date().toLocaleString("en-US", { hour: "numeric", hour12: false, timeZone: "America/New_York" }));
  if (h < 6 || h >= 20) return; // crews work days: a phone near a house at night isn't a takedown
  const { lead } = await leadFor(sess);
  if (!lead) return;
  const day = await dayView(lead.id, date);
  const here = day.stops.filter((s) => s.pt).map((s) => ({ s, m: meters(p, s.pt as P) }));
  if (!here.length) return;
  const now = Date.now();
  const near = here.reduce((a, b) => (b.m < a.m ? b : a));
  const checks = await kvGetMany<C>(here.map((h) => `ldmv:check:${h.s.id}`));
  await Promise.all(here.map(async (h, i) => {
    const c = checks[i];
    const isNear = h === near && h.m <= NEAR + Math.min(p.acc ?? 0, 60);
    const arrive = isNear && !c?.gpsArriveAt && !c?.completedAt;
    const left = !isNear && h.m > AWAY && c?.gpsArriveAt && !c.gpsLeftAt && !c.completedAt;
    const back = isNear && c?.gpsLeftAt && !c.completedAt;
    if (!arrive && !left && !back) return;
    await kvUpdate<Checklist>(`ldmv:check:${h.s.id}`, { jobId: h.s.id, kind: "takedown", items: {}, rev: 0 }, (x) => {
      if (arrive && !x.gpsArriveAt) x.gpsArriveAt = now;
      if (left && x.gpsArriveAt && !x.gpsLeftAt) x.gpsLeftAt = now;
      if (back) delete x.gpsLeftAt;
    });
  }));
}
