import { randomBytes, timingSafeEqual } from "node:crypto";
import { kvGet, kvGetPrefix, kvSet } from "../store";
import { later } from "../background";
import { meta } from "./db";
import { getSettings } from "./setup";

/* Keeps the CRM filled from Jobber without anyone pressing Import: the first time an owner opens the CRM, and
   again every day (the Jobber cron). Each run reads for ~40 seconds and hands the rest to a fresh run of itself,
   so a long history never hits the time limit. Records edited in the CRM keep the CRM's copy (see
   buildFromJobber). A CRM holding the made-up sample data is left alone until someone erases it. */

const LOCK = "crm:meta:jobberSyncLock";
const KEY = "crm:meta:jobberSyncKey";
const DAY = 20 * 3600_000;

type State = { phase: string; finishedAt?: string; startedAt?: string; error?: string };

async function runKey() {
  let k = await kvGet<string>(KEY);
  if (!k) { k = randomBytes(24).toString("hex"); await kvSet(KEY, k); }
  return k;
}
export async function checkSyncKey(header: string | null) {
  const k = await kvGet<string>(KEY);
  const got = header?.replace(/^Bearer\s+/i, "").trim();
  return !!k && !!got && got.length === k.length && timingSafeEqual(Buffer.from(got), Buffer.from(k));
}

/** Is there anything to read (Jobber connected, or the Customers page's copy of Jobber)? */
async function haveSource() {
  try {
    const { isConnected } = await import("../jobber");
    if (await isConnected()) return true;
  } catch { /* no Jobber in this install */ }
  const { JC } = await import("../cxJobber");
  return (await kvGetPrefix(JC)).length > 0;
}

/** Why the automatic refresh is or isn't running, for the CRM's Home and Settings. */
export async function syncStatus() {
  const [st, s] = await Promise.all([meta.get<State>("import:jobber"), getSettings()]);
  return { state: st ?? null, sample: !!s.sampleData, running: Date.now() - ((await kvGet<number>(LOCK)) ?? 0) < 90_000 };
}

/** Start (or continue) a Jobber refresh in the background when one is due. Returns whether it started. */
export async function kickCrmSync(origin: string, force = false): Promise<boolean> {
  const s = await getSettings();
  if (s.sampleData) return false;
  const lock = await kvGet<number>(LOCK);
  if (lock && Date.now() - lock < 90_000) return false;
  const st = await meta.get<State>("import:jobber");
  const unfinished = !!st && st.phase !== "done";
  const stale = !st || !st.finishedAt || Date.now() - Date.parse(st.finishedAt) > DAY;
  if (!force && !unfinished && !stale) return false;
  if (!(await haveSource())) return false;
  await kvSet(LOCK, Date.now());
  later("crm-jobber", async () => {
    let more = false;
    try {
      const { jobberImportStep } = await import("./jobberImport");
      const r = await jobberImportStep(!unfinished);
      more = r.phase !== "done" && !r.error;
    } finally { await kvSet(LOCK, 0); }
    if (more) await fetch(`${origin}/api/crm/sync`, { method: "POST", headers: { authorization: `Bearer ${await runKey()}` }, signal: AbortSignal.timeout(10_000) }).catch(() => {});
  });
  return true;
}

/** The runner hands off to itself: continue an unfinished refresh. */
export async function continueCrmSync(origin: string) {
  const lock = await kvGet<number>(LOCK);
  if (lock && Date.now() - lock < 90_000) return false;
  await kvSet(LOCK, Date.now());
  later("crm-jobber", async () => {
    let more = false;
    try {
      const { jobberImportStep } = await import("./jobberImport");
      const r = await jobberImportStep(false);
      more = r.phase !== "done" && !r.error;
    } finally { await kvSet(LOCK, 0); }
    if (more) await fetch(`${origin}/api/crm/sync`, { method: "POST", headers: { authorization: `Bearer ${await runKey()}` }, signal: AbortSignal.timeout(10_000) }).catch(() => {});
  });
  return true;
}
