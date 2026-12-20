import { list, loadMany, nowIso } from "./db";
import { saveRecord } from "./save";
import { getSettings } from "./setup";
import { clientName } from "./status";
import { minutesForTotal, parseWindow } from "./planner";
import type { Client, Job } from "./types";

/* Light DMV only: brings the season's paid holiday-lighting customers into the CRM as takedown jobs, from the
   company's "<year> Ledger" Google Sheet, read at run time with the app's Google connection (no customer data in
   the code). Tabs it reads by name:
     Holiday Lighting   Job | Name | ... | Price          one row per paid install
     Route              Route Group | Name | Address | Box # | Area   ("Leave Lights" in Box # = the client keeps them)
     Takedown Requests  Name | when / note              ("First week of January", "1/4/2026 after 10 am")
   Run again any time: clients are matched by name (then made if new), and each install gets one takedown job. */

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
const money = (s: string) => Number(String(s || "").replace(/[^0-9.]/g, "")) || 0;
const words = (s: string) => norm(s).split(" ").filter((w) => w.length > 1);

function splitAddress(raw: string) {
  const a = raw.replace(/\s+/g, " ").trim();
  const m = a.match(/^(.*?),\s*([^,]+?),?\s+(VA|MD|DC|Virginia|Maryland)\.?\s*(\d{5})?(?:,?\s*USA)?$/i);
  if (m) return { street1: m[1].trim(), city: m[2].trim(), state: m[3].length === 2 ? m[3].toUpperCase() : m[3].toLowerCase().startsWith("v") ? "VA" : "MD", zip: m[4] };
  const parts = a.split(",").map((x) => x.trim());
  return { street1: parts[0], city: parts[1] };
}

export async function importLedger(year: number, who: string) {
  const { gapi, googleStatus } = await import("../google");
  if (!(await googleStatus()).connected) throw new Error("Google isn't connected to the app yet.");
  const q = `mimeType = 'application/vnd.google-apps.spreadsheet' and name contains 'Ledger' and name contains '${year}' and trashed = false`;
  const files = (await gapi(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id,name)&supportsAllDrives=true&includeItemsFromAllDrives=true`)).files ?? [];
  const sheet = files[0];
  if (!sheet) throw new Error(`Couldn't find a "${year} Ledger" sheet in the company Drive.`);
  const ranges = ["Holiday Lighting!A1:T2000", "Route!A1:E2000", "Takedown Requests!A1:C500"].map((r) => `ranges=${encodeURIComponent(r)}`).join("&");
  const got = await gapi(`https://sheets.googleapis.com/v4/spreadsheets/${sheet.id}/values:batchGet?${ranges}`);
  const [hl, route, reqs] = (got.valueRanges ?? []).map((v: any) => (v.values ?? []) as string[][]);
  const head = (rows: string[][]) => { const i = rows.findIndex((r) => r.some((c) => /^name$/i.test(String(c).trim()))); return { i, h: (rows[i] ?? []).map((c) => String(c).trim().toLowerCase()) }; };
  const H = head(hl ?? []), RH = head(route ?? []);
  if (H.i < 0) throw new Error("The Holiday Lighting tab has no Name column.");
  const col = (h: string[], re: RegExp) => h.findIndex((x) => re.test(x));
  const cName = col(H.h, /^name$/), cPrice = col(H.h, /^price/), cJob = col(H.h, /^job/);
  const rName = col(RH.h, /^name$/), rAddr = col(RH.h, /address/), rBox = col(RH.h, /box|bin/), rGroup = col(RH.h, /route|group/);
  const routeBy = new Map<string, string[]>();
  for (const r of (route ?? []).slice(RH.i + 1)) if (r[rName]) routeBy.set(norm(r[rName]), r);
  const reqBy = new Map<string, string>();
  for (const r of reqs ?? []) if (r[0] && r[1]) reqBy.set(norm(r[0]), String(r[1]).trim());

  const s = await getSettings();
  const d = await loadMany(["clients", "jobs"]);
  const clients = [...d.clients];
  const findClient = (name: string, street?: string) => {
    const n = norm(name);
    const exact = clients.filter((c) => norm(clientName(c)) === n);
    if (exact.length === 1) return exact[0];
    const w = words(name), last = w[w.length - 1];
    const byStreet = street ? clients.find((c) => c.properties.some((p) => norm(p.street1 || "").split(" ").slice(0, 2).join(" ") === norm(street).split(" ").slice(0, 2).join(" ")) && words(clientName(c)).pop() === last) : undefined;
    return byStreet ?? exact[0];
  };
  const seasonStart = `${year}-12-26`;
  let made = 0, jobsMade = 0, updated = 0, skipped = 0;
  for (const r of (hl ?? []).slice(H.i + 1)) {
    const name = String(r[cName] || "").trim();
    const price = money(r[cPrice]);
    if (!name || price <= 0) { if (name) skipped++; continue; }
    const rt = routeBy.get(norm(name)) ?? [...routeBy.entries()].find(([k]) => { const a = words(k), b = words(name); return a.length && b.length && a[a.length - 1] === b[b.length - 1] && a[0] === b[0]; })?.[1];
    const addr = rt?.[rAddr] ? splitAddress(String(rt[rAddr])) : undefined;
    const box = String(rt?.[rBox] ?? "").trim();
    const keeps = /leave/i.test(box);
    let c: Client | undefined = findClient(name, addr?.street1);
    if (!c) {
      const w = name.split(/\s+/);
      c = await saveRecord("clients", { firstName: w.slice(0, -1).join(" ") || w[0], lastName: w.length > 1 ? w[w.length - 1] : undefined, properties: addr?.street1 ? [addr as any] : [], tags: ["Holiday lighting " + year, ...(keeps ? ["Keeps lights"] : [])], bin: /^\d/.test(box) ? box : undefined, source: "Ledger import" } as Partial<Client>, who);
      clients.push(c); made++;
    } else {
      const patch: Partial<Client> = {};
      if (!c.bin && /^\d/.test(box)) patch.bin = box;
      if (!c.properties.length && addr?.street1) patch.properties = [addr as any];
      const tags = new Set(c.tags); tags.add("Holiday lighting " + year); if (keeps) tags.add("Keeps lights");
      if (tags.size !== c.tags.length) patch.tags = [...tags];
      if (Object.keys(patch).length) { c = await saveRecord("clients", { ...c, ...patch }, who); updated++; }
    }
    const key = `ledger:${year}:${norm(name)}:${String(r[cJob] ?? "").trim()}`;
    if (d.jobs.some((j) => j.importedFrom === key)) continue;
    const want = reqBy.get(norm(name)) ?? [...reqBy.entries()].find(([k]) => words(k).pop() === words(name).pop() && words(k)[0] === words(name)[0])?.[1];
    const win = want ? parseWindow(want, seasonStart) : undefined;
    await saveRecord("jobs", {
      clientId: c.id, propertyId: c.properties[0]?.id, title: "Takedown", kind: "one_off", billing: "none", assignees: [], items: [],
      minutes: minutesForTotal(price, s.planner), window: win && (win.from || win.to || win.after) ? win : win?.text ? { text: win.text } : undefined,
      instructions: [keeps ? "The client keeps these lights: take them down and leave them at the house." : "", want && !(win?.from || win?.to) ? `Client note: ${want}` : "", rt?.[rGroup] ? `Route group ${rt[rGroup]}` : ""].filter(Boolean).join("\n") || undefined,
      importedFrom: key,
    } as Partial<Job>, who);
    jobsMade++;
  }
  return { sheet: sheet.name, clientsMade: made, clientsUpdated: updated, takedownJobs: jobsMade, skipped, at: nowIso(), requests: reqBy.size, routeRows: routeBy.size, total: (await list("jobs")).length };
}
