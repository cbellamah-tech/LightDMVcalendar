import { kvGet, kvGetPrefix } from "../store";
import { get, list } from "./db";
import { jid } from "./jobberImport";
import type { Client, Job } from "./types";

/* The bridge between the CRM and the rest of the Light DMV app, so the same customer and the same job link to
   each other everywhere: CRM client <-> Customer history household, CRM job <-> crew checklist (the app's Jobber
   visits). Everything here is optional: outside the Light DMV app these return nothing. */

const HOUSE = "ldmv:cx:h:"; // household -> its Jobber and GoHighLevel record ids (lib/customers.ts)
type Members = { jc: string[]; gc: string[]; jq: string[]; jj: string[] };
const digits = (x?: string) => (x || "").replace(/\D/g, "").slice(-10);

let rev: { at: number; byJc: Map<string, string> } | null = null;
async function householdsByJobberClient() {
  if (rev && Date.now() - rev.at < 60_000) return rev.byJc;
  const byJc = new Map<string, string>();
  for (const [k, m] of await kvGetPrefix<Members>(HOUSE)) for (const jc of m?.jc ?? []) byJc.set(jc, k.slice(HOUSE.length));
  rev = { at: Date.now(), byJc };
  return byJc;
}

/** The Customer history household for a CRM client: by its Jobber id, else by phone or email. */
export async function householdForClient(c: Client): Promise<string | undefined> {
  try {
    const jc = c.importedFrom?.startsWith("jobber:") ? c.importedFrom.slice(7) : "";
    if (jc) { const h = (await householdsByJobberClient()).get(jc); if (h) return h; }
    const { loadIndex } = await import("../customers");
    const rows = await loadIndex();
    const ph = [c.phone, c.phone2].map(digits).filter((x) => x.length === 10);
    const em = [c.email, c.email2].map((x) => (x || "").toLowerCase().trim()).filter(Boolean);
    return rows.find((r) => (ph.length && ph.includes(digits(r.phone))) || (em.length && em.includes((r.email || "").toLowerCase())))?.id;
  } catch { return undefined; }
}

/** The CRM client for a Customer history household: its Jobber client, else a phone or email match. */
export async function clientForHousehold(household: string, phone?: string, email?: string): Promise<string | undefined> {
  const m = await kvGet<Members>(HOUSE + household);
  for (const jc of m?.jc ?? []) { const id = jid("c_", jc); if (await get("clients", id)) return id; }
  const ph = digits(phone), em = (email || "").toLowerCase().trim();
  if (!ph && !em) return undefined;
  return (await list("clients")).find((c) => !c.archived && ((ph.length === 10 && [c.phone, c.phone2].map(digits).includes(ph)) || (em && [c.email, c.email2].some((x) => (x || "").toLowerCase() === em))))?.id;
}

/** The CRM job for a Jobber job id (crew checklists know their Jobber job). */
export async function crmJobForJobber(jobberJobId?: string): Promise<string | undefined> {
  if (!jobberJobId) return undefined;
  const id = jid("j_", jobberJobId);
  return (await get("jobs", id)) ? id : undefined;
}

export type CrewVisit = { id: string; start: string; kind: string; crew?: string; done: boolean; photos: number; receipts: number; receiptTotal: number };

/** The crew checklists (install, takedown, fix visits from Jobber) for a CRM job that came from Jobber. */
export async function crewVisitsForJob(job: Job): Promise<CrewVisit[]> {
  const jj = job.importedFrom?.startsWith("jobber:") ? job.importedFrom.slice(7) : "";
  if (!jj) return [];
  try {
    const { getJobs, getChecklists } = await import("../jobs");
    const { getAllExpenses, expenseTotal } = await import("../expenses");
    const all = Object.values(await getJobs()).filter((v) => v.jobberJobId === jj).sort((a, b) => a.start.localeCompare(b.start));
    if (!all.length) return [];
    const [cs, ex] = await Promise.all([getChecklists(all), getAllExpenses()]);
    return all.map((v, i) => ({
      id: v.id, start: v.start, kind: v.kind, crew: v.crew, done: !!cs[i].completedAt || !!v.doneInJobber,
      photos: Object.values(cs[i].items).reduce((n, e) => n + (e.photos?.length ?? 0), 0),
      receipts: ex[v.id]?.items.length ?? 0, receiptTotal: expenseTotal(ex[v.id]),
    }));
  } catch { return []; }
}
