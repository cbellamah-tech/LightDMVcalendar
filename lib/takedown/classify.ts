/* What a takedown crew has to do at a house, worked out from the install job (and its invoice) in plain words.
   Pure: no database, so it can be tested and used by the office page, the crew checklist and the route planner.

   Job level, from the title and the lines:
   - "skip": never a takedown. Permanent / trim lighting, bistro and string lights, year-round or courtyard work,
     annual servicing, service calls, repairs and warranty visits, anything that isn't holiday lighting.
   - "leave_up": holiday lights we installed but do not take down ("NO TAKEDOWN", customer owned with no takedown).
     These go on the "Not taking down" list, never on a route.
   - "takedown": everything else holiday: it goes on a route.

   Line level: each real piece of the install becomes a line on the takedown checklist with its count, what kind
   of thing it is (tree, wreath, roofline...) and who owns it. Customer-owned pieces are taken down only when the
   job says so, and they stay at the house; a customer-owned wreath is never on the pick-up list. Permanent pieces
   (bistro, permanent track) stay up. Never any prices. */

export type TdClass = "takedown" | "leave_up" | "skip";
export type Cat = "roofline" | "tree" | "wreath" | "garland" | "bushes" | "pillar" | "railing" | "pathway" | "window" | "arch" | "inflatable" | "other";
export type Owner = "ours" | "customer";
/** take: take down and bring back. leave: take down, leave at the house (customer owns it). stays: don't touch (stays up). */
export type Action = "take" | "leave" | "stays";
export type SrcLine = { name: string; description?: string; qty?: number; unitPrice?: number; images?: string[]; owner?: Owner };
export type TdLine = {
  key: string; name: string; description?: string; qty: number; cat: Cat; owner: Owner; action: Action;
  from: "job" | "invoice"; images: string[]; designCount?: number; why?: string;
};

const PERMANENT_JOB = /permanent|trim lighting|track light|gemstone|govee|jellyfish|oelo|trimlight|year[- ]?round|all[- ]year/i;
const BISTRO = /bistro|caf[eé] lights?|string lights?|patio lights?|edison|market lights?|festoon/i;
const NOT_SEASONAL = /courtyard|annual servic|servicing|service call|^\s*service\b|repair|warranty|troubleshoot|\bfix\b|maintenance (only|visit|call)|landscape lighting|uplight/i;
const HOLIDAY = /holiday|christmas|xmas|all[- ]inclusive|c9|c7|mini lights?|roofline|wreath|garland|tree lighting|bushes|shrubs|pillars?|stakes|pathway|walkway|candy cane|take ?down/i;
const NO_TAKEDOWN = /no[\s-]*take[\s-]*down|without take[\s-]*down|takedown not included|customer (will|to) (take|remove)|client (will|to) (take|remove)|we (will )?not (take|remove)/i;
const CUSTOMER_JOB = /customer[- ]owned|client[- ]owned|your (own )?lights|of your lights|homeowner[- ]owned|customer'?s lights|client'?s lights/i;
/** A customer-owned piece, said in the line's name ("Customer's wreath", "Install your lights")... */
const CUSTOMER_NAME = /\b(customer|client|homeowner)('?s)?[- ]?(own(ed)?|provided|supplied)\b|\b(customer|client)'?s\s+(lights?|wreaths?|garland|decor|strands?|inflatables?|trees?)\b|\b(your|their)\s+(own|existing)\b|\binstall(ation)?\s+(of\s+)?(your|existing|customer)\b|\bexisting\s+(lights?|wreaths?|garland)\b|\b(leave|stays?)\s+(at|with)\s+(the\s+)?(house|home|customer)\b/i;
/** ...or plainly in its description (sales copy like "your tree will be wrapped" doesn't count). */
const CUSTOMER_DESC = /\b(customer|client|homeowner)('?s)?[- ]?(own(ed)?|provided|supplied)\b|\b(your|their)\s+own\s+(lights?|wreaths?|garland|decor)|\busing (your|the customer'?s|existing) (lights?|wreaths?)|\bexisting (lights?|wreaths?|garland)\b|\bleave (it |them )?(at|with) the (house|home|customer)\b/i;
/** Lines that are paperwork or money, not gear. */
const NOT_GEAR = /included in the price|all included|always included|^\s*included\b|discount|^\s*note\b|design photo|^\s*takedown\b|take ?down,? (&|and) maintenance|maintenance,? (&|and) storage|timers and hidden|hidden (extension )?cords|(cash|check|zelle|venmo) payment|this quote reflects|multi[- ]location|light dmv sign|% off|\bdeposit\b|\btax\b|\bfees?\b|travel|trip charge|storage\b(?!.*(light|wreath))|financ|\btip\b|payment|credit|refund|gift card|referral|coupon|promo|minimum|consultation|design fee|mockup|rush|after hours|^maintenance\s*(plan|included)?$/i;

/** "✨ Front Roofline – Warm White C9 Bulbs | Optional | Click Photo to Preview" -> "Front Roofline – Warm White C9 Bulbs". */
export function cleanName(name: string) {
  return name
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{200D}]/gu, "")
    .replace(/\|\s*(optional|recommended|add[- ]?on|upgrade)\s*/gi, "|")
    .replace(/\|?\s*click (the )?(photo|check ?box|line item photos?|image)[^|]*/gi, "")
    .replace(/-\s*click line item photos to view/gi, "")
    .replace(/\s*-?\s*\boption(al)?\b\s*(\(.*)?$/i, "").replace(/\boption optional\b/i, "")
    .replace(/\s*\|\s*$/g, "").replace(/^\s*\|\s*/, "").replace(/\s*\|\s*\|/g, " |")
    .replace(/\s{2,}/g, " ").trim();
}

const CATS: [Cat, RegExp][] = [
  ["wreath", /wreath/], ["garland", /garland|swag/],
  ["tree", /\btrees?\b|evergreen|crepe|magnolia|cherry|maple|\boak\b|holly|cypress|arborvitae|spruce|\bpine\b|trunk|canopy|swirl wrap/],
  ["bushes", /bush|shrub|hedge|boxwood/], ["pillar", /pillar|column|\bposts?\b|lamp ?post|mailbox/], ["railing", /railing|banister|fence|deck rail/],
  ["pathway", /pathway|walkway|driveway|stakes?\b|path lights?|sidewalk/], ["window", /window|door(way)?\b|frame/], ["arch", /\barch|arbor|pergola|gazebo|trellis/],
  ["inflatable", /inflatable|blow ?up|reindeer|snowman|santa|candy cane|figure|\bstar\b/],
  ["roofline", /roof|gutter|eave|peak|dormer|ridge|fascia|garage|porch|c9|c7|bulbs/],
];
/** What a line is: the kind named first in its name ("Front Roofline & Pillars" is roofline), else in its description. */
export function catOf(name: string, description = ""): Cat {
  for (const text of [name.toLowerCase(), description.toLowerCase()]) {
    let best: Cat | null = null, at = Infinity;
    for (const [c, re] of CATS) { const m = re.exec(text); if (m && m.index < at) { at = m.index; best = c; } }
    if (best) return best;
  }
  return "other";
}

export function classifyJob(title: string, lines: { name: string; description?: string }[]): { cls: TdClass; why: string } {
  const t = title || "";
  const words = `${t} ${lines.map((l) => `${l.name} ${l.description || ""}`).join(" ")}`;
  // A title that names holiday lights too ("Patio lighting + installation of holiday lights") is a takedown for the
  // holiday part; its permanent or bistro lines stay up (line level, below).
  const holidayTitle = /holiday|christmas|xmas|wreath|garland/i.test(t);
  if (PERMANENT_JOB.test(t) && !holidayTitle) return { cls: "skip", why: "Permanent lighting stays up" };
  if (BISTRO.test(t) && !holidayTitle) return { cls: "skip", why: "Bistro / string lights stay up" };
  if (NOT_SEASONAL.test(t)) return { cls: "skip", why: "Service or year-round work, not a takedown" };
  const gear = lines.filter((l) => !NOT_GEAR.test(l.name));
  // A job whose every real line is permanent or bistro stays up even if the title is generic.
  if (gear.length && gear.every((l) => PERMANENT_JOB.test(l.name) || BISTRO.test(l.name))) return { cls: "skip", why: "Only permanent / bistro lights" };
  if (!HOLIDAY.test(words)) return { cls: "skip", why: "Not holiday lighting" };
  if (NO_TAKEDOWN.test(t)) return { cls: "leave_up", why: "Job says no takedown" };
  if (CUSTOMER_JOB.test(t) && !/take ?down|removal/i.test(t)) return { cls: "leave_up", why: "Customer owned lights, takedown not included" };
  if (lines.some((l) => NO_TAKEDOWN.test(`${l.name} ${l.description || ""}`)) && !/take ?down/i.test(t.replace(NO_TAKEDOWN, ""))) return { cls: "leave_up", why: "A line says no takedown" };
  return { cls: "takedown", why: CUSTOMER_JOB.test(t) ? "Customer owned lights: take down, leave at the house" : "Holiday install" };
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const lineId = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) | 0; return (h >>> 0).toString(36); };

/** The takedown checklist lines: the job's lines plus anything the invoice added (an upsell at install), merged. */
export function buildLines(jobTitle: string, job: SrcLine[], invoice: SrcLine[] = []): TdLine[] {
  const customerJob = CUSTOMER_JOB.test(jobTitle);
  const out: TdLine[] = [];
  const add = (l: SrcLine, from: "job" | "invoice") => {
    if (!l.name?.trim() || NOT_GEAR.test(l.name) || NOT_GEAR.test(cleanName(l.name))) return;
    const qty = Math.max(0, Math.round(Number(l.qty ?? 1)));
    if (!qty) return;
    const name = cleanName(l.name) || l.name.trim();
    const owner: Owner = l.owner ?? (customerJob || CUSTOMER_NAME.test(l.name) || CUSTOMER_DESC.test(l.description || "") ? "customer" : "ours");
    const stays = PERMANENT_JOB.test(l.name) || BISTRO.test(l.name);
    const action: Action = stays ? "stays" : owner === "customer" ? "leave" : "take";
    const cat = catOf(name, l.description);
    const why = stays ? "Permanent / bistro: stays up" : owner === "customer" ? (cat === "wreath" ? "Customer's own wreath: don't take it" : "Customer owns it: take down, leave at the house") : undefined;
    out.push({ key: lineId(`${from}|${norm(name)}|${out.length}`), name, description: l.description?.trim().slice(0, 300) || undefined, qty, cat, owner, action, from, images: l.images ?? [], why });
  };
  job.forEach((l) => add(l, "job"));
  const extra: TdLine[] = [];
  const keep = out.splice(0);
  invoice.forEach((l) => add(l, "invoice"));
  extra.push(...out.splice(0));
  out.push(...mergeLines(keep, extra));
  // A customer-owned wreath is not ours to handle at all: it never shows as a pick-up, only as a "don't take" note.
  for (const l of out) if (l.cat === "wreath" && l.owner === "customer") l.action = customerJob ? "leave" : "stays";
  return out;
}

/** Cross-reference a second list (the invoice, or another job at the same house) against the base list.
    A line with the same name as a base line is the same piece, listed once (the larger quantity wins, in case it was
    upsold on the day); only lines the base doesn't have are added, as extras. Each base line matches at most once,
    so a job that really has two tree lines keeps both. */
export function mergeLines(base: TdLine[], more: TdLine[]): TdLine[] {
  const out = base.map((l) => ({ ...l, images: [...l.images] }));
  const used = new Set<number>();
  for (const l of more) {
    const i = out.findIndex((b, k) => !used.has(k) && k < base.length && norm(b.name) === norm(l.name));
    if (i >= 0) { used.add(i); out[i].qty = Math.max(out[i].qty, l.qty); out[i].images = [...new Set([...out[i].images, ...l.images])]; continue; }
    out.push({ ...l, key: out.some((b) => b.key === l.key) ? `${l.key}x${out.length}` : l.key });
  }
  return out;
}

/** Counts for the top of the card: trees, wreaths, everything else, and what we bring back. */
export function counts(lines: TdLine[]) {
  const by = (a: Action) => lines.filter((l) => l.action === a);
  const n = (xs: TdLine[], c?: Cat) => xs.filter((l) => !c || l.cat === c).reduce((t, l) => t + l.qty, 0);
  const take = by("take"), leave = by("leave");
  return {
    trees: n(take, "tree") + n(leave, "tree"), wreaths: n(take, "wreath"), lines: take.length + leave.length,
    bringBack: n(take), leaveAtHouse: n(leave), staysUp: by("stays").length,
    designMismatch: lines.filter((l) => l.designCount != null && (l.cat === "tree" || l.cat === "wreath") && l.designCount !== l.qty).map((l) => l.key),
  };
}

/** Rough on-site minutes for a takedown: about 40% of the install's time, by what's up (never prices). */
export function takedownMinutes(lines: TdLine[]) {
  // Crew minutes to take one piece down, line by line. Trees wrapped up the trunk and branches take the longest
  // (a tall wrapped tree is half an hour); roofline is by the foot when the line is in feet.
  const per: Record<Cat, number> = { roofline: 18, tree: 15, wreath: 4, garland: 6, bushes: 8, pillar: 5, railing: 6, pathway: 4, window: 5, arch: 8, inflatable: 5, other: 8 };
  let m = 10; // ladder, cords, timers and packing the van
  for (const l of lines.filter((x) => x.action !== "stays")) {
    const q = Math.max(1, l.qty || 1);
    if (l.cat === "roofline") { m += q >= 20 ? Math.round(q / 3) : per.roofline * q; continue; }
    if (l.cat === "tree") {
      const ft = Number((`${l.name} ${l.description ?? ""}`.match(/(\d{1,2})\s*(?:ft|feet|foot|')/i) ?? [])[1]) || 0;
      const wrapped = /trunk|branch|canopy/i.test(`${l.name} ${l.description ?? ""}`);
      m += q * (ft >= 20 ? 40 : ft >= 12 || wrapped ? 30 : per.tree);
      continue;
    }
    m += per[l.cat] * q;
  }
  return Math.max(20, Math.round(m / 5) * 5);
}
