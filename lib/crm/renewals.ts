import { loadMany, newId } from "./db";
import { today } from "./dates";
import { totals } from "./money";
import { getSettings } from "./setup";
import { saveRecord, logActivity } from "./save";
import { clientName, addressLine } from "./status";
import { isTakedown } from "./takedown";
import type { Job, LineItem, Quote } from "./types";

/* Renewal quotes: every client whose lights went up this season gets a draft quote for next season, copied from
   what they had (their latest install job, else their approved quote), with an optional returning-client discount.
   Drafts only: nothing is sent until someone sends them (one at a time or ticked in bulk on Quotes). A client who
   already has a renewal for that season is skipped, so running it twice makes no duplicates. */

const SKIP = /deposit|sales tax|\btax\b|takedown|take down|removal/i;
const seasonStart = (t: string) => { const y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7)); return `${m >= 8 ? y : y - 1}-08-01`; };

export type Renewal = { clientId: string; clientName: string; address: string; from: string; fromId: string; fromCol: "jobs" | "quotes"; lines: number; lastTotal: number; has?: string };

export async function renewalCandidates() {
  const s = await getSettings();
  const t = today();
  const start = seasonStart(t);
  const forYear = Number(start.slice(0, 4)) + 1;
  const d = await loadMany(["clients", "jobs", "quotes"]);
  const has = new Map(d.quotes.filter((q) => q.renewalFor === String(forYear)).map((q) => [q.clientId, q.id]));
  const out: Renewal[] = [];
  for (const c of d.clients) {
    if (c.archived) continue;
    const job = d.jobs.filter((j: Job) => j.clientId === c.id && !isTakedown(j.title) && j.items.length && (j.startDate || j.createdAt.slice(0, 10)) >= start && j.status !== "archived")
      .sort((a, b) => (b.startDate || b.createdAt).localeCompare(a.startDate || a.createdAt))[0];
    const quote = job ? undefined : d.quotes.filter((q: Quote) => q.clientId === c.id && ["approved", "converted"].includes(q.status) && (q.approvedAt || q.createdAt).slice(0, 10) >= start && !q.renewalFor)
      .sort((a, b) => (b.approvedAt || b.createdAt).localeCompare(a.approvedAt || a.createdAt))[0];
    const src = job ?? quote;
    if (!src) continue;
    const prop = c.properties.find((p) => p.id === src.propertyId) || c.properties[0];
    out.push({
      clientId: c.id, clientName: clientName(c), address: addressLine(prop), from: job ? `Job #${job.num}` : `Quote #${quote!.num}`, fromId: src.id, fromCol: job ? "jobs" : "quotes",
      lines: src.items.filter((l) => !SKIP.test(l.name) && (!l.optional || l.selected)).length, lastTotal: totals(src, s).total, has: has.get(c.id),
    });
  }
  out.sort((a, b) => b.lastTotal - a.lastTotal);
  return { forYear, seasonStart: start, rows: out, ready: out.filter((r) => !r.has).length, made: out.filter((r) => r.has).length };
}

/** Make the drafts. ids: client ids (all ready ones when empty). discountPct: returning-client discount (0 for none). */
export async function createRenewals(ids: string[] | undefined, discountPct: number, who: string) {
  const { forYear, rows } = await renewalCandidates();
  const d = await loadMany(["jobs", "quotes"]);
  const want = rows.filter((r) => !r.has && (!ids?.length || ids.includes(r.clientId)));
  let made = 0;
  for (const r of want) {
    const src = (r.fromCol === "jobs" ? d.jobs.find((j) => j.id === r.fromId) : d.quotes.find((q) => q.id === r.fromId)) as Job | Quote | undefined;
    if (!src) continue;
    const q0 = r.fromCol === "quotes" ? (src as Quote) : d.quotes.find((q) => q.jobId === src.id || (src as Job).quoteId === q.id);
    const items: LineItem[] = src.items.filter((l) => !SKIP.test(l.name) && (!l.optional || l.selected)).map((l) => ({ ...l, id: newId("li_"), optional: undefined, selected: undefined }));
    if (!items.length) continue;
    const pct = Math.max(0, Math.min(50, Number(discountPct) || 0));
    const q = await saveRecord("quotes", {
      clientId: r.clientId, propertyId: src.propertyId, title: `${forYear} holiday lighting (renewal)`, items,
      discount: pct ? { kind: "pct", value: pct } : src.discount ?? null, taxRateId: src.taxRateId, intro: q0?.intro, introImage: q0?.introImage, contract: q0?.contract,
      notes: `Renewal of ${r.from} from last season.${pct ? ` ${pct}% returning-client discount.` : ""}`, status: "draft", renewalFor: String(forYear),
    } as Partial<Quote>, who);
    await logActivity("created", `Renewal quote #${(q as Quote).num} for ${forYear} drafted from ${r.from}`, { col: "quotes", id: q.id }, r.clientId, who);
    made++;
  }
  return { made, forYear };
}
