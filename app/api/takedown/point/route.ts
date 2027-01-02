import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { addressIn, pointIn } from "@/lib/takedown/mapPoint";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Office: set the map point of a house the map can't find. Body { id, value }: value is a Google Maps link
    (short links too), "lat, lng", or a better address. Saved in the app's map cache for that house's address,
    then the plan runs again in the background. */
export async function POST(req: Request) {
  const s = await requireRole("owner", "manager");
  if (s instanceof NextResponse) return s;
  const b = (await req.json().catch(() => ({}))) as { id?: string; value?: string };
  const value = String(b.value ?? "").trim().slice(0, 2000);
  if (!b.id || !value) return NextResponse.json({ error: "Paste a Google Maps link, a lat, lng, or an address" }, { status: 400 });
  const { loadSeason } = await import("@/lib/takedown/season");
  const stop = (await loadSeason()).stops.find((x) => x.id === b.id);
  if (!stop) return NextResponse.json({ error: "House not found" }, { status: 404 });

  let text = value;
  // Short share links (maps.app.goo.gl, goo.gl/maps) point at the full link.
  if (/^https?:\/\/(maps\.app\.goo\.gl|goo\.gl)\//i.test(text)) {
    for (let i = 0; i < 4 && /^https?:/i.test(text); i++) {
      const r = await fetch(text, { redirect: "manual", signal: AbortSignal.timeout(8000) }).catch(() => null);
      const loc = r?.headers.get("location");
      if (!loc) break;
      text = new URL(loc, text).toString();
    }
  }
  const { GEO, geocodeHard, geoFor } = await import("@/lib/tracker");
  const { kvSet, kvDel } = await import("@/lib/store");
  let pt = pointIn(text);
  if (!pt) {
    const addr = addressIn(text);
    if (!/^\s*\d/.test(addr)) return NextResponse.json({ error: "That link has no house in it. Drop a pin in Google Maps and share that link, or type the full address." }, { status: 400 });
    await kvDel(GEO(addr)).catch(() => {});
    await geocodeHard([addr], 40_000);
    pt = (await geoFor([addr]))[0];
    if (!pt) return NextResponse.json({ error: "Still not found. Drop a pin in Google Maps and paste that link." }, { status: 422 });
  }
  await kvSet(GEO(stop.address), { lat: pt.lat, lng: pt.lng, at: Date.now(), by: "office" });
  const { laterOnce } = await import("@/lib/background");
  const { makePlan, getPlan } = await import("@/lib/takedown/plan");
  const old = await getPlan();
  await laterOnce("td-replan", () => makePlan({ replan: true, start: old.start, days: 45, by: "Map point fixed" }), 5 * 60_000);
  return NextResponse.json({ ok: true, pt });
}
