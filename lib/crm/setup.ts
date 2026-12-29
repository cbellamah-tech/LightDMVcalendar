import { getSettingsRaw, list, nowIso, putMany, saveSettings, newToken } from "./db";
import type { Account, AccountSub, AccountType, Automation, Member, Settings } from "./types";

/* Everything a new business starts with, created in code the first time the CRM opens: settings, a chart of
   accounts that suits a service business, and the team (from the app's own logins when there are any). */

export const DEFAULT_SETTINGS: Settings = {
  company: { name: "My Company", color: "#112E5B" },
  taxRates: [],
  defaultTerms: "net30",
  quoteExpiryDays: 30,
  quoteMessage: "Thank you for the opportunity. Here is your quote; you can approve it online with one tap.",
  invoiceMessage: "Thank you for your business. Your invoice is below; you can pay it online.",
  paymentInstructions: "",
  quoteFollowUpDays: 3,
  invoiceReminderDays: 3,
  fiscalYearStart: 1,
  basis: "accrual",
  leadSources: ["Google", "Facebook", "Instagram", "Referral", "Repeat client", "Website", "Yard sign", "Radio", "Other"],
  clientTags: ["VIP", "Commercial", "Residential", "Do not service"],
  customFields: [],
  hub: { approveQuotes: true, requestChanges: true, requestWork: true, showVisits: true, payOnline: true, showLists: true, requireSignature: true, showTimes: true },
  hours: { "0": null, "1": { open: "09:00", close: "17:00" }, "2": { open: "09:00", close: "17:00" }, "3": { open: "09:00", close: "17:00" }, "4": { open: "09:00", close: "17:00" }, "5": { open: "09:00", close: "17:00" }, "6": null },
  regional: { timezone: "America/New_York", dateFormat: "short", timeFormat: "12", weekStart: 0 },
  work: { quoteReminder: true, arrivalWindow: 0, arrivalStyle: "after", visitTitle: "", invoiceSubjectFromTitle: true, invoiceSubject: "For Services Rendered", statementSort: "new" },
  daySheet: { map: true, notes: true },
  messages: {},
  requestForms: [{
    id: "rf_default", name: "Request form", askAddress: true, askAvailability: true, askSource: true,
    sections: [{ id: "sc_service", title: "Service details", questions: [
      { id: "q_need", label: "What do you need?", type: "text", required: true },
      { id: "q_details", label: "Please provide as much information as you can", type: "paragraph" },
    ] }],
    confirmTitle: "Request received", confirmBody: "Thanks! We got your request and will be in touch shortly.",
  }],
  requestFormDefault: "rf_default",
  checklists: [],
  automations: [
    { id: "au_qf1", kind: "quote_followup", days: 2, active: true },
    { id: "au_qf2", kind: "quote_followup", days: 6, active: true },
    { id: "au_aq", kind: "archive_quotes", days: 30, active: false },
    { id: "au_if1", kind: "invoice_followup", days: 3, active: true },
    { id: "au_if2", kind: "invoice_followup", days: 7, active: true },
    { id: "au_ar", kind: "archive_requests", days: 30, active: false },
    { id: "au_rv", kind: "review_request", days: 1, active: true },
  ],
  crews: [],
  payments: { quoteCard: true, quoteAch: true, invoiceCard: true, invoiceAch: true, tips: true },
  depositAccountId: "acc_undeposited",
};

type Seed = [id: string, code: string, name: string, type: AccountType, sub: AccountSub, system?: string, desc?: string];
export const CHART: Seed[] = [
  ["acc_checking", "1000", "Business checking", "asset", "bank", "checking", "Your main bank account."],
  ["acc_savings", "1010", "Business savings", "asset", "bank"],
  ["acc_stripe", "1060", "Online payments clearing", "asset", "current_asset", "stripe", "Card and bank payments taken online, until the processor pays them out to your bank."],
  ["acc_undeposited", "1050", "Undeposited funds", "asset", "undeposited", "undeposited", "Payments received but not yet deposited in the bank."],
  ["acc_ar", "1100", "Accounts receivable", "asset", "ar", "ar", "What clients owe on invoices."],
  ["acc_inventory", "1200", "Inventory", "asset", "current_asset"],
  ["acc_prepaid", "1300", "Prepaid expenses", "asset", "current_asset"],
  ["acc_vehicles", "1500", "Vehicles", "asset", "fixed_asset"],
  ["acc_equipment", "1510", "Equipment and tools", "asset", "fixed_asset"],
  ["acc_accum_dep", "1590", "Accumulated depreciation", "asset", "fixed_asset"],
  ["acc_ap", "2000", "Accounts payable", "liability", "ap", "ap", "What you owe vendors on bills."],
  ["acc_card", "2100", "Business credit card", "liability", "card"],
  ["acc_sales_tax", "2200", "Sales tax payable", "liability", "sales_tax", "sales_tax", "Sales tax collected and not yet paid to the state."],
  ["acc_deposits", "2300", "Customer deposits", "liability", "current_liability", "deposits", "Money clients paid before the work was invoiced."],
  ["acc_tips", "2310", "Tips owed to staff", "liability", "current_liability", "tips"],
  ["acc_payroll_liab", "2400", "Payroll liabilities", "liability", "current_liability"],
  ["acc_loan", "2700", "Loans payable", "liability", "long_term_liability"],
  ["acc_owner_equity", "3000", "Owner's equity", "equity", "equity", "owner_equity"],
  ["acc_owner_draw", "3100", "Owner draws", "equity", "equity", "owner_draw"],
  ["acc_opening", "3900", "Opening balance equity", "equity", "opening", "opening"],
  ["acc_retained", "3950", "Retained earnings", "equity", "retained", "retained"],
  ["acc_income", "4000", "Service income", "income", "income", "income", "Default income for invoices."],
  ["acc_product_income", "4100", "Product sales", "income", "income"],
  ["acc_discounts", "4900", "Discounts given", "income", "income", "discounts"],
  ["acc_other_income", "4950", "Other income", "income", "other_income", "uncategorized_in"],
  ["acc_materials", "5000", "Materials and supplies (job)", "expense", "cogs"],
  ["acc_subcontractors", "5100", "Subcontractors", "expense", "cogs"],
  ["acc_job_labor", "5200", "Job labor", "expense", "cogs"],
  ["acc_advertising", "6000", "Advertising and marketing", "expense", "expense"],
  ["acc_bank_fees", "6010", "Bank and card fees", "expense", "expense"],
  ["acc_insurance", "6020", "Insurance", "expense", "expense"],
  ["acc_meals", "6030", "Meals", "expense", "expense"],
  ["acc_office", "6040", "Office supplies and software", "expense", "expense"],
  ["acc_professional", "6050", "Legal and professional fees", "expense", "expense"],
  ["acc_rent", "6060", "Rent", "expense", "expense"],
  ["acc_repairs", "6070", "Repairs and maintenance", "expense", "expense"],
  ["acc_tools", "6080", "Small tools and equipment", "expense", "expense"],
  ["acc_utilities", "6090", "Utilities and phone", "expense", "expense"],
  ["acc_vehicle", "6100", "Vehicle: gas, tolls, parking", "expense", "expense"],
  ["acc_wages", "6200", "Wages", "expense", "expense"],
  ["acc_payroll_tax", "6210", "Payroll taxes", "expense", "expense"],
  ["acc_taxes_licenses", "6300", "Taxes and licenses", "expense", "expense"],
  ["acc_travel", "6400", "Travel", "expense", "expense"],
  ["acc_bad_debt", "6500", "Bad debt", "expense", "expense", "bad_debt"],
  ["acc_depreciation", "6600", "Depreciation", "expense", "expense"],
  ["acc_uncategorized", "6999", "Uncategorized expense", "expense", "expense", "uncategorized_out"],
  ["acc_interest", "7000", "Interest expense", "expense", "other_expense"],
];

export const SYS = {
  checking: "acc_checking", undeposited: "acc_undeposited", ar: "acc_ar", ap: "acc_ap", salesTax: "acc_sales_tax",
  deposits: "acc_deposits", tips: "acc_tips", opening: "acc_opening", retained: "acc_retained", income: "acc_income",
  discounts: "acc_discounts", badDebt: "acc_bad_debt", uncatIn: "acc_other_income", uncatOut: "acc_uncategorized",
  ownerEquity: "acc_owner_equity", labor: "acc_job_labor", stripe: "acc_stripe", fees: "acc_bank_fees",
} as const;

const COLORS = ["#0F766E", "#B45309", "#7C3AED", "#BE123C", "#1D4ED8", "#15803D", "#C2410C", "#0E7490", "#A21CAF", "#4D7C0F"];
export const memberColor = (i: number) => COLORS[i % COLORS.length];

let ensured: Promise<Settings> | null = null;
let chartChecked = false;

/** Settings, creating the starting setup on first use. Safe to call on every request. */
/** Defaults under what's saved, one level deep for the grouped settings. */
export function mergeSettings(base: Settings, s: Partial<Settings>): Settings {
  const out: any = { ...base, ...s };
  for (const k of ["hub", "payments", "company", "regional", "work", "daySheet", "messages"] as const) out[k] = { ...((base as any)[k] ?? {}), ...((s as any)[k] ?? {}) };
  if (!s.hours) out.hours = base.hours;
  if (!s.automations) out.automations = base.automations;
  // Automations added in later versions join a saved list that lacks them (switch one off to stop it).
  for (const a of base.automations ?? []) if (a.kind === "review_request" && !out.automations.some((x: Automation) => x.kind === a.kind)) out.automations = [...out.automations, a];
  return out as Settings;
}

export async function getSettings(): Promise<Settings> {
  const s = await getSettingsRaw();
  if (s && !chartChecked) { chartChecked = true; ensureChart().catch(() => { chartChecked = false; }); }
  if (s) return mergeSettings(DEFAULT_SETTINGS, s);
  return (ensured ??= firstRun().finally(() => { ensured = null; }));
}

async function firstRun(): Promise<Settings> {
  const settings: Settings = structuredClone(DEFAULT_SETTINGS);
  try {
    // The app this lives in already knows the business's name and team.
    const { listUsers } = await import("../users");
    const users = (await listUsers()).filter((u) => u.active && u.role !== "signs");
    if (process.env.CRM_COMPANY_NAME) settings.company.name = process.env.CRM_COMPANY_NAME;
    else if (users.length) { settings.company.name = "Light DMV"; settings.company.color = "#112E5B"; }
    const existing = await list("members");
    if (!existing.length && users.length) {
      const role = (r: string): Member["role"] => (r === "owner" ? "admin" : r === "manager" ? "manager" : "worker");
      await putMany("members", users.map((u, i) => ({ id: `m_${u.id}`, name: u.name, phone: u.phone, role: role(u.role), color: memberColor(i), appUserId: u.id, active: true, createdAt: nowIso() })));
    }
  } catch { /* standalone: no app users */ }
  await ensureChart();
  await saveSettings(settings);
  return settings;
}

/** The People page is who signs in; the CRM team follows it: a new login gets a team member, a rename or new phone
    carries over, and a login that's turned off or removed turns its member off. Roles and pay set in the CRM stay. */
export async function syncTeamFromUsers(): Promise<number> {
  let users: { id: string; name: string; role: string; phone?: string; active: boolean }[];
  try { users = (await (await import("../users")).listUsers()).filter((u) => u.role !== "signs"); } catch { return 0; } // standalone: no app users
  const members = await list("members");
  const byUser = new Map(members.filter((m) => m.appUserId).map((m) => [m.appUserId!, m]));
  const role = (r: string): Member["role"] => (r === "owner" ? "admin" : r === "manager" ? "manager" : "worker");
  const out: Member[] = [];
  let n = members.length;
  for (const u of users) {
    const m = byUser.get(u.id);
    if (!m) { if (u.active) out.push({ id: `m_${u.id}`, name: u.name, phone: u.phone, role: role(u.role), color: memberColor(n++), appUserId: u.id, active: true, createdAt: nowIso() }); continue; }
    const next = { ...m, name: u.name || m.name, phone: u.phone || m.phone, active: u.active ? m.active : false };
    if (next.name !== m.name || next.phone !== m.phone || next.active !== m.active) out.push(next);
  }
  const ids = new Set(users.map((u) => u.id));
  for (const m of members) if (m.appUserId && !ids.has(m.appUserId) && m.active) out.push({ ...m, active: false });
  // Someone added by hand in the CRM with the same name as a new login: link them instead of adding a second person.
  for (const o of out) {
    if (o.id !== `m_${o.appUserId}` || members.some((m) => m.id === o.id)) continue;
    const twin = members.find((m) => !m.appUserId && m.name.trim().toLowerCase() === o.name.trim().toLowerCase());
    if (twin) Object.assign(o, { ...twin, appUserId: o.appUserId, phone: twin.phone || o.phone, active: true });
  }
  if (out.length) await putMany("members", out);
  return out.length;
}

export async function ensureChart() {
  const have = new Set((await list("accounts")).map((a) => a.id));
  const missing: Account[] = CHART.filter(([id]) => !have.has(id)).map(([id, code, name, type, sub, system, description]) => ({
    id, code, name, type, sub, system, description, active: true, createdAt: nowIso(),
  }));
  if (missing.length) await putMany("accounts", missing);
}

export { newToken };
