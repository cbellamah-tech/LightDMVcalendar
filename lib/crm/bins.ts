import { clientName } from "./status";
import type { Client } from "./types";

/* Storage bin numbers. A bin typed on the client wins; otherwise the app's customer database (built from Jobber
   notes, Drive bin lists and takedown photos) is matched by phone, email or street. Outside the Light DMV app
   there is no customer database and only the typed bin shows. */

type Row = { id: string; name: string; phone?: string; email?: string; address?: string; bins?: string[] };
const digits = (x?: string) => (x || "").replace(/\D/g, "").slice(-10);
const street = (x?: string) => (x || "").toLowerCase().replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim().split(" ").slice(0, 2).join(" ");

let cache: { at: number; rows: Row[] } | null = null;
async function rows(): Promise<Row[]> {
  if (cache && Date.now() - cache.at < 60_000) return cache.rows;
  try {
    const { loadIndex } = await import("../customers");
    const all = (await loadIndex()) as Row[];
    cache = { at: Date.now(), rows: all.filter((r) => r.bins?.length) };
  } catch { cache = { at: Date.now(), rows: [] }; }
  return cache.rows;
}

export type BinInfo = { bin?: string; bins: string[]; source?: "typed" | "customer records"; household?: string };

function match(c: Client, all: Row[]): Row | undefined {
  const ph = [c.phone, c.phone2].map(digits).filter((x) => x.length === 10);
  const em = [c.email, c.email2].map((x) => (x || "").toLowerCase().trim()).filter(Boolean);
  const st = c.properties.map((p) => street(p.street1)).filter((x) => /^\d/.test(x));
  const nm = clientName(c).toLowerCase();
  return all.find((r) => (ph.length && ph.includes(digits(r.phone))) || (em.length && em.includes((r.email || "").toLowerCase())))
    ?? all.find((r) => st.length && st.includes(street(r.address)) && r.name.toLowerCase().split(" ").pop() === nm.split(" ").pop());
}

export async function binsForClient(c: Client): Promise<BinInfo> {
  const r = match(c, await rows());
  const found = r?.bins ?? [];
  if (c.bin) return { bin: c.bin, bins: [...new Set([c.bin, ...found])], source: "typed", household: r?.id };
  return { bin: found[0], bins: found, source: found.length ? "customer records" : undefined, household: r?.id };
}

/** Bin for every client at once (lists). */
export async function binsForClients(cs: Client[]): Promise<Map<string, string>> {
  const all = await rows();
  const out = new Map<string, string>();
  for (const c of cs) {
    if (c.bin) { out.set(c.id, c.bin); continue; }
    const b = all.length ? match(c, all)?.bins?.[0] : undefined;
    if (b) out.set(c.id, b);
  }
  return out;
}
