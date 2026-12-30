import { kvGetMany, kvSetMany } from "../store";

/* Map points for a whole season of houses at once: the US Census batch geocoder takes up to 10,000 addresses in
   one request (free, no key), so routes can be planned on the first try instead of one lookup a second. Points
   go in the same cache the tracker and the CRM read (lib/tracker.ts GEO keys). */

type P = { lat: number; lng: number };
const csvCell = (s: string) => `"${s.replace(/"/g, "'")}"`;

function split(addr: string) {
  const parts = addr.split(",").map((x) => x.trim()).filter(Boolean);
  const last = parts[parts.length - 1] || "";
  const m = last.match(/^([A-Za-z .]+?)\s*(\d{5})?$/);
  const zip = m?.[2] || (addr.match(/\b(\d{5})\b(?!.*\d{5})/)?.[1] ?? "");
  const state = /^(DC|MD|VA|Virginia|Maryland|District of Columbia)$/i.test(m?.[1]?.trim() || "") ? m![1].trim() : "";
  return { street: parts[0] || addr, city: parts.length > 2 ? parts[parts.length - 2] : parts[1] || "", state, zip };
}

/** Looks up every address with no point yet. Returns how many were found. */
export async function geocodeBatch(addresses: string[], timeoutMs = 50_000): Promise<number> {
  const { GEO } = await import("../tracker");
  const list = [...new Set(addresses.filter((a) => a && a.length > 5))];
  if (!list.length) return 0;
  const known = await kvGetMany<any>(list.map(GEO));
  const need = list.filter((_, i) => !known[i] || (!("lat" in known[i]) && Date.now() - known[i].at > 86400_000));
  if (!need.length) return 0;
  const body = need.slice(0, 9000).map((a, i) => { const s = split(a); return [i, s.street, s.city, s.state, s.zip].map((x) => csvCell(String(x))).join(","); }).join("\n");
  const form = new FormData();
  form.set("addressFile", new Blob([body], { type: "text/csv" }), "addresses.csv");
  form.set("benchmark", "Public_AR_Current");
  const r = await fetch("https://geocoding.geo.census.gov/geocoder/locations/addressbatch", { method: "POST", body: form, signal: AbortSignal.timeout(timeoutMs) });
  if (!r.ok) throw new Error(`Census geocoder answered ${r.status}`);
  const text = await r.text();
  const out: [string, unknown][] = [];
  let found = 0;
  for (const line of text.split(/\r?\n/)) {
    const cells = line.match(/("([^"]*)"|[^,]+)/g)?.map((c) => c.replace(/^"|"$/g, "")) ?? [];
    const i = Number(cells[0]);
    if (!Number.isInteger(i) || !need[i]) continue;
    const match = cells[2] === "Match";
    const coords = cells.find((c) => /^-?\d+\.\d+,-?\d+\.\d+$/.test(c));
    if (match && coords) { const [lng, lat] = coords.split(",").map(Number); out.push([GEO(need[i]), { lat, lng } as P]); found++; }
    else out.push([GEO(need[i]), { miss: true, at: Date.now() }]);
  }
  if (out.length) await kvSetMany(out);
  return found;
}
