import { randomInt } from "node:crypto";
import { kvGet, kvSet } from "../store";
import { hashPin, listUsers, saveUsers, slug, type User } from "../users";
import { getSettings, saveSettings } from "./plan";

/* Sign-ins for the takedown crew leads (chris, 2026-12-31: "give me logins for the crew leads to only see their
   jobs"). Every lead on the takedown Leads list who isn't an owner gets a crew lead user with the same crew as their
   route, so the Jobs tab and /route show only their own houses. A lead with no PIN gets a random 4 digit one; the
   new PIN is kept for the owners to read on /route until they hide it (it is never in the code). */

const PINS = "ldmv:td:leadPins";
export type LeadLogin = { userId: string; name: string; pin: string | null; hasPin: boolean };

const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase().trim() === b.toLowerCase().trim();
const first = (s?: string) => (s ?? "").toLowerCase().trim().split(/\s+/)[0];

export async function ensureLeadLogins(): Promise<LeadLogin[]> {
  const [s, users, pins0] = await Promise.all([getSettings(), listUsers(), kvGet<Record<string, string>>(PINS)]);
  const pins = { ...(pins0 ?? {}) };
  let usersChanged = false, leadsChanged = false, pinsChanged = false;
  const out: LeadLogin[] = [];
  for (const lead of s.leads) {
    if (!lead.on) continue;
    const match = (u: User) => u.active && (same(u.name, lead.name) || same(u.jobberName, lead.name));
    let u = users.find(match) ?? users.find((x) => x.active && first(x.name) === first(lead.name) && x.role !== "signs");
    if (u && (u.role === "owner" || u.role === "manager")) continue; // owners and the office already see everything
    if (!u) {
      let id = slug(lead.name);
      while (users.some((x) => x.id === id)) id = `${id}-2`;
      u = { id, name: lead.name, role: "lead", crew: lead.crew, jobberName: lead.name, active: true };
      users.push(u); usersChanged = true;
    }
    if (u.role !== "lead") { u.role = "lead"; usersChanged = true; }
    // The route and the login share one crew: the user's crew wins when it already has one.
    if (!u.crew) { u.crew = lead.crew; usersChanged = true; }
    else if (u.crew !== lead.crew) { lead.crew = u.crew; leadsChanged = true; }
    if (!u.pinHash) {
      const pin = String(randomInt(0, 10000)).padStart(4, "0");
      u.pinHash = hashPin(pin); pins[u.id] = pin; usersChanged = true; pinsChanged = true;
    }
    out.push({ userId: u.id, name: u.name, pin: pins[u.id] ?? null, hasPin: !!u.pinHash });
  }
  await Promise.all([
    usersChanged ? saveUsers(users) : null,
    leadsChanged ? saveSettings(s) : null,
    pinsChanged ? kvSet(PINS, pins) : null,
  ]);
  return out;
}

/** A new PIN for one lead (owner tapped "New PIN"). */
export async function resetLeadPin(userId: string) {
  const users = await listUsers();
  const u = users.find((x) => x.id === userId && x.role === "lead");
  if (!u) return null;
  const pin = String(randomInt(0, 10000)).padStart(4, "0");
  u.pinHash = hashPin(pin);
  await saveUsers(users);
  await kvSet(`ldmv:loginfail:${u.id}`, { n: 0, at: 0 });
  const pins = { ...((await kvGet<Record<string, string>>(PINS)) ?? {}), [u.id]: pin };
  await kvSet(PINS, pins);
  return pin;
}

/** Stop showing the PINs (the leads have them). They still work. */
export const hideLeadPins = () => kvSet(PINS, {});
