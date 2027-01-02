import { NextResponse } from "next/server";
import Anthropic from "@anthropic-ai/sdk";
import { requireRole } from "@/lib/auth";
import { aiKey } from "@/lib/cxSummary";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Office: last seasons' untitled takedown photos.
    { action: "pick", fileId, stopId }  this photo is this customer's house (also confirms a suggestion)
    { action: "clear", fileId }         undo a pick
    { action: "suggest" }               Claude suggests more matches for ~45 s; call again until left is 0 */
export async function POST(req: Request) {
  const s = await requireRole("owner", "manager");
  if (s instanceof NextResponse) return s;
  const b = (await req.json().catch(() => ({}))) as { action?: string; fileId?: string; stopId?: string; again?: boolean };
  const { loadSeason, whoOf, SEASON_KEY } = await import("@/lib/takedown/season");
  const { setPick, getSuggestions, setSuggestions } = await import("@/lib/takedown/photoPicks");
  const { kvDel } = await import("@/lib/store");
  if (b.action === "pick" || b.action === "clear") {
    if (!b.fileId) return NextResponse.json({ error: "Which photo?" }, { status: 400 });
    if (b.action === "clear") await setPick(b.fileId, null);
    else {
      const stop = (await loadSeason()).stops.find((x) => x.id === b.stopId);
      if (!stop) return NextResponse.json({ error: "Customer not found" }, { status: 404 });
      await setPick(b.fileId, { who: whoOf(stop), client: stop.client, at: Date.now(), by: s.name });
    }
    await kvDel(SEASON_KEY).catch(() => {});
    return NextResponse.json({ ok: true });
  }
  if (b.action !== "suggest") return NextResponse.json({ error: "Unknown action" }, { status: 400 });

  const key = await aiKey();
  if (!key) return NextResponse.json({ error: "Paste a Claude key once on any customer page first.", left: 0 }, { status: 400 });
  const { stops, photoReport } = await loadSeason();
  const { loadDriveIndex } = await import("@/lib/drive");
  const idx = await loadDriveIndex();
  const have = await getSuggestions();
  const un = photoReport?.unassigned ?? [];
  const todo = un.filter((u) => !have[u.fileId] || (b.again && !have[u.fileId].who) || (have[u.fileId].error && Date.now() - have[u.fileId].at > 3600_000));
  if (!todo.length) return NextResponse.json({ left: 0, read: 0, found: 0, suggested: un.filter((u) => u.suggest).length, total: un.length });

  const { copyDrivePhoto } = await import("@/lib/jobImages");
  const { suggestOne } = await import("@/lib/takedown/photoSuggest");
  const { pointsFor } = await import("@/lib/crm/geo");
  const homes = stops.filter((x) => x.cls !== "skip");
  const pts = await pointsFor(homes.map((x) => ({ address: x.address, lat: x.lat, lng: x.lng })), false).catch(() => homes.map(() => null));
  const ptOf = new Map(homes.map((x, i) => [x.id, pts[i]]));
  const binNum = (v?: string) => (v ?? "").match(/\d{1,4}[a-z]?/i)?.[0]?.toLowerCase() ?? "";
  // Whose photo each matched takedown photo is, and when every photo was taken.
  const owner = new Map<string, (typeof stops)[number]>();
  for (const x of homes) for (const p of x.past) if (p.kind === "takedown" && p.sure) owner.set(p.fileId, x);
  const timed = idx.takedownPhotos.filter((p) => p.at).sort((a, c) => a.at! - c.at!);
  const km = (a: { lat: number; lng: number }, c: { lat: number; lng: number }) => {
    const r = Math.PI / 180, x = (c.lng - a.lng) * r * Math.cos(((a.lat + c.lat) / 2) * r), y = (c.lat - a.lat) * r;
    return Math.sqrt(x * x + y * y) * 6371;
  };
  const neighbors = (fileId: string) => async () => {
    const i = timed.findIndex((p) => p.fileId === fileId);
    if (i < 0) return [];
    const t = timed[i].at!;
    const near: typeof stops = [];
    // The matched photos taken closest before and after it on the same day (up to 3 each way).
    for (const dir of [-1, 1]) {
      let got = 0;
      for (let j = i + dir; j >= 0 && j < timed.length && got < 3 && Math.abs(timed[j].at! - t) < 5 * 3600_000; j += dir) {
        const o = owner.get(timed[j].fileId);
        if (o && !near.includes(o)) { near.push(o); got++; }
      }
    }
    // Plus the other houses on the list within 1 km of those (the same street or neighborhood).
    const around = homes.filter((h) => !near.includes(h) && h.past.length && near.some((n) => { const a = ptOf.get(n.id), c = ptOf.get(h.id); return a && c && km(a, c) < 1; }));
    return [...near, ...around].slice(0, 6);
  };

  const client = new Anthropic({ apiKey: key, timeout: 40_000, maxRetries: 1 });
  const until = Date.now() + 40_000;
  const out: Record<string, import("@/lib/takedown/photoPicks").Suggest> = {};
  const work = todo.slice(0, 24);
  for (let k = 0; k < work.length && Date.now() < until; k += 4) {
    await Promise.all(work.slice(k, k + 4).map(async (u) => {
      try {
        out[u.fileId] = await suggestOne({
          client, photo: { fileId: u.fileId, year: u.year, at: u.at }, url: (id, y) => copyDrivePhoto(id, y), stops: homes, who: whoOf,
          binOwner: (n) => homes.filter((h) => binNum(h.bin) === n.toLowerCase()), neighbors: neighbors(u.fileId),
        });
      } catch (e: any) { out[u.fileId] = { why: "", error: String(e?.message || e).slice(0, 200), at: Date.now() }; }
    }));
  }
  await setSuggestions(out);
  await kvDel(SEASON_KEY).catch(() => {});
  const found = Object.values(out).filter((x) => x.who).length;
  return NextResponse.json({ left: Math.max(0, todo.length - Object.keys(out).length), read: Object.keys(out).length, found, total: un.length });
}
