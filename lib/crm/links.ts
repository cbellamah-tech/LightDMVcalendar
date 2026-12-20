import { randomBytes } from "node:crypto";
import { kvGet, kvSet } from "../store";
import { get, put } from "./db";
import type { Client, Invoice, Quote } from "./types";

/* Dedicated short links, like Jobber's: each quote and invoice gets its own link the first time it is sent
   (/q/<code> or /i/<code>), and each client gets a referral link (/ref/<code>). The code points at the record,
   not at the client's hub token, so a link keeps working if the hub link is ever reset. */

export type LinkTarget = { kind: "quote" | "invoice" | "ref"; id: string };
const key = (code: string) => `crm:link:${code}`;
const ALPHA = "abcdefghjkmnpqrstuvwxyz23456789";
const makeCode = (n = 7) => Array.from(randomBytes(n), (b) => ALPHA[b % ALPHA.length]).join("");
const PATH = { quote: "q", invoice: "i", ref: "ref" } as const;

async function claim(t: LinkTarget) {
  for (let i = 0; i < 6; i++) {
    const code = makeCode(i < 3 ? 7 : 9);
    if (!(await kvGet(key(code)))) { await kvSet(key(code), t); return code; }
  }
  throw new Error("Couldn't make a link");
}

export const shortUrl = (origin: string, kind: LinkTarget["kind"], code: string) => `${origin}/${PATH[kind]}/${code}`;

/** The record's own link code, made (and saved on the record) the first time. */
export async function ensureDocCode<T extends Quote | Invoice>(kind: "quote" | "invoice", doc: T): Promise<T> {
  if (doc.linkCode) return doc;
  const code = await claim({ kind, id: doc.id });
  const col = kind === "quote" ? "quotes" : "invoices";
  const fresh = ((await get(col as "quotes", doc.id)) as T | null) ?? doc;
  const next = { ...fresh, linkCode: code } as T;
  await put(col as "quotes", next as Quote);
  return next;
}

export async function ensureRefCode(c: Client): Promise<Client> {
  if (c.refCode) return c;
  const code = await claim({ kind: "ref", id: c.id });
  const fresh = (await get("clients", c.id)) ?? c;
  const next = { ...fresh, refCode: code };
  await put("clients", next);
  return next;
}

/** Where a short link goes: the client's hub page for a quote or invoice, or the booking form for a referral. */
export async function resolveLink(kind: LinkTarget["kind"], code: string): Promise<string | null> {
  if (!/^[a-z0-9]{5,12}$/.test(code)) return null;
  const t = await kvGet<LinkTarget>(key(code));
  if (!t || t.kind !== kind) return null;
  if (kind === "ref") return `/book?ref=${code}`;
  const doc = await get(kind === "quote" ? "quotes" : "invoices", t.id);
  if (!doc) return null;
  const c = await get("clients", doc.clientId);
  if (!c?.hubToken) return null;
  return `/hub/${c.hubToken}/${kind}/${doc.id}`;
}

/** The client a referral code belongs to. */
export async function refOwner(code?: string): Promise<string | undefined> {
  if (!code || !/^[a-z0-9]{5,12}$/.test(code)) return undefined;
  const t = await kvGet<LinkTarget>(key(code));
  return t?.kind === "ref" ? t.id : undefined;
}
