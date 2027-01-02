import { timesOf } from "@/lib/takedown/times";
import { NextResponse } from "next/server";
import { requireRole } from "@/lib/auth";
import { kvGetMany } from "@/lib/store";
import type { Checklist } from "@/lib/jobs";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Office: everything the crew entered on this client's takedowns (pieces down, photos and markups, notes, who and when).
    Body: { clientId, name, addresses: string[] }. */
export async function POST(req: Request) {
  const s = await requireRole("owner", "manager");
  if (s instanceof NextResponse) return s;
  const b = await req.json().catch(() => ({}));
  const { cachedSeason, houseKey } = await import("@/lib/takedown/season");
  const { SOPS } = await import("@/lib/sops");
  const stops = await cachedSeason();
  const last = String(b.name || "").replace(/\(.*?\)/g, "").trim().toLowerCase().split(/\s+/).pop() ?? "";
  const keys = new Set((Array.isArray(b.addresses) ? b.addresses : []).filter((a: unknown) => typeof a === "string").map((a: string) => houseKey(a)));
  const mine = stops.filter((x) => x.cls === "takedown" && ((b.clientId && x.crmClientId === b.clientId) || (x.address && keys.has(houseKey(x.address)) && x.client.toLowerCase().includes(last))));
  const checks = await kvGetMany<Checklist>(mine.map((x) => `ldmv:check:${x.id}`));
  const label = new Map(SOPS.takedown.items.map((i) => [i.id, i.text]));
  return NextResponse.json({
    takedowns: mine.map((x, i) => {
      const c = checks[i];
      const picked = c?.items?.["td-lines"]?.counts ?? {};
      return {
        id: x.id, title: x.title, address: x.address, bin: x.bin ?? null, jobNumber: x.jobNumber ?? null,
        arrivedAt: timesOf(c).arriveAt, completedAt: timesOf(c).finishAt, minutes: timesOf(c).minutes, gps: timesOf(c).gps, completedBy: c?.completedBy ?? null,
        lines: x.lines.filter((l) => l.action !== "stays").map((l) => ({ name: l.name, qty: l.qty, down: picked[l.key] ?? 0, leave: l.action === "leave" })),
        items: Object.entries(c?.items ?? {}).filter(([k]) => k !== "td-lines" && label.has(k)).map(([k, e]) => ({ id: k, text: label.get(k) ?? k, done: e.done, by: e.byName ?? e.by ?? null, photos: e.photos ?? [], note: e.note ?? null })).filter((e) => e.done || e.photos.length || e.note),
      };
    }),
  });
}
