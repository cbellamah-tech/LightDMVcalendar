import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { requireRole } from "@/lib/auth";
import { kvGetMany, kvSet } from "@/lib/store";
import { aiKey } from "@/lib/cxSummary";
import { VIS, cachedSeason, urlKey, type Vision } from "@/lib/takedown/season";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* Reads each tree and wreath line's design picture with Claude and counts what's drawn on it (lit trees, wreaths),
   so the takedown card can say "Quote: 3 trees · design shows 3" and flag a mismatch. A picture is read once.
   The page calls this until nothing is left. Uses the Claude key an owner pasted once (or ANTHROPIC_API_KEY). */

const MODEL = "claude-sonnet-5-6";
const SCHEMA = {
  type: "object", additionalProperties: false, required: ["trees", "wreaths", "note"],
  properties: {
    trees: { type: "integer", description: "How many separate trees (or tall shrubs shaped like trees) have holiday lights drawn or shown on them. 0 if none." },
    wreaths: { type: "integer", description: "How many wreaths are shown. 0 if none." },
    note: { type: "string", description: "Under 12 words: anything that makes the count unsure, else empty." },
  },
} as const;
const SYSTEM = "You check holiday lighting design mockups for Light DMV, a Christmas light company. Each picture is a photo of a customer's house with the planned lights drawn on. Count only what is lit or added by the design, not trees with no lights. Answer in the JSON asked for.";

export async function POST() {
  const s = await requireRole("owner", "manager");
  if (s instanceof NextResponse) return s;
  const key = await aiKey();
  if (!key) return NextResponse.json({ error: "Paste a Claude key once on any customer page first.", left: 0 }, { status: 400 });
  const stops = await cachedSeason(5 * 60_000);
  const urls = [...new Set(stops.filter((x) => x.cls === "takedown").flatMap((x) => x.lines.filter((l) => (l.cat === "tree" || l.cat === "wreath") && l.images[0]).map((l) => l.images[0])))];
  // Last season's takedown photo of each house in Drive (copied into our storage first), counted the same way.
  const past = [...new Map(stops.filter((x) => x.cls === "takedown").map((x) => x.past.find((p) => p.kind === "takedown") ?? x.past[0]).filter(Boolean).map((p) => [p!.fileId, p!])).values()];
  const keys = [...urls.map((u) => VIS + urlKey(u)), ...past.map((p) => VIS + "drive:" + p.fileId)];
  const have = await kvGetMany<Vision>(keys);
  const stale = (i: number) => !have[i] || (have[i]!.error && Date.now() - have[i]!.at > 6 * 3600_000);
  const todo: { key: string; url?: string; fileId?: string; year?: number; photo?: boolean }[] = [
    ...urls.map((u, i) => ({ key: keys[i], url: u })).filter((_, i) => stale(i)),
    ...past.map((p, i) => ({ key: keys[urls.length + i], fileId: p.fileId, year: p.year, photo: true })).filter((_, i) => stale(urls.length + i)),
  ];
  const client = new Anthropic({ apiKey: key, timeout: 40_000, maxRetries: 1 });
  const until = Date.now() + 45_000;
  let done = 0;
  const one = async (t: (typeof todo)[number]) => {
    const v: Vision = { at: Date.now() };
    try {
      const u = t.url ?? (await (await import("@/lib/jobImages")).copyDrivePhoto(t.fileId!, t.year));
      const r = await client.messages.create({
        model: MODEL, max_tokens: 400, system: SYSTEM,
        output_config: { format: { type: "json_schema", schema: SCHEMA as any } },
        messages: [{ role: "user", content: [{ type: "image", source: { type: "url", url: u } }, { type: "text", text: t.photo ? "This is a real photo of the house with last season's lights up (no drawing). Count the lit trees and the wreaths." : "Count the lit trees and the wreaths in this design." }] }],
      } as any);
      const text = (r.content as any[]).flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      const j = JSON.parse(text);
      v.trees = Math.max(0, Math.round(Number(j.trees) || 0)); v.wreaths = Math.max(0, Math.round(Number(j.wreaths) || 0)); v.note = String(j.note || "").slice(0, 120) || undefined;
    } catch (e: any) { v.error = String(e?.message || e).slice(0, 200); }
    await kvSet(t.key, v);
    done++;
  };
  for (let i = 0; i < todo.length && Date.now() < until; i += 4) await Promise.all(todo.slice(i, i + 4).map(one));
  return NextResponse.json({ read: done, left: Math.max(0, todo.length - done), total: urls.length + past.length });
}
