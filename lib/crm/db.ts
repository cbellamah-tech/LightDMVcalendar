import { randomBytes } from "node:crypto";
import { kvDel, kvDelPrefix, kvGet, kvGetMany, kvGetPrefix, kvSet, kvSetMany } from "../store";
import type { Col, CollectionMap, Settings } from "./types";

/* Storage for the CRM. One key per record (crm:<collection>:<id>) so edits never clobber each other, and a
   per-collection revision stamp so a warm server keeps whole collections in memory and only re-reads a
   collection after something in it changed. */

const P = "crm:";
const recKey = (col: Col, id: string) => `${P}${col}:${id}`;
const revKey = (col: Col) => `${P}rev:${col}`;

type Cached = { rev: string; rows: Map<string, unknown> };
const g = globalThis as unknown as { __crmCache?: Map<Col, Cached> };
const cache = (g.__crmCache ??= new Map());

export const newId = (prefix = "") => prefix + randomBytes(8).toString("base64url").replace(/[-_]/g, "").slice(0, 10).toLowerCase() + randomBytes(2).toString("hex");
export const newToken = () => randomBytes(18).toString("base64url");
export const nowIso = () => new Date().toISOString();

async function revs(cols: Col[]) {
  const vals = await kvGetMany<string>(cols.map(revKey));
  return new Map(cols.map((c, i) => [c, vals[i] ?? "0"]));
}

async function bump(col: Col) {
  const rev = Date.now().toString(36) + randomBytes(3).toString("hex");
  await kvSet(revKey(col), rev);
  return rev;
}

/** Every record of several collections at once (one revision check, then only the stale collections are read). */
export async function loadMany<K extends Col>(cols: K[]): Promise<{ [P in K]: CollectionMap[P][] }> {
  const current = await revs(cols);
  const out = {} as { [P in K]: CollectionMap[P][] };
  await Promise.all(cols.map(async (c) => {
    const rev = current.get(c)!;
    let hit = cache.get(c);
    if (!hit || hit.rev !== rev) {
      const rows = await kvGetPrefix<CollectionMap[K]>(`${P}${c}:`);
      hit = { rev, rows: new Map(rows.map(([k, v]) => [k.slice(P.length + c.length + 1), v])) };
      cache.set(c, hit);
    }
    out[c] = [...hit.rows.values()].map((v) => structuredClone(v)) as CollectionMap[K][];
  }));
  return out;
}

export async function list<K extends Col>(col: K): Promise<CollectionMap[K][]> {
  return (await loadMany([col]))[col];
}

export async function get<K extends Col>(col: K, id: string): Promise<CollectionMap[K] | null> {
  if (!id) return null;
  return kvGet<CollectionMap[K]>(recKey(col, id));
}

export async function put<K extends Col>(col: K, rec: CollectionMap[K] & { id: string }): Promise<CollectionMap[K]> {
  await kvSet(recKey(col, rec.id), rec);
  const rev = await bump(col);
  const hit = cache.get(col);
  if (hit) { hit.rows.set(rec.id, structuredClone(rec)); hit.rev = rev; }
  return rec;
}

export async function putMany<K extends Col>(col: K, recs: (CollectionMap[K] & { id: string })[]) {
  if (!recs.length) return;
  await kvSetMany(recs.map((r) => [recKey(col, r.id), r]));
  const rev = await bump(col);
  const hit = cache.get(col);
  if (hit) { for (const r of recs) hit.rows.set(r.id, structuredClone(r)); hit.rev = rev; }
}

/** Records brought in from Jobber have ids like "j_" + 14 hex characters (see jobberImport.jid). */
export const fromJobberId = (id: string) => /^[cqjvip]_[0-9a-f]{14}$/.test(id);
const GONE = `${P}meta:jobber:gone`;
/** Jobber records someone deleted in the CRM: the daily Jobber refresh must not bring them back. */
export const jobberGone = async () => new Set((await kvGet<string[]>(GONE)) ?? []);

export async function remove(col: Col, id: string) {
  if (fromJobberId(id)) { const g = await jobberGone(); if (!g.has(id)) { g.add(id); await kvSet(GONE, [...g]); } }
  await kvDel(recKey(col, id));
  const rev = await bump(col);
  const hit = cache.get(col);
  if (hit) { hit.rows.delete(id); hit.rev = rev; }
}

/** Next document number (quote #, job #, invoice #...). Starts at `start` the first time. */
export async function nextNum(col: Col, start = 1): Promise<number> {
  const key = `${P}seq:${col}`;
  const cur = (await kvGet<number>(key)) ?? 0;
  let next = Math.max(cur + 1, start);
  // If records were imported with higher numbers, continue after them.
  if (cur === 0) {
    const rows = (await list(col)) as { num?: number }[];
    next = Math.max(next, ...rows.map((r) => (r.num ?? 0) + 1));
  }
  await kvSet(key, next);
  return next;
}
export async function setSeq(col: Col, value: number) { await kvSet(`${P}seq:${col}`, value); }

const SETTINGS = `${P}settings`;
export async function getSettingsRaw() { return kvGet<Settings>(SETTINGS); }
export async function saveSettings(s: Settings) { await kvSet(SETTINGS, s); return s; }

/** Small extra state (cleared marks, import progress...). */
export const meta = {
  get: <T>(k: string) => kvGet<T>(`${P}meta:${k}`),
  set: <T>(k: string, v: T) => kvSet(`${P}meta:${k}`, v),
  del: (k: string) => kvDel(`${P}meta:${k}`),
};

/** Erase every CRM record (Settings > Start over). */
export async function wipeAll(cols: Col[]) {
  for (const c of cols) {
    await kvDelPrefix(`${P}${c}:`);
    await kvDel(`${P}seq:${c}`);
    await bump(c);
    cache.delete(c);
  }
  await kvDel(GONE);
}
