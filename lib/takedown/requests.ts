import { kvGet, kvSet } from "../store";
import { FIRST_DAY } from "./constants";

/* Customers' takedown requests, read from the office's Google Sheet tab "Takedown Requests" (chris, 2027-01-01:
   "this is the criteria ... those are the people we need to get done on certain things"). Names stay in the sheet;
   nothing about a customer is in the code. Column A is the customer (sometimes with the request after the name),
   column B the request, and any other column can name a crew lead.

   What the planner does with a request:
   - "first week of January", "mid Jan", "after Jan 10", "end of March", "1/4 after 10 am": the house goes on a day
     inside that window (a set date is kept exactly), and not before a set time.
   - "first thing": first house of the day. "close to first thing": first or second.
   - a crew lead's name: that lead does it.
   - anything else ("new siding"): shown to the crew as the customer's request. "Do not retarget" is about ads and is
     left out. */

export type Req = {
  after?: string; before?: string;    // yyyy-mm-dd window, inclusive
  notBefore?: string;                 // HH:mm
  first?: boolean; early?: boolean;
  lead?: string;                      // lead id
  note?: string;                      // shown to the crew
  text: string;                       // the request as written (office view)
};
type Row = { name: string; text: string; extra: string };

const CACHE = "ldmv:td:requests";
const FOUND = "ldmv:td:requestsSheet";
const TAB = /take ?down req/i;

async function findTab(): Promise<{ id: string; tab: string } | null> {
  const { gapi } = await import("../google");
  const titles = async (id: string) => ((await gapi(`https://sheets.googleapis.com/v4/spreadsheets/${id}?fields=sheets.properties.title`)).sheets ?? []).map((s: any) => s.properties.title as string);
  const known = await kvGet<{ id: string; tab: string }>(FOUND);
  const tryId = async (id: string) => { const t = (await titles(id).catch(() => [] as string[])).find((x: string) => TAB.test(x)); return t ? { id, tab: t } : null; };
  let hit = known ? await tryId(known.id) : null;
  if (!hit) {
    // Find the sheet that has the tab: look through the most recently changed sheets.
    const q = encodeURIComponent("mimeType='application/vnd.google-apps.spreadsheet' and trashed=false");
    const list = await gapi(`https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=modifiedTime desc&pageSize=25&fields=files(id)`).catch(() => ({ files: [] }));
    for (const f of list.files ?? []) { hit = await tryId(f.id); if (hit) break; }
  }
  if (hit) await kvSet(FOUND, hit);
  return hit;
}

async function readRows(): Promise<Row[]> {
  const c = await kvGet<{ at: number; rows: Row[] }>(CACHE);
  if (c && Date.now() - c.at < 10 * 60_000) return c.rows;
  try {
    const t = await findTab();
    if (!t) return c?.rows ?? [];
    const { gapi } = await import("../google");
    const v = await gapi(`https://sheets.googleapis.com/v4/spreadsheets/${t.id}/values/${encodeURIComponent(`'${t.tab}'!A1:F300`)}`);
    const rows: Row[] = ((v.values ?? []) as string[][])
      .map((r) => ({ name: (r[0] ?? "").trim(), text: (r[1] ?? "").trim(), extra: r.slice(2).join(" ").trim() }))
      .filter((r) => r.name && !/^(name|client|customer)$/i.test(r.name));
    await kvSet(CACHE, { at: Date.now(), rows });
    return rows;
  } catch { return c?.rows ?? []; }
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const KEYWORDS = /\b(first|close|after|before|mid|end|early|late|new|do not|don't|week|\d{1,2}\/\d{1,2})\b/i;

/** Read one request. The season's year comes from the first takedown day (a typed "2026" in January means this January). */
export function parseReq(raw: string, leads: { id: string; name: string }[]): Req {
  const t = raw.toLowerCase().replace(/\s+/g, " ").trim();
  const y = Number(FIRST_DAY.slice(0, 4));
  const r: Req = { text: raw.trim() };
  const mon = (s: string) => MONTHS.findIndex((m) => s.startsWith(m)) + 1;
  let m: RegExpMatchArray | null;
  if ((m = t.match(/\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/))) { const d = ymd(y, +m[1], +m[2]); r.after = d; r.before = d; }
  else if ((m = t.match(/first week of (\w+)/))) { const k = mon(m[1]); if (k) { r.after = k === 1 ? FIRST_DAY : ymd(y, k, 1); r.before = ymd(y, k, 9); } }
  else if ((m = t.match(/\bmid(?:dle of|-)? ?(\w+)/))) { const k = mon(m[1]); if (k) { r.after = ymd(y, k, 11); r.before = ymd(y, k, 20); } }
  else if ((m = t.match(/\bend of (\w+)/))) { const k = mon(m[1]); if (k) { r.after = ymd(y, k, lastDay(y, k) - 9); r.before = ymd(y, k, lastDay(y, k)); } }
  else if ((m = t.match(/\bafter (\w+) (\d{1,2})\b/))) { const k = mon(m[1]); if (k) r.after = ymd(y, k, +m[2] + 1); }
  else if ((m = t.match(/\bbefore (\w+) (\d{1,2})\b/))) { const k = mon(m[1]); if (k) r.before = ymd(y, k, +m[2] - 1); }
  if ((m = t.match(/\bafter (\d{1,2})(?::(\d{2}))? ?(am|pm)\b/))) { let h = +m[1]; if (m[3] === "pm" && h < 12) h += 12; r.notBefore = `${String(h).padStart(2, "0")}:${m[2] ?? "00"}`; }
  if (/\bclose to first thing\b|\bearly\b/.test(t)) r.early = true;
  else if (/\bfirst thing\b/.test(t)) r.first = true;
  const lead = leads.find((l) => new RegExp(`\\b${l.name.toLowerCase()}\\b`).test(t));
  if (lead) r.lead = lead.id;
  const timing = r.after || r.before || r.notBefore || r.first || r.early;
  if (!timing && !/do not retarget|don't retarget/.test(t) && t) r.note = raw.trim();
  return r;
}

const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z ]/g, " ").replace(/\s+/g, " ").trim();

/** Requests by stop id. A row that names a crew lead (in any column) goes to that lead. */
export async function requestsFor(stops: { id: string; client: string }[], leads: { id: string; name: string }[]): Promise<Map<string, Req>> {
  const rows = await readRows();
  const out = new Map<string, Req>();
  const people = stops.map((s) => ({ s, n: norm(s.client).split(" ") }));
  for (const row of rows) {
    // "Pat Sample first thing": the request can follow the name in column A.
    let name = row.name, text = row.text;
    const k = name.search(KEYWORDS);
    if (k > 0) { text = `${name.slice(k)} ${text}`.trim(); name = name.slice(0, k).trim(); }
    const words = norm(name).split(" ").filter(Boolean);
    if (!words.length) continue;
    const last = words[words.length - 1], first = words.length > 1 ? words[0] : "";
    let hits = people.filter((p) => p.n.includes(last) && (!first || p.n.includes(first)));
    if (!hits.length && first) hits = people.filter((p) => p.n[p.n.length - 1] === last && p.n[0]?.[0] === first[0]);
    if (!hits.length) hits = people.filter((p) => p.n[p.n.length - 1] === last);
    if (hits.length !== 1 && !(hits.length > 1 && hits.every((h) => norm(h.s.client) === norm(hits[0].s.client)))) continue;
    const req = parseReq(`${text} ${row.extra}`.trim(), leads);
    for (const h of hits) out.set(h.s.id, req);
  }
  return out;
}
