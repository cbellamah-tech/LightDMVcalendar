import { meta, nowIso } from "./db";

/* Two short histories kept for the Settings > Account activity page and the Delete log report:
   team, permission and settings changes, and every record someone deleted. Newest first, capped. */

export type AccountEntry = { at: string; who: string; kind: string; text: string; lines?: [string, string, string][] };
export type DeleteEntry = { at: string; who: string; col: string; id: string; label: string; clientName?: string };

const CAP = 500;

export async function logAccount(who: string, kind: string, text: string, lines?: AccountEntry["lines"]) {
  const cur = (await meta.get<AccountEntry[]>("log:account")) ?? [];
  await meta.set("log:account", [{ at: nowIso(), who, kind, text, lines }, ...cur].slice(0, CAP));
}
export async function accountLog() { return (await meta.get<AccountEntry[]>("log:account")) ?? []; }

export async function logDelete(e: Omit<DeleteEntry, "at">) {
  const cur = (await meta.get<DeleteEntry[]>("log:delete")) ?? [];
  await meta.set("log:delete", [{ at: nowIso(), ...e }, ...cur].slice(0, CAP));
}
export async function deleteLog() { return (await meta.get<DeleteEntry[]>("log:delete")) ?? []; }
