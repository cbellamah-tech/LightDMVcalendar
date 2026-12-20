import { cleanPerms } from "./perms";
import { get, list, newId, newToken, nextNum, nowIso, put, putMany, remove } from "./db";
import { addDays, isYmd, occurrences, today } from "./dates";
import { r2, termsDays } from "./money";
import { getSettings } from "./setup";
import type { Col, CollectionMap, Job, LineItem, Visit, Activity, SplitLine } from "./types";

/* Saving a record: fill in what the person didn't (ids, numbers, links), keep numbers as numbers, and keep the
   things that hang off a record in step (a job's visits follow its schedule). */

const str = (v: unknown, max = 5000) => (typeof v === "string" ? v.slice(0, max).trim() : v == null ? undefined : String(v).slice(0, max).trim()) || undefined;
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const arr = <T>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

export const checklistFrom = (c: { items: string[]; required?: boolean[]; photo?: boolean[] }) =>
  c.items.map((text, i) => ({ id: newId("ck_"), text, done: false, required: c.required?.[i] || undefined, photo: c.photo?.[i] || undefined }));

export function cleanItems(items: unknown): LineItem[] {
  return arr<Partial<LineItem>>(items).filter((l) => l && (str(l.name) || num(l.unitPrice) || str(l.description))).map((l) => ({
    id: str(l.id) || newId("li_"),
    itemId: str(l.itemId),
    name: str(l.name, 300) || "Item",
    description: str(l.description, 4000),
    qty: num(l.qty ?? 1),
    unitPrice: r2(num(l.unitPrice)),
    unitCost: l.unitCost == null || (l.unitCost as unknown) === "" ? undefined : r2(num(l.unitCost)),
    taxable: l.taxable !== false,
    optional: !!l.optional || undefined,
    selected: l.optional ? !!l.selected : undefined,
    recommended: l.optional && l.recommended ? true : undefined,
    mockup: l.mockup && typeof l.mockup === "object" && ["draft", "review", "approved", "redo"].includes((l.mockup as any).status) ? { status: (l.mockup as any).status, by: ["ai", "designer", "upload"].includes((l.mockup as any).by) ? (l.mockup as any).by : undefined, note: str((l.mockup as any).note, 500), at: str((l.mockup as any).at, 40) } : undefined,
    accountId: str(l.accountId),
    imageUrl: str(l.imageUrl, 2000),
    serviceDate: isYmd(l.serviceDate) ? l.serviceDate : undefined,
    owner: l.owner === "customer" || l.owner === "ours" ? l.owner : undefined,
  }));
}

export function cleanSplits(lines: unknown): SplitLine[] {
  return arr<Partial<SplitLine>>(lines).filter((l) => l && l.accountId && num(l.amount)).map((l) => ({
    id: str(l.id) || newId("sl_"), accountId: String(l.accountId), amount: r2(num(l.amount)), description: str(l.description, 500),
    jobId: str(l.jobId), clientId: str(l.clientId), billable: !!l.billable || undefined,
  }));
}

const NUMBERED: Partial<Record<Col, number>> = { clients: 1, requests: 1, quotes: 1, jobs: 1, invoices: 1, payments: 1, journals: 1 };

export async function logActivity(kind: string, text: string, ref?: { col: string; id: string }, clientId?: string, who?: string) {
  const a: Activity = { id: newId("ac_"), at: nowIso(), kind, text, ref, clientId, who };
  await put("activity", a);
}

/** Create or update one record. `who` is the signed-in person's name, for the activity feed. */
export async function saveRecord<K extends Col>(col: K, input: Partial<CollectionMap[K]> & { id?: string }, who?: string): Promise<CollectionMap[K]> {
  const settings = await getSettings();
  const existing = input.id ? await get(col, input.id) : null;
  const base = { ...(existing ?? {}), ...input } as any;
  const isNew = !existing;
  base.id = base.id || newId(col.slice(0, 2) + "_");
  base.createdAt = (existing as any)?.createdAt || base.createdAt || nowIso();
  if (col !== "activity") base.updatedAt = nowIso();
  if (NUMBERED[col] && !base.num) base.num = await nextNum(col);
  // Short-link codes are made by the server only (lib/crm/links.ts) and never edited.
  if (col === "quotes" || col === "invoices") base.linkCode = (existing as any)?.linkCode;
  if (col === "clients") base.refCode = (existing as any)?.refCode;

  switch (col) {
    case "clients":
      base.properties = arr<any>(base.properties).filter((p) => p && (p.street1 || p.city)).map((p) => ({ ...p, id: p.id || newId("pr_") }));
      base.tags = arr<string>(base.tags).map((t) => String(t).trim()).filter(Boolean);
      base.hubToken = base.hubToken || newToken();
      base.referredBy = typeof base.referredBy === "string" && base.referredBy && base.referredBy !== base.id ? base.referredBy.slice(0, 40) : undefined;
      if (!base.referredBy) { base.referredVia = undefined; base.referredAt = undefined; }
      else if (base.referredBy !== (existing as any)?.referredBy) { base.referredVia = base.referredVia === "link" ? "link" : "manual"; base.referredAt = base.referredAt || nowIso(); }
      for (const k of ["firstName", "lastName", "companyName", "email", "phone", "email2", "phone2", "notes", "title", "source", "bin", "paymentTerms"]) base[k] = str(base[k]);
      base.contacts = arr<any>(base.contacts).filter((x) => x && (x.name || x.phone || x.email)).map((x) => ({ id: x.id || newId("ct_"), name: str(x.name, 120) || "Contact", role: str(x.role, 80), phone: str(x.phone, 40), email: str(x.email, 200) }));
      break;
    case "templates":
      base.items = cleanItems(base.items);
      base.name = str(base.name, 200) || "Template";
      break;
    case "requests":
      base.title = str(base.title, 300) || "New request";
      base.status = base.status || "new";
      base.items = cleanItems(base.items);
      base.images = arr<string>(base.images).filter((x) => typeof x === "string" && /^(https?:|\/)/.test(x)).slice(0, 10);
      if (base.assessment && !base.assessment.start) base.assessment = null;
      if (base.assessment) base.assessment.assignees = arr(base.assessment.assignees);
      if (base.assessment) base.assessment.checklist = arr<any>(base.assessment.checklist).filter((x) => x && x.text).map((x) => ({ text: str(x.text, 300), done: !!x.done }));
      base.answers = arr<any>(base.answers).filter((x) => x && x.q && x.a).map((x) => ({ section: str(x.section, 120), q: str(x.q, 300), a: str(x.a, 4000) }));
      break;
    case "quotes":
    case "jobs":
    case "invoices":
      base.items = cleanItems(base.items);
      base.title = str(base.title, 300) || (col === "invoices" ? undefined : col === "quotes" ? "Quote" : "Job");
      if (col === "quotes") {
        base.status = base.status || "draft";
        if (!base.expiresAt && settings.quoteExpiryDays) base.expiresAt = addDays(today(), settings.quoteExpiryDays);
      }
      if (col === "jobs") {
        base.status = base.status || "active";
        base.kind = base.kind === "recurring" ? "recurring" : "one_off";
        base.assignees = arr(base.assignees);
        base.billing = base.billing || "on_close";
        base.checklist = arr<any>(base.checklist).filter((c) => c && c.text).map((c) => ({ id: c.id || newId("ck_"), text: String(c.text).slice(0, 300), done: !!c.done, required: !!c.required || undefined, photo: !!c.photo || undefined, photoIds: Array.isArray(c.photoIds) ? c.photoIds.filter((x: unknown) => typeof x === "string").slice(0, 50) : undefined, doneBy: str(c.doneBy, 120), doneAt: str(c.doneAt, 40) }));
        if (base.kind === "one_off") base.recurrence = null;
        // A new job picks up the company's auto-add checklist (Settings > Checklists), if any fits its title.
        if (isNew && !base.checklist.length) {
          const title = String(base.title || "").toLowerCase();
          const auto = (settings.checklists ?? []).find((c) => c.autoAdd && c.useFor !== "assessment" && c.matchTitle && title.includes(c.matchTitle.toLowerCase()))
            || (settings.checklists ?? []).find((c) => c.autoAdd && c.useFor !== "assessment" && !c.matchTitle);
          if (auto) { base.checklist = checklistFrom(auto); base.checklistName = auto.name; }
        }
      }
      if (col === "invoices") {
        base.subject = str(base.subject, 300) || "For services rendered";
        base.status = base.status || "draft";
        base.jobIds = arr(base.jobIds);
        base.terms = base.terms || settings.defaultTerms;
        if (base.issueDate && base.terms !== "custom") base.dueDate = addDays(base.issueDate, termsDays(base.terms));
      }
      // New work is taxed at the rate for the state the work is in (Settings > Taxes, by state), else the default rate.
      if (base.taxRateId === undefined && isNew) {
        const cl = base.clientId ? await get("clients", base.clientId) : null;
        const prop = cl?.properties.find((p) => p.id === base.propertyId) || cl?.properties[0];
        const st = (prop?.state || "").trim().toUpperCase().slice(0, 2);
        base.taxRateId = (st && settings.taxRates.find((t) => t.state === st)?.id) || settings.taxRates.find((t) => t.isDefault)?.id || null;
      }
      break;
    case "visits":
      if (!isYmd(base.date)) base.date = today();
      base.assignees = arr(base.assignees);
      base.title = str(base.title, 300) || "Visit";
      break;
    case "payments":
      base.amount = r2(num(base.amount));
      base.tip = base.tip ? r2(num(base.tip)) : undefined;
      base.date = isYmd(base.date) ? base.date : today();
      base.method = base.method || "other";
      if (!base.depositTo) base.depositTo = settings.depositAccountId;
      break;
    case "items":
      base.unitPrice = r2(num(base.unitPrice));
      base.unitCost = base.unitCost == null || base.unitCost === "" ? undefined : r2(num(base.unitCost));
      base.active = base.active !== false;
      base.kind = base.kind === "product" ? "product" : "service";
      base.taxable = base.taxable !== false;
      break;
    case "members":
      base.active = base.active !== false;
      base.role = base.role || "worker";
      base.color = base.color || "#0F766E";
      base.costRate = base.costRate === "" || base.costRate == null ? undefined : num(base.costRate);
      base.billRate = base.billRate === "" || base.billRate == null ? undefined : num(base.billRate);
      base.perms = cleanPerms(base.perms);
      base.skills = arr<string>(base.skills).map((x) => String(x).trim().slice(0, 40)).filter(Boolean).slice(0, 20);
      base.payRule = base.payRule && ["none", "hourly", "per_job", "pct"].includes(base.payRule.kind) ? { kind: base.payRule.kind, rate: Math.max(0, Number(base.payRule.rate) || 0), split: base.payRule.split !== false } : undefined;
      break;
    case "time":
      if (base.start && base.end) base.minutes = Math.max(0, Math.round((Date.parse(base.end) - Date.parse(base.start)) / 60000));
      base.minutes = Math.max(0, Math.round(num(base.minutes)));
      base.date = isYmd(base.date) ? base.date : (base.start ? String(base.start).slice(0, 10) : today());
      break;
    case "accounts":
      base.active = base.active !== false;
      base.openingBalance = base.openingBalance ? r2(num(base.openingBalance)) : undefined;
      break;
    case "vendors":
      base.active = base.active !== false;
      base.name = str(base.name, 200) || "Vendor";
      break;
    case "bills":
      base.lines = cleanSplits(base.lines);
      base.date = isYmd(base.date) ? base.date : today();
      base.dueDate = isYmd(base.dueDate) ? base.dueDate : addDays(base.date, termsDays(base.terms || "net30"));
      break;
    case "expenses":
    case "deposits":
      base.lines = cleanSplits(base.lines);
      base.date = isYmd(base.date) ? base.date : today();
      if (col === "deposits") base.paymentIds = arr(base.paymentIds);
      break;
    case "billpays":
    case "transfers":
    case "taxpays":
      base.amount = r2(num(base.amount));
      base.date = isYmd(base.date) ? base.date : today();
      break;
    case "journals":
      base.date = isYmd(base.date) ? base.date : today();
      base.lines = arr<any>(base.lines).filter((l) => l && l.accountId && (num(l.debit) || num(l.credit))).map((l) => ({ id: l.id || newId("jl_"), accountId: l.accountId, debit: r2(num(l.debit)), credit: r2(num(l.credit)), description: str(l.description, 500) }));
      {
        const dr = r2(base.lines.reduce((a: number, l: any) => a + l.debit, 0));
        const cr = r2(base.lines.reduce((a: number, l: any) => a + l.credit, 0));
        if (dr !== cr) throw new Error(`Debits (${dr.toFixed(2)}) and credits (${cr.toFixed(2)}) must be equal.`);
        if (!base.lines.length) throw new Error("Add at least two lines.");
      }
      break;
  }

  const saved = await put(col, base);
  if (col === "jobs") await syncVisits(saved as Job, existing as Job | null);
  if (isNew && ["clients", "requests", "quotes", "jobs", "invoices"].includes(col)) {
    const label = col === "clients" ? "Client" : col === "requests" ? "Request" : col === "quotes" ? "Quote" : col === "jobs" ? "Job" : "Invoice";
    await logActivity("created", `${label}${base.num ? ` #${base.num}` : ""} created`, { col, id: base.id }, col === "clients" ? base.id : base.clientId, who);
  }
  return saved;
}

/** Keep a job's visits matching its schedule. Completed and past visits are never touched; future open ones are rebuilt. */
export async function syncVisits(job: Job, before: Job | null) {
  const sched = (j: Job | null) => j && JSON.stringify([j.kind, j.startDate, j.endDate, j.startTime, j.endTime, j.recurrence, j.assignees, j.title, j.instructions]);
  const visits = (await list("visits")).filter((v) => v.jobId === job.id && !v.manual);
  if (before && sched(before) === sched(job) && visits.length) return;
  if (!job.startDate) {
    if (before?.startDate) for (const v of visits.filter((v) => !v.completedAt)) await remove("visits", v.id);
    return;
  }
  const t = today();
  const done = (v: Visit) => !!(v.completedAt || v.invoiceId);
  let keep: Visit[];
  let dates: string[];
  if (job.kind === "recurring" && job.recurrence) {
    keep = visits.filter((v) => done(v) || (before && v.date < t));
    const horizon = job.endDate || job.recurrence.until || addDays(job.startDate, 366);
    dates = occurrences(job.startDate, job.recurrence, horizon, 400).filter((d) => !before || d >= t || !visits.length);
  } else {
    keep = visits.filter(done);
    dates = keep.length ? [] : [job.startDate];
  }
  for (const v of visits) if (!keep.includes(v)) await remove("visits", v.id);
  const have = new Set(keep.map((v) => v.date));
  // Settings > Work settings > Visit title, e.g. "{client_name} - {job_title}".
  const tpl = (await getSettings()).work?.visitTitle?.trim();
  let title = job.title;
  if (tpl) {
    const c = await get("clients", job.clientId);
    const name = c ? (c.useCompany && c.companyName ? c.companyName : [c.firstName, c.lastName].filter(Boolean).join(" ") || c.companyName || "") : "";
    title = tpl.replace(/\{client_name\}/g, name).replace(/\{job_title\}/g, job.title).replace(/\{job_number\}/g, String(job.num ?? "")).trim() || job.title;
  }
  const fresh: Visit[] = dates.filter((d) => !have.has(d)).map((d) => ({
    id: newId("vi_"), jobId: job.id, clientId: job.clientId, title, date: d, startTime: job.startTime, endTime: job.endTime,
    assignees: job.assignees, instructions: job.instructions, kind: "visit", createdAt: nowIso(),
  }));
  // A one-off job that spans several days is one visit with an end date shown on the job.
  await putMany("visits", fresh);
}

export async function deleteRecord(col: Col, id: string) {
  if (col === "accounts") {
    const a = await get("accounts", id);
    if (a?.system) throw new Error("This account is used by the books and can't be deleted. You can rename it.");
    const { loadMany } = await import("./db");
    const d = await loadMany(["bills", "expenses", "deposits", "transfers", "journals", "taxpays", "billpays", "payments", "banktxns", "rules", "items", "vendors", "accounts"]);
    const needle = `"${id}"`;
    if (Object.values(d).some((rows: any) => rows.some((r: any) => r.id !== id && JSON.stringify(r).includes(needle)))) throw new Error("This account has activity. Turn it off instead (untick Active).");
  }
  if (col === "jobs") for (const v of (await list("visits")).filter((v) => v.jobId === id)) await remove("visits", v.id);
  if (col === "clients") {
    const { loadMany } = await import("./db");
    const d = await loadMany(["quotes", "jobs", "invoices", "payments", "requests"]);
    if ([...d.quotes, ...d.jobs, ...d.invoices, ...d.payments, ...d.requests].some((r: any) => r.clientId === id)) throw new Error("This client has work on file. Archive the client instead.");
  }
  if (col === "invoices") {
    const pays = (await list("payments")).filter((p) => p.invoiceId === id);
    if (pays.length) throw new Error("This invoice has payments. Void it instead.");
    for (const v of (await list("visits")).filter((v) => v.invoiceId === id)) await put("visits", { ...v, invoiceId: undefined });
  }
  if (col === "bills" && (await list("billpays")).some((p) => p.billId === id)) throw new Error("This bill has payments. Delete the payments first, or void the bill.");
  if (col === "payments") {
    const p = await get("payments", id);
    if (p?.depositId) throw new Error("This payment is in a bank deposit. Remove it from the deposit first.");
  }
  await remove(col, id);
}

export { str, num, arr };
