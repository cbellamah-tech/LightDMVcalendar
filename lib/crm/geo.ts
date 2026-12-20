/* Map points for CRM addresses: the property's own lat/lng when it has one, else the app's shared geocode cache
   (lib/tracker.ts), with missing addresses looked up in the background (never while a page waits). */
type P = { lat: number; lng: number };

export async function pointsFor(rows: { address: string; lat?: number; lng?: number }[], lookUp = true): Promise<(P | null)[]> {
  const out: (P | null)[] = rows.map((r) => (Number.isFinite(r.lat) && Number.isFinite(r.lng) ? { lat: r.lat!, lng: r.lng! } : null));
  const need = rows.map((r, i) => (out[i] || !r.address ? "" : r.address));
  if (!need.some(Boolean)) return out;
  try {
    const { geoFor, geocodeMissing } = await import("../tracker");
    const got = await geoFor(need);
    got.forEach((g, i) => { if (!out[i] && g) out[i] = g; });
    const missing = need.filter((a, i) => a && !got[i]);
    if (lookUp && missing.length) geocodeMissing(missing, 8_000).catch(() => {});
  } catch { /* standalone CRM: no geocoder */ }
  return out;
}
