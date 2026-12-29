import { loadMany } from "./db";
import { pointsFor } from "./geo";
import { addressLine } from "./status";
import type { Client } from "./types";

/* "We've done your neighbors": homes near a client where the business has finished work, for the client hub and
   the link sent to a new lead. Only rough dots go out (snapped to a ~150 m grid and nudged), never names,
   addresses or exact spots, and the client's own home is left out. Needs at least 3 nearby homes to show. */

const R = 6371000, rad = Math.PI / 180;
const meters = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => {
  const x = (b.lng - a.lng) * rad * Math.cos(((a.lat + b.lat) / 2) * rad), y = (b.lat - a.lat) * rad;
  return Math.sqrt(x * x + y * y) * R;
};
// A fixed nudge per home (from its id), so dots don't jump between visits and can't be averaged back out.
const nudge = (id: string) => { let h = 2166136261; for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return ((h >>> 0) % 1000) / 1000 - 0.5; };
const snap = (v: number, step: number) => Math.round(v / step) * step;

export async function neighborsFor(c: Client, maxMiles = 2) {
  const d = await loadMany(["clients", "jobs", "visits"]);
  const doneClients = new Set(d.visits.filter((v) => v.completedAt && v.clientId).map((v) => v.clientId!));
  for (const j of d.jobs) if (j.status === "closed") doneClients.add(j.clientId);
  doneClients.delete(c.id);
  const home = c.properties[0];
  const others = d.clients.filter((x) => doneClients.has(x.id) && !x.archived && x.properties[0]);
  const pts = await pointsFor([{ address: addressLine(home), lat: home?.lat, lng: home?.lng }, ...others.map((x) => ({ address: addressLine(x.properties[0]), lat: x.properties[0].lat, lng: x.properties[0].lng }))]);
  const me = pts[0];
  if (!me) return null;
  const limit = maxMiles * 1609;
  const near = others.map((x, i) => ({ x, p: pts[i + 1] })).filter((r) => r.p && meters(me, r.p) <= limit && meters(me, r.p) > 40);
  if (near.length < 3) return { count: near.length, miles: maxMiles, center: null, dots: [] };
  const step = 0.0014;
  const dots = near.map(({ x, p }) => ({ lat: +(snap(p!.lat, step) + nudge(x.id) * step).toFixed(4), lng: +(snap(p!.lng, step) + nudge(x.id + "g") * step).toFixed(4) }));
  const closest = Math.min(...near.map((r) => meters(me, r.p!)));
  return { count: near.length, miles: maxMiles, closestBlocks: Math.max(1, Math.round(closest / 100)), center: { lat: +snap(me.lat, step).toFixed(4), lng: +snap(me.lng, step).toFixed(4) }, dots };
}
