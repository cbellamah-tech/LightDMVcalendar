import { loadMany } from "./db";
import type { Job, LineItem, Quote } from "./types";

/* What we put up at a house, for the takedown crew: every line of the client's install (the latest install job,
   else their approved quotes) in plain words, split into what we bring back and what stays because the client
   owns it ("installation of your lights", "customer's wreath"). The office can flip any line on the job or quote
   (LineItem.owner). Never any prices. */

export type InstalledLine = { id: string; qty: number; name: string; description?: string; owner: "ours" | "customer"; guessed: boolean; from: string };

const CUSTOMER = /\b(customer|client|homeowner)('?s)?[- ]?(own(ed)?|provided|supplied)\b|\b(your|their|customer'?s|client'?s)\s+(own\s+)?(lights?|wreaths?|garland|decor(ations)?|strands?|inflatables?|trees?)\b|\binstall(ation)?\s+(of\s+)?(your|existing|customer)\b|\bexisting\s+(lights?|wreaths?|garland)\b|\b(leave|stays?)\s+(at|with)\s+(the\s+)?(house|home|customer)\b/i;
/** A takedown job: says takedown and isn't the install ("Installation, Maintenance, Takedown, and Storage" is the install). */
export const isTakedown = (title?: string) => /take\s?-?down|removal|tear\s?down/i.test(title || "") && !/install|permanent|bistro|no\s*take\s?-?down/i.test(title || "");

export function ownerOf(l: Pick<LineItem, "name" | "description" | "owner">): { owner: "ours" | "customer"; guessed: boolean } {
  if (l.owner) return { owner: l.owner, guessed: false };
  return { owner: CUSTOMER.test(`${l.name} ${l.description || ""}`) ? "customer" : "ours", guessed: true };
}

const lines = (items: LineItem[], from: string): InstalledLine[] => items.filter((l) => (!l.optional || l.selected) && l.qty > 0 && !/discount|deposit|tax|fee\b|travel|trip charge/i.test(l.name))
  .map((l) => ({ id: l.id, qty: l.qty, name: l.name, description: l.description?.slice(0, 400), from, ...ownerOf(l) }));

/** The install behind a takedown job: the client's latest non-takedown job before it, else their approved quotes this season. */
/** One job's own lines (an install job shows what it puts up). */
export const jobLines = (j: Job) => ({ lines: lines(j.items, `job #${j.num}`), source: `Job #${j.num}: ${j.title}`, sources: { [`job #${j.num}`]: j.id } });

export async function installedFor(clientId: string, takedownJobId?: string): Promise<{ lines: InstalledLine[]; source: string | null; sources?: Record<string, string> }> {
  const d = await loadMany(["jobs", "quotes"]);
  const me = d.jobs.find((j) => j.id === takedownJobId);
  const jobs = d.jobs.filter((j: Job) => j.clientId === clientId && j.id !== takedownJobId && !isTakedown(j.title) && j.items.length && (!me || (j.startDate || j.createdAt) <= (me.startDate || me.createdAt.slice(0, 10)) || !me.startDate))
    .sort((a, b) => (b.startDate || b.createdAt).localeCompare(a.startDate || a.createdAt));
  if (jobs[0]) return { lines: lines(jobs[0].items, `job #${jobs[0].num}`), source: `Job #${jobs[0].num}: ${jobs[0].title}`, sources: { [`job #${jobs[0].num}`]: jobs[0].id } };
  const qs = d.quotes.filter((q: Quote) => q.clientId === clientId && ["approved", "converted"].includes(q.status)).sort((a, b) => (b.approvedAt || b.createdAt).localeCompare(a.approvedAt || a.createdAt));
  if (qs[0]) return { lines: lines(qs[0].items, `quote #${qs[0].num}`), source: `Quote #${qs[0].num}: ${qs[0].title}`, sources: { [`quote #${qs[0].num}`]: qs[0].id } };
  return { lines: [], source: null };
}
