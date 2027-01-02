import { kvGet, kvSet } from "./store";

/* "For next year": what the takedown crew notes about a house so next season's install goes faster (chris,
   2027-01-02: outlet photo plus where on the house the outlet is). One record per house, kept in the app's store
   and shown on the customer's CRM page and on every later job at the same house. */
export type HouseNotes = {
  outlet?: string;          // where on the house the outlet is
  outletPhotos: string[];
  power?: string;           // timer and power setup
  access?: string;          // gate code, dog, parking, ladder spot
  notes?: string;           // damage or customer notes
  at?: number; by?: string; jobId?: string;
};
export const FIELDS = ["outlet", "power", "access", "notes"] as const;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const DIRS = new Set(["n", "s", "e", "w", "north", "south", "east", "west", "ne", "nw", "se", "sw"]);
/** Same house = house number + first word of the street name + the customer's last name. */
export function houseId(address: string, client: string): string | null {
  const w = norm(address.split(",")[0] || address).split(" ").filter(Boolean);
  const num = w.find((x) => /^\d+[a-z]?$/.test(x));
  if (!num) return null;
  const street = w.slice(w.indexOf(num) + 1).filter((x) => !DIRS.has(x))[0] ?? "";
  const last = norm(client.replace(/\(.*?\)/g, "").replace(/^sample:\s*/i, "")).split(" ").pop() ?? "";
  return `ldmv:house:${num} ${street}|${last}`;
}

export async function getHouseNotes(address: string, client: string): Promise<HouseNotes | null> {
  const k = houseId(address, client);
  return k ? kvGet<HouseNotes>(k) : null;
}

export async function saveHouseNotes(address: string, client: string, patch: Partial<HouseNotes> & { addPhotos?: string[]; removePhoto?: string }, by: string, jobId: string): Promise<HouseNotes | null> {
  const k = houseId(address, client);
  if (!k) return null;
  const cur = (await kvGet<HouseNotes>(k)) ?? { outletPhotos: [] };
  for (const f of FIELDS) if (typeof patch[f] === "string") cur[f] = String(patch[f]).slice(0, 500);
  if (patch.addPhotos?.length) cur.outletPhotos = [...new Set([...cur.outletPhotos, ...patch.addPhotos.filter((u) => typeof u === "string")])].slice(-6);
  if (patch.removePhoto) cur.outletPhotos = cur.outletPhotos.filter((u) => u !== patch.removePhoto);
  cur.at = Date.now(); cur.by = by; cur.jobId = jobId;
  await kvSet(k, cur);
  return cur;
}
