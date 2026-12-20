import type { Member } from "./types";

/* Who can see and change what, per person (Jobber's user permissions). Each area has a level: none, view,
   edit (add and change) or delete. Presets match Jobber's roles; "Custom" is any mix. Owners of the app always
   have everything. Prices off hides every dollar amount on the person's work (the crew default). */

export type Level = 0 | 1 | 2 | 3;
export const LEVELS: { id: Level; label: string }[] = [{ id: 0, label: "None" }, { id: 1, label: "View" }, { id: 2, label: "View and edit" }, { id: 3, label: "View, edit and delete" }];
export type Area = "clients" | "requests" | "quotes" | "jobs" | "invoices" | "payments" | "expenses" | "reports" | "timesheets" | "team" | "books";
export const AREAS: { id: Area; label: string; desc: string }[] = [
  { id: "clients", label: "Clients and properties", desc: "Client details, contact info and addresses" },
  { id: "requests", label: "Requests", desc: "Work requests and assessments" },
  { id: "quotes", label: "Quotes", desc: "Quotes, templates and the products & services list" },
  { id: "jobs", label: "Jobs and schedule", desc: "Jobs, visits, the calendar and photos" },
  { id: "invoices", label: "Invoices", desc: "Invoices and reminders" },
  { id: "payments", label: "Payments", desc: "Recording and refunding payments" },
  { id: "expenses", label: "Expenses", desc: "Expenses tied to jobs" },
  { id: "reports", label: "Reports", desc: "Work and client reports (money reports stay with owners)" },
  { id: "timesheets", label: "Everyone's timesheets", desc: "Without this, people see only their own time" },
  { id: "team", label: "Team and crew pay", desc: "Team members, crews and weekly payroll" },
  { id: "books", label: "Bookkeeping", desc: "The books: categorizing, reconciling, bills, journal entries, receipts and money reports. Connecting banks and card processing stays with owners" },
];
export type Perms = Record<Area, Level> & { schedule: "own" | "all"; prices: boolean; completeOwn: boolean; preset?: string };

const all = (l: Level) => Object.fromEntries(AREAS.map((a) => [a.id, l])) as Record<Area, Level>;
export const PRESETS: { id: string; label: string; desc: string; perms: Perms }[] = [
  { id: "limited", label: "Limited worker", desc: "Sees and completes only their own visits. No prices, no client details beyond the visit.", perms: { ...all(0), schedule: "own", prices: false, completeOwn: true } },
  { id: "worker", label: "Worker", desc: "Their own visits plus client contact info and notes. No prices.", perms: { ...all(0), clients: 1, jobs: 1, schedule: "own", prices: false, completeOwn: true } },
  { id: "dispatcher", label: "Dispatcher", desc: "Books and moves everyone's work, adds clients and requests. No money.", perms: { ...all(0), clients: 2, requests: 2, jobs: 2, schedule: "all", prices: false, completeOwn: true } },
  { id: "manager", label: "Manager", desc: "Runs the work side: clients, quotes, jobs, invoices and payments. No bookkeeping.", perms: { ...all(3), team: 1, books: 0, schedule: "all", prices: true, completeOwn: true } },
  { id: "accountant", label: "Accountant (CPA)", desc: "Works the books like a bookkeeper: categorizes, reconciles, enters expenses, bills and journal entries, runs the reports. Sees invoices and payments but not the work side, and can't connect banks or card processing.", perms: { ...all(0), clients: 1, invoices: 1, payments: 1, expenses: 3, reports: 1, books: 3, schedule: "own", prices: true, completeOwn: false } },
  { id: "admin", label: "Admin", desc: "Everything on the work side, the team and crew pay included.", perms: { ...all(3), books: 0, schedule: "all", prices: true, completeOwn: true } },
];
const BY_ROLE: Record<Member["role"], string> = { admin: "admin", manager: "manager", dispatcher: "dispatcher", worker: "limited", accountant: "accountant" };

export function permsOf(m: Pick<Member, "role" | "perms"> | undefined, appRole: string): Perms {
  if (appRole === "owner") return { ...all(3), schedule: "all", prices: true, completeOwn: true, preset: "owner" };
  const base = PRESETS.find((p) => p.id === (m ? BY_ROLE[m.role] : appRole === "manager" ? "manager" : "limited"))!.perms;
  const out = { ...base, ...(m?.perms ?? {}) } as Perms;
  // An app login with the crew role never gets more than the work pages, whatever is saved.
  if (appRole !== "manager") for (const a of AREAS) if (a.id !== "clients" && a.id !== "jobs") out[a.id] = 0;
  return out;
}

export function cleanPerms(x: any): Partial<Perms> | undefined {
  if (!x || typeof x !== "object") return undefined;
  const out: any = {};
  for (const a of AREAS) if ([0, 1, 2, 3].includes(x[a.id])) out[a.id] = x[a.id];
  if (x.schedule === "own" || x.schedule === "all") out.schedule = x.schedule;
  for (const k of ["prices", "completeOwn"]) if (typeof x[k] === "boolean") out[k] = x[k];
  if (typeof x.preset === "string") out.preset = x.preset.slice(0, 20);
  return Object.keys(out).length ? out : undefined;
}

/** The area each collection belongs to. Books collections are owner-only and handled elsewhere. */
export const COL_AREA: Record<string, Area> = { clients: "clients", requests: "requests", quotes: "quotes", templates: "quotes", items: "quotes", jobs: "jobs", visits: "jobs", photos: "jobs", invoices: "invoices", payments: "payments", time: "timesheets", members: "team", expenses: "expenses" };
export const VIEW_AREA: Record<string, Area> = { clients: "clients", client: "clients", requests: "requests", request: "requests", quotes: "quotes", quote: "quotes", templates: "quotes", template: "quotes", jobs: "jobs", job: "jobs", schedule: "jobs", invoices: "invoices", invoice: "invoices", payments: "payments", time: "timesheets", payroll: "team", referrals: "clients", photos: "jobs" };
export function actArea(action: string): Area | null {
  const k = action.split(".")[0];
  return ({ request: "requests", quote: "quotes", job: "jobs", visit: "jobs", route: "jobs", invoice: "invoices", payment: "payments", stripe: "payments", client: "clients", time: "timesheets", payroll: "team", doc: "quotes" } as Record<string, Area>)[k] ?? null;
}
