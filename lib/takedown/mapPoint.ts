/* The office's own fix for a house the map can't find: a Google Maps link, "lat, lng", or a better address.
   Pure helpers (no kv) so they can be tested on their own. */
export type LL = { lat: number; lng: number };

const ok = (p: LL) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.lat > 37.5 && p.lat < 40.2 && p.lng > -79 && p.lng < -76;

/** A point written in the text: "38.9, -77.0", a Google Maps link (@lat,lng / q=lat,lng / !3dLAT!4dLNG / ll=), or null. */
export function pointIn(text: string): LL | null {
  const t = decodeURIComponent(text.trim());
  const pats = [/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/, /@(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /[?&](?:q|ll|query|destination|center)=(-?\d+\.\d+),\s*(-?\d+\.\d+)/, /^\s*\(?(-?\d{2}\.\d+)\s*,\s*(-?\d{2}\.\d+)\)?\s*$/];
  for (const re of pats) {
    const m = t.match(re);
    if (m) { const p = { lat: Number(m[1]), lng: Number(m[2]) }; if (ok(p)) return p; }
  }
  return null;
}

/** An address written in a Google Maps link (/maps/place/<address>/ or ?q=<address>), else the text itself. */
export function addressIn(text: string): string {
  const t = text.trim();
  try {
    if (/^https?:\/\//i.test(t)) {
      const u = new URL(t);
      const place = u.pathname.match(/\/place\/([^/]+)/)?.[1];
      const q = u.searchParams.get("q") || u.searchParams.get("query") || u.searchParams.get("destination");
      const a = (place ?? q ?? "").replace(/\+/g, " ");
      return decodeURIComponent(a).trim();
    }
  } catch { /* not a link */ }
  return t;
}
export const inArea = ok;
