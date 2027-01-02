import { createHash } from "node:crypto";
import { kvGetMany, kvGetPrefix } from "../store";
import { buildLines, classifyJob, counts, mergeLines, takedownMinutes, type SrcLine, type TdClass, type TdLine } from "./classify";

/* Every holiday install of this season, as a takedown stop: who, where, bin, phone (server side, for texts),
   the takedown checklist lines (job + invoice, with the line's design pictures and what the design shows) and
   whether it goes on a route, on the "Not taking down" list, or nowhere (permanent, bistro, service).
   Source: the CRM's copy of Jobber (clients, properties with map points, jobs, invoices); when the CRM has no
   Jobber data yet, the Customers page's raw copy of Jobber. Never prices out of the server. */

export type Stop = {
  id: string;                 // "td_" + hash of the Jobber job id
  jobberJobId?: string; jobNumber?: number; crmJobId?: string; crmClientId?: string;
  client: string; last: string; address: string; lat?: number; lng?: number; bin?: string;
  phone?: string;             // server only (texts); stripped before it leaves the API
  installedOn?: string;       // yyyy-mm-dd
  installDone: boolean;       // the install job is closed in Jobber (CASH jobs stay open on purpose, so this alone means nothing)
  notInstalled: boolean;      // its install visit is past its date and not checked off in Jobber: we never installed there
  partial?: boolean;          // the office says it was partly installed: the crew takes down only what went up
  past: { fileId: string; year: number; sure: boolean; thumb: string; kind: "takedown" | "install"; how?: "bin" | "name" | "gps" | "office" }[]; // last seasons' photos in Drive
  merged?: { jobNumber?: number; client: string; title: string }[]; // other install jobs at the same house, folded into this stop
  pastCount?: { trees: number; wreaths: number; year: number; differs: boolean }; // what Claude counted on the newest takedown photo
  title: string; cls: TdClass; why: string;
  lines: TdLine[]; c: ReturnType<typeof counts>; minutes: number;
  total?: number;             // server only (route sizing)
  photoCheck: "none" | "some" | "all"; // line design pictures we have
};

export const SEASON_KEY = "ldmv:td:seasonCache";
export const IMG = "ldmv:td:img:";   // Jobber job id -> line pictures read off Jobber's job page (browser pass)
export const VIS = "ldmv:td:vis:";   // picture url hash -> what Claude counted in it
export type Harvest = { at: number; lines: { name: string; images: string[] }[] };
export type Vision = { at: number; trees?: number; wreaths?: number; note?: string; error?: string };
export const urlKey = (u: string) => createHash("sha1").update(u.split("?")[0]).digest("hex").slice(0, 16);
export const stopId = (jobberJobId: string) => "td_" + createHash("sha1").update(jobberJobId).digest("hex").slice(0, 12);

export function seasonRange(now = new Date()) {
  const y = now.getUTCMonth() >= 6 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return { from: `${y}-08-01`, to: `${y + 1}-01-20`, year: y };
}

const last = (name: string) => name.replace(/\(.*?\)/g, "").trim().split(/\s+/).pop() || name;
const ymd = (s?: string) => (s ? s.slice(0, 10) : undefined);
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const DIRS = new Set(["n", "s", "e", "w", "north", "south", "east", "west", "ne", "nw", "se", "sw"]);
/** House number + first word of the street name, so "12 N Oak St" and "12 North Oak Street, City, VA, USA" are the same house. */
export function houseKey(address: string): string {
  const w = norm(address.split(",")[0] || address).split(" ").filter(Boolean);
  const num = w.find((x) => /^\d+[a-z]?$/.test(x));
  if (!num) return norm(address);
  const rest = w.slice(w.indexOf(num) + 1).filter((x) => !DIRS.has(x));
  return `${num} ${rest[0] ?? ""}`.trim();
}

type Raw = { jobberJobId?: string; jobNumber?: number; crmJobId?: string; crmClientId?: string; client: string; address: string; lat?: number; lng?: number; bin?: string; phone?: string;
  start?: string; done: boolean; title: string; lines: SrcLine[]; invoice: SrcLine[]; total?: number };

async function fromCrm(range: { from: string; to: string }): Promise<Raw[] | null> {
  try {
    const { loadMany } = await import("../crm/db");
    const { clientName, addressLine } = await import("../crm/status");
    const d = await loadMany(["jobs", "clients", "invoices"]);
    const jobs = d.jobs.filter((j) => j.importedFrom?.startsWith("jobber:"));
    if (!jobs.length) return null;
    const cs = new Map(d.clients.map((c) => [c.id, c]));
    let bins = new Map<string, string>();
    try { const { binsForClients } = await import("../crm/bins"); bins = await binsForClients(d.clients); } catch { /* none */ }
    const invByJob = new Map<string, typeof d.invoices>();
    for (const i of d.invoices) if (i.status !== "void") for (const jid of i.jobIds) invByJob.set(jid, [...(invByJob.get(jid) ?? []), i]);
    return jobs.filter((j) => { const s = j.startDate || j.createdAt.slice(0, 10); return s >= range.from && s <= range.to; }).map((j) => {
      const c = cs.get(j.clientId);
      const p0 = c?.properties.find((x) => x.id === j.propertyId) || c?.properties[0];
      // A job address with no city or ZIP ("12 Elm place (neighbors house)"): take them from the client's
      // billing address or another of their houses, so it can be found on the map.
      const other = [c?.billing, ...(c?.properties ?? [])].find((x) => x && x.zip && x !== p0);
      const p = p0 && !p0.zip && !p0.city && other ? { ...p0, street1: (p0.street1 || "").replace(/\s*\(.*?\)\s*/g, " ").trim(), city: other.city, state: other.state, zip: other.zip } : p0;
      const inv = (invByJob.get(j.id) ?? []).flatMap((i) => i.items);
      return {
        jobberJobId: j.importedFrom!.slice(7), jobNumber: j.num, crmJobId: j.id, crmClientId: c?.id,
        client: c ? clientName(c) : "Client", address: addressLine(p), lat: p?.lat, lng: p?.lng, bin: c ? bins.get(c.id) : undefined, phone: c?.phone || c?.phone2,
        start: j.startDate, done: j.status !== "active" || !!j.closedAt, title: j.title,
        lines: j.items.filter((l) => !l.optional || l.selected).map((l) => ({ name: l.name, description: l.description, qty: l.qty, unitPrice: l.unitPrice, owner: l.owner, images: l.imageUrl ? [l.imageUrl] : [] })),
        invoice: inv.map((l) => ({ name: l.name, description: l.description, qty: l.qty, unitPrice: l.unitPrice, owner: l.owner })),
        // What the customer bought: the job or its invoices, whichever is more (extras are often added on the invoice).
        total: Math.max(j.items.filter((l) => !l.optional || l.selected).reduce((t, l) => t + (l.qty || 0) * (l.unitPrice || 0), 0), inv.reduce((t, l) => t + (l.qty || 0) * (l.unitPrice || 0), 0)),
      };
    });
  } catch { return null; }
}

async function fromCx(range: { from: string; to: string }): Promise<Raw[]> {
  const { JC, JJ } = await import("../cxJobber");
  const [jobs, clients] = await Promise.all([kvGetPrefix<any>(JJ), kvGetPrefix<any>(JC)]);
  const cs = new Map(clients.map(([, c]) => [c.id, c]));
  return jobs.map(([, j]) => j).filter((j) => { const s = ymd(j.startAt || j.createdAt) || ""; return s >= range.from && s <= range.to; }).map((j) => {
    const c = cs.get(j.clientId);
    return {
      jobberJobId: j.id, jobNumber: Number(j.num) || undefined, client: c?.name || "Client", address: j.address || c?.addresses?.[0] || "", phone: c?.phones?.[0],
      start: ymd(j.startAt), done: !!j.completedAt || /archived|complete/i.test(j.status || ""), title: j.title || "",
      lines: (j.lines ?? []).map((l: any) => ({ name: l.name, description: l.description, qty: l.qty, unitPrice: l.unit })), invoice: [], total: j.total,
    };
  });
}

/** Pictures for each line: Jobber's own line pictures (browser pass) first, then the quote-note photos the app already matched. */
function attachImages(lines: TdLine[], h: Harvest | null, detail: { lines?: { name: string; images?: { url: string }[] }[] } | null) {
  const pools = [h?.lines.map((l) => ({ name: l.name, images: l.images })), detail?.lines?.map((l) => ({ name: l.name, images: (l.images ?? []).map((i) => i.url) }))];
  for (const pool of pools) {
    if (!pool?.length) continue;
    const used = new Set<number>();
    for (const l of lines) {
      if (l.images.length) continue;
      const i = pool.findIndex((p, k) => !used.has(k) && p.images.length && (norm(p.name).includes(norm(l.name)) || norm(l.name).includes(norm(p.name).replace(/ optional.*$/, ""))));
      if (i >= 0) { used.add(i); l.images = pool[i].images.slice(0, 4); }
    }
  }
}

export type PhotoReport = {
  total: number; byYear: { year: number; files: number; houses: number }[];
  unassigned: { fileId: string; title: string; year: number; why: string; at?: number; suggest?: { stopId: string; client: string; conf: "high" | "medium" | "low"; why: string }; checked?: "none" | "error" }[]; notBack: number; gps: number;
};

/** Last seasons' takedown photos, settled across the whole season at once:
    - a name-only match that two different customers share goes to neither (no guessing between two customers named Doe);
    - an untitled phone photo ("photo-output") goes to the one house within 80 m of where it was taken. */
/** One customer's house, the same way every season: house number + street, and last name. */
export const whoOf = (s: Stop) => `${s.address ? houseKey(s.address) : s.id}|${norm(s.last)}`;
export async function settlePastPhotos(stops: Stop[], idx: import("../drive").DriveIndex): Promise<PhotoReport> {
  const { unnamedPhoto } = await import("../drive");
  const who = whoOf;
  const claims = new Map<string, Set<string>>(), sureFor = new Set<string>();
  for (const s of stops) for (const p of s.past) {
    if (p.kind !== "takedown") continue;
    if (p.sure) sureFor.add(p.fileId);
    else (claims.get(p.fileId) ?? claims.set(p.fileId, new Set()).get(p.fileId)!).add(who(s));
  }
  const shared = new Set([...claims].filter(([id, w]) => w.size > 1 || sureFor.has(id)).map(([id]) => id));
  for (const s of stops) s.past = s.past.filter((p) => p.sure || p.kind !== "takedown" || !shared.has(p.fileId));

  // Untitled photos by where they were taken.
  const located = idx.takedownPhotos.filter((p) => unnamedPhoto(p.title) && p.lat != null && p.lng != null);
  const gpsWhy = new Map<string, string>();
  if (located.length) {
    const homes = stops.filter((s) => s.cls !== "skip");
    const { pointsFor } = await import("../crm/geo");
    const pts = await pointsFor(homes.map((s) => ({ address: s.address, lat: s.lat, lng: s.lng })), false).catch(() => homes.map(() => null));
    const dist = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
      const R = 6371000, r = Math.PI / 180, x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r;
      return Math.sqrt(x * x + y * y) * R;
    };
    for (const p of located) {
      const near = homes.map((s, i) => ({ s, d: pts[i] ? dist(pts[i]!, { lat: p.lat!, lng: p.lng! }) : Infinity })).filter((x) => x.d < 80).sort((a, b) => a.d - b.d);
      // Townhouses: two houses about as close means we can't tell which one.
      const one = near[0] && (!near[1] || near[1].d > near[0].d * 2 || who(near[1].s) === who(near[0].s)) ? near[0] : null;
      if (!one) { gpsWhy.set(p.fileId, near.length ? "taken between two houses on the list" : "taken at a house that isn't on this season's list"); continue; }
      for (const x of near.filter((n) => who(n.s) === who(one.s))) {
        x.s.past = [{ fileId: p.fileId, year: p.year, sure: true, thumb: `/api/jobs/drive-img/${encodeURIComponent(p.fileId)}`, kind: "takedown" as const, how: "gps" as const }, ...x.s.past]
          .sort((a, b) => Number(b.kind === "takedown") - Number(a.kind === "takedown") || Number(b.sure) - Number(a.sure) || b.year - a.year);
      }
    }
  }

  // The office's own picks ("this photo is this customer") win over everything above.
  const { getPicks, getSuggestions } = await import("./photoPicks");
  const [picks, sugg] = await Promise.all([getPicks().catch(() => ({} as Awaited<ReturnType<typeof getPicks>>)), getSuggestions().catch(() => ({} as Awaited<ReturnType<typeof getSuggestions>>))]);
  const byFile = new Map(idx.takedownPhotos.map((p) => [p.fileId, p]));
  for (const [fileId, pk] of Object.entries(picks)) {
    const p = byFile.get(fileId);
    if (!p) continue;
    for (const s of stops) s.past = s.past.filter((x) => x.fileId !== fileId);
    for (const s of stops.filter((x) => who(x) === pk.who)) {
      s.past = [{ fileId, year: p.year, sure: true, thumb: `/api/jobs/drive-img/${encodeURIComponent(fileId)}`, kind: "takedown" as const, how: "office" as const }, ...s.past]
        .sort((a, b) => Number(b.kind === "takedown") - Number(a.kind === "takedown") || Number(b.sure) - Number(a.sure) || b.year - a.year);
    }
  }
  const used = new Map<string, Set<string>>();
  for (const s of stops) for (const p of s.past) if (p.kind === "takedown") (used.get(p.fileId) ?? used.set(p.fileId, new Set()).get(p.fileId)!).add(who(s));
  const lastsOnList = new Set(stops.filter((s) => s.cls !== "skip").map((s) => norm(s.last)));
  const unassigned: PhotoReport["unassigned"] = [];
  let notBack = 0;
  for (const p of idx.takedownPhotos) {
    if (used.has(p.fileId)) continue;
    const why = unnamedPhoto(p.title) ? gpsWhy.get(p.fileId) ?? "no name on the file and no location in it"
      : shared.has(p.fileId) ? "more than one customer this season has that last name"
      : !p.bin && lastsOnList.has(norm(p.label).split(" ").pop() ?? "") ? "only a last name, and no bin to confirm it" : "";
    // Everything else is a customer who isn't on this season's list (a bin someone else has, or a name nobody has now).
    if (!why || why.startsWith("taken at a house that isn't")) notBack++;
    else {
      const g = sugg[p.fileId];
      const ok = g?.who && stops.some((x) => who(x) === g.who);
      unassigned.push({ fileId: p.fileId, title: p.title, year: p.year, why, ...(p.at ? { at: p.at } : {}), ...(ok ? { suggest: { stopId: g!.stopId!, client: g!.client ?? "", conf: g!.conf ?? "low", why: g!.why } } : g ? { checked: g.error ? "error" : "none" } : {}) });
    }
  }
  const years = [...new Set(idx.takedownPhotos.map((p) => p.year))].sort();
  return {
    total: idx.takedownPhotos.length, notBack, unassigned, gps: idx.takedownPhotos.filter((p) => p.lat != null).length,
    byYear: years.map((y) => ({
      year: y, files: idx.takedownPhotos.filter((p) => p.year === y).length,
      houses: new Set(stops.filter((s) => s.cls !== "skip" && s.past.some((p) => p.kind === "takedown" && p.year === y)).map(who)).size,
    })),
  };
}

export async function loadSeason(opts: { now?: Date } = {}): Promise<{ stops: Stop[]; source: "crm" | "jobber copy"; range: { from: string; to: string }; photoReport: PhotoReport | null }> {
  const range = seasonRange(opts.now);
  const crm = await fromCrm(range);
  const raw = crm ?? (await fromCx(range));
  const ids = raw.map((r) => r.jobberJobId || "");
  const late = await lateJobIds();
  // Time on site from the job's price (the CRM's price-to-time bands, or learned takedown times once there are
  // enough), plus 5 minutes to pack up. A job with no price falls back to counting its pieces.
  const [{ getSettings: crmSettings }, { minutesForTotal }, { learnedMinutes, savedOnSite }] = await Promise.all([import("../crm/setup"), import("../crm/planner"), import("../crm/onsite")]);
  const [crmS, learned] = await Promise.all([crmSettings().catch(() => null), savedOnSite().catch(() => null)]);
  const PACK_UP = 5;
  // The bigger of the price time and the pieces time, so a big job (a church, a long roofline) is never sized like
  // a small house (chris, 2027-01-01, about a large church job counted as 1 of 9 for the day).
  const siteMin = (total: number | undefined, lines: TdLine[]) => {
    // Big jobs: an hour of crew time for every $1,000 over $2,000 (a $10,000 job is 8 hours, a full day), because
    // the price bands flatten out at the top (chris, 2027-01-01, about a $10k job planned with 9 others).
    const big = total && total > 4000 ? Math.round(((total - 2000) / 1000) * 60) : 0;
    const byPrice = total && total > 0 ? Math.max(learnedMinutes(learned, "takedown", total) ?? 0, minutesForTotal(total, crmS?.planner), big) : 0;
    return Math.max(byPrice, takedownMinutes(lines)) + PACK_UP;
  };
  const { loadDriveIndex, driveFor } = await import("../drive");
  const dIdx = await loadDriveIndex().catch(() => null);
  const { kvGet: getOk } = await import("../store");
  const ok = { ...INSTALLED_BY_OFFICE, ...((await getOk<Record<string, "yes" | "partial">>(INSTALLED_OK)) ?? {}) };
  const [harvests, details] = await Promise.all([
    kvGetMany<Harvest>(ids.map((id) => (id ? IMG + id : "ldmv:none"))),
    kvGetMany<any>(ids.map((id) => (id ? `ldmv:jobdetail:${id}` : "ldmv:none"))),
  ]);
  const stops: Stop[] = raw.map((r, i) => {
    const c0 = classifyJob(r.title, r.lines);
    // Install visit past its date and never checked off in Jobber: we didn't install there (chris, 2026-12-31), so no takedown.
    const never = !!r.jobberJobId && late.has(r.jobberJobId) && !ok[r.jobberJobId] && c0.cls !== "skip";
    const { cls, why } = never ? { cls: "skip" as const, why: "Never installed (install visit not checked off in Jobber)" } : c0;
    const lines = buildLines(r.title, r.lines, r.invoice);
    attachImages(lines, harvests[i], details[i]);
    // The bin sheets in Drive ("2027 Bins" new customers, older sheets for returning ones) by name and address.
    const bin = r.bin || (dIdx ? driveFor(dIdx, r.client, [], r.address).bins[0]?.bin : undefined) || details[i]?.bins?.[0];
    return {
      id: stopId(r.jobberJobId || r.crmJobId || `${r.client}|${r.address}`), jobberJobId: r.jobberJobId, jobNumber: r.jobNumber, crmJobId: r.crmJobId, crmClientId: r.crmClientId,
      client: r.client, last: last(r.client), address: r.address, lat: r.lat, lng: r.lng, bin, phone: r.phone, installedOn: r.start, installDone: r.done, notInstalled: never, partial: !!r.jobberJobId && ok[r.jobberJobId] === "partial",
      title: r.title.replace(/-?\s*click line item photos to view/i, "").trim(), cls, why, lines, c: counts(lines), minutes: siteMin(r.total, lines), total: r.total,
      photoCheck: "none" as const,
      past: dIdx ? pastPhotos(driveFor(dIdx, r.client, bin ? [bin] : [], r.address)) : [],
    };
  });
  const photoReport = dIdx ? await settlePastPhotos(stops, dIdx) : null;
  // What Claude counted in each design picture (trees, wreaths), on the line it belongs to.
  const urls = [...new Set(stops.flatMap((s) => s.lines.flatMap((l) => l.images.slice(0, 1))))];
  const vis = urls.length ? await kvGetMany<Vision>(urls.map((u) => VIS + urlKey(u))) : [];
  const byUrl = new Map(urls.map((u, i) => [u, vis[i]]));
  const pastIds = [...new Set(stops.map((s) => (s.past.find((x) => x.kind === "takedown") ?? s.past[0])?.fileId).filter(Boolean) as string[])];
  const pv = pastIds.length ? await kvGetMany<Vision>(pastIds.map((id) => VIS + "drive:" + id)) : [];
  const pastVis = new Map(pastIds.map((id, i) => [id, pv[i]]));
  for (const s of stops) {
    for (const l of s.lines) {
      const v = l.images[0] ? byUrl.get(l.images[0]) : null;
      if (v && !v.error) l.designCount = l.cat === "tree" ? v.trees : l.cat === "wreath" ? v.wreaths : undefined;
    }
    s.c = counts(s.lines);
    const p = s.past.find((x) => x.kind === "takedown") ?? s.past[0];
    const pv = p ? pastVis.get(p.fileId) : undefined;
    if (p && pv && !pv.error) {
      const t = pv.trees ?? 0, w = pv.wreaths ?? 0;
      s.pastCount = { trees: t, wreaths: w, year: p.year, differs: t !== s.c.trees || w !== s.c.wreaths };
    }
    const gear = s.lines.filter((l) => l.action !== "stays");
    const pics = gear.filter((l) => l.images.length).length;
    s.photoCheck = !pics ? "none" : pics === gear.length ? "all" : "some";
  }
  // One stop per house: a second install job for the same house this season (an add-on) folds into the first.
  const byHouse = new Map<string, Stop>();
  const out: Stop[] = [];
  for (const s of stops.sort((a, b) => (a.installedOn || "").localeCompare(b.installedOn || ""))) {
    // Same house = same house number and street name, and same customer last name (an apartment or a neighbor never folds in).
    const k = s.address ? `${houseKey(s.address)}|${norm(s.last)}` : s.id;
    const first = byHouse.get(k);
    if (first && first.cls === "takedown" && s.cls === "takedown") {
      first.lines = mergeLines(first.lines, s.lines); first.notInstalled = first.notInstalled && s.notInstalled; first.c = counts(first.lines); first.total = (first.total ?? 0) + (s.total ?? 0); first.minutes = siteMin(first.total, first.lines);
      first.title = `${first.title} + job #${s.jobNumber ?? ""}`.trim();
      first.merged = [...(first.merged ?? []), { jobNumber: s.jobNumber, client: s.client, title: s.title }];
      continue;
    }
    if (s.cls === "takedown") byHouse.set(k, s);
    out.push(s);
  }
  return { stops: out, source: crm ? "crm" : "jobber copy", range, photoReport };
}

/** Jobber jobs with a visit past its date that nobody checked off (Jobber's "late" visits). Asked once every
    20 minutes; if Jobber can't be reached, the last answer is used (or nobody is flagged). */
const LATE = "ldmv:td:lateJobs";
/** Jobber job id -> the office says it was installed after all ("yes") or partly ("partial"), though the visit isn't checked off. */
export const INSTALLED_OK = "ldmv:td:installedOk";
/** Told to us by the owner in chat (2026-12-31): partly installed this season though the visit was never checked off. */
const INSTALLED_BY_OFFICE: Record<string, "yes" | "partial"> = { "Z2lkOi8vSm9iYmVyL0pvYi8xNjM4NzIzMzQ=": "partial" };
async function lateJobIds(): Promise<Set<string>> {
  const { kvGet: get, kvSet: set } = await import("../store");
  const c = await get<{ at: number; ids: string[] }>(LATE);
  if (c && Date.now() - c.at < 20 * 60_000) return new Set(c.ids);
  try {
    const { gql, LATE_VISITS_QUERY } = await import("../jobber");
    const ids: string[] = [];
    let cursor: string | null = null;
    for (let page = 0; page < 20; page++) {
      const d: { visits: { nodes: { job?: { id: string } }[]; pageInfo: { hasNextPage: boolean; endCursor: string } } } = await gql(LATE_VISITS_QUERY, { cursor });
      for (const v of d.visits.nodes) if (v.job?.id) ids.push(v.job.id);
      if (!d.visits.pageInfo.hasNextPage) break;
      cursor = d.visits.pageInfo.endCursor;
    }
    await set(LATE, { at: Date.now(), ids });
    return new Set(ids);
  } catch { return new Set(c?.ids ?? []); }
}

/** Last seasons' Drive photos for this customer: takedown photos (by bin, or a likely last-name match) first, then finished installs. */
function pastPhotos(m: import("../drive").DriveMatch): Stop["past"] {
  return [
    ...m.photos.slice(0, 6).map((p) => ({ fileId: p.fileId, year: p.year, sure: p.sure, thumb: p.thumb, kind: "takedown" as const, how: p.how })),
    ...m.installPhotos.slice(0, 2).map((p) => ({ fileId: p.fileId, year: p.year, sure: true, thumb: p.thumb, kind: "install" as const })),
  ];
}

/** What may leave the server: no phone numbers, no money. */
export const publicStop = ({ phone, total, ...s }: Stop) => ({ ...s, hasPhone: !!phone });
export type PublicStop = ReturnType<typeof publicStop>;

/** The season, saved for 15 minutes so a crew phone opening one stop doesn't rebuild every house. */
export async function cachedSeason(maxAgeMs = 15 * 60_000) {
  const { kvGet: get, kvSet: set } = await import("../store");
  const c = await get<{ at: number; stops: Stop[] }>(SEASON_KEY);
  if (c && Date.now() - c.at < maxAgeMs) return c.stops;
  const { stops } = await loadSeason();
  await set(SEASON_KEY, { at: Date.now(), stops });
  return stops;
}
export async function saveSeasonCache(stops: Stop[]) {
  const { kvSet: set } = await import("../store");
  await set(SEASON_KEY, { at: Date.now(), stops });
}
