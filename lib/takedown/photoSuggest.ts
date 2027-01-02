/* Claude looks at each untitled takedown photo and suggests whose house it is. Nothing is assigned until someone
   taps Confirm. Clues, strongest first:
     1. a bin number written on a bin in the photo (bin sheets say whose bin it is)
     2. a house number (and street) visible on the house or mailbox
     3. the photo next to it in time: untitled photos were taken on a route, so the houses photographed just
        before and after it (already matched) are its neighbors; Claude compares it with those neighbors'
        other photos. */
import Anthropic from "@anthropic-ai/sdk";
import type { Stop } from "./season";
import type { Suggest } from "./photoPicks";

const MODEL = "claude-sonnet-5-6";
const READ = {
  type: "object", additionalProperties: false, required: ["house", "houseNumber", "street", "bins", "words", "looks"],
  properties: {
    house: { type: "boolean", description: "true if the photo shows the outside of a house or building" },
    houseNumber: { type: "string", description: "The house number you can read on the house, door or mailbox. Empty if none is readable. Never guess." },
    street: { type: "string", description: "A street name you can read on a sign or mailbox. Empty if none." },
    bins: { type: "array", items: { type: "string" }, description: "Numbers or names written on any storage bin, box or tote in the photo. Empty if none." },
    words: { type: "string", description: "Any other readable text (names, labels). Empty if none." },
    looks: { type: "string", description: "Under 25 words: the house itself (siding/brick color, stories, door color, roof shape, garage, notable trees)." },
  },
} as const;
const PICK = {
  type: "object", additionalProperties: false, required: ["match", "confidence", "why"],
  properties: {
    match: { type: "integer", description: "Number of the candidate photo that shows the SAME house as the first photo, or 0 if none clearly does." },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    why: { type: "string", description: "Under 15 words: what matches (or why none does)." },
  },
} as const;

type Photo = { fileId: string; year: number; at?: number };
const json = (r: any) => JSON.parse((r.content as any[]).flatMap((b) => (b.type === "text" ? [b.text] : [])).join(""));

export async function suggestOne(o: {
  client: Anthropic; photo: Photo; url: (fileId: string, year?: number) => Promise<string>;
  stops: Stop[]; who: (s: Stop) => string; binOwner: (bin: string) => Stop[];
  neighbors: () => Promise<Stop[]>;
}): Promise<Suggest> {
  const at = Date.now();
  const target = await o.url(o.photo.fileId, o.photo.year);
  const r = await o.client.messages.create({
    model: MODEL, max_tokens: 500,
    system: "You help a Christmas light company sort last season's takedown photos. Read only what is really visible. Answer in the JSON asked for.",
    output_config: { format: { type: "json_schema", schema: READ as any } },
    messages: [{ role: "user", content: [{ type: "image", source: { type: "url", url: target } }, { type: "text", text: "What can you read and see in this takedown photo?" }] }],
  } as any);
  const seen = json(r) as { house: boolean; houseNumber: string; street: string; bins: string[]; words: string; looks: string };
  const seenText = [seen.houseNumber && `#${seen.houseNumber}`, seen.street, seen.bins.length && `bin ${seen.bins.join("/")}`, seen.looks].filter(Boolean).join(" · ").slice(0, 200);
  const as = (s: Stop, conf: Suggest["conf"], why: string): Suggest => ({ who: o.who(s), stopId: s.id, client: s.client, conf, why, at, seen: seenText });
  const one = (list: Stop[]) => { const w = new Set(list.map(o.who)); return w.size === 1 ? list[0] : null; };

  // 1. A bin number in the photo.
  for (const b of seen.bins) {
    const n = b.match(/\d{1,4}[a-z]?/i)?.[0];
    if (!n) continue;
    const s = one(o.binOwner(n));
    if (s) return as(s, "high", `Bin ${n} is in the photo`);
  }
  // 2. A house number (and street) in the photo.
  const num = seen.houseNumber.match(/^\d{1,6}[a-z]?/i)?.[0];
  if (num) {
    const withNum = o.stops.filter((s) => s.cls !== "skip" && new RegExp(`^\\s*${num}\\b`, "i").test(s.address));
    const st = seen.street.toLowerCase().split(/\s+/).filter((w) => w.length > 2 && !/^(street|road|drive|lane|court|avenue|place|way|north|south|east|west)$/.test(w));
    const onStreet = st.length ? withNum.filter((s) => st.some((w) => s.address.toLowerCase().includes(w))) : [];
    const s1 = one(onStreet);
    if (s1) return as(s1, "high", `House number ${num} and ${seen.street} are in the photo`);
    const s2 = one(withNum);
    if (s2) return as(s2, "medium", `House number ${num} is in the photo (only customer with that number)`);
  }
  if (!seen.house) return { why: "Not a photo of a house", at, seen: seenText };

  // 3. Compare with the houses photographed around the same time.
  const cands = (await o.neighbors()).filter((s) => s.past.some((p) => p.fileId !== o.photo.fileId)).slice(0, 6);
  if (!cands.length) return { why: "No readable number, and no matched photos taken near the same time", at, seen: seenText };
  const imgs = await Promise.all(cands.map(async (s) => {
    const p = s.past.find((x) => x.kind === "install" && x.fileId !== o.photo.fileId) ?? s.past.find((x) => x.fileId !== o.photo.fileId)!;
    return o.url(p.fileId, p.year).catch(() => "");
  }));
  const content: any[] = [{ type: "text", text: "Photo 0 (the one to place):" }, { type: "image", source: { type: "url", url: target } }];
  cands.forEach((_, i) => { if (imgs[i]) content.push({ type: "text", text: `Candidate ${i + 1}:` }, { type: "image", source: { type: "url", url: imgs[i] } }); });
  content.push({ type: "text", text: "Which candidate shows the same house as photo 0? Lights may be on in one and off in the other, and the angle and season may differ. Compare the building itself: shape, siding, windows, door, roof, garage, trees. Say 0 if none is clearly the same house." });
  const r2 = await o.client.messages.create({
    model: MODEL, max_tokens: 300,
    system: "You compare photos of houses for a Christmas light company. Be strict: only pick a candidate when the building clearly matches.",
    output_config: { format: { type: "json_schema", schema: PICK as any } },
    messages: [{ role: "user", content }],
  } as any);
  const pk = json(r2) as { match: number; confidence: "high" | "medium" | "low"; why: string };
  const s = pk.match >= 1 && pk.match <= cands.length && imgs[pk.match - 1] ? cands[pk.match - 1] : null;
  if (!s) return { why: `Compared with ${cands.length} houses from the same route: ${pk.why}`, at, seen: seenText };
  // A look-alike is never "high": the office confirms it.
  return as(s, pk.confidence === "high" ? "medium" : "low", `Looks like their house: ${pk.why}`);
}
