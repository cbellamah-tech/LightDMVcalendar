import { list, putMany, nowIso, newId } from "./db";
import { addDays, today } from "./dates";
import { getSettings } from "./setup";
import { saveRecord } from "./save";
import { act } from "./actions";
import { saveSettings } from "./db";
import { importStatement, saveRule } from "./bank";
import type { Client, Item, Job, Quote, Vendor, WorkRequest } from "./types";

/* Made-up data for trying the CRM out (Settings > Sample data). Every name and address is invented. It runs
   through the same code a person's clicks do, so it is also a full test of the system. */

const PEOPLE = [
  ["Avery", "Hollis", "Maple Court", "Arlington", "VA"], ["Jordan", "Pike", "Linden Lane", "Bethesda", "MD"], ["Casey", "Wren", "Sycamore Drive", "Reston", "VA"],
  ["Riley", "Ashford", "Chestnut Street", "Washington", "DC"], ["Morgan", "Teller", "Birch Road", "Rockville", "MD"], ["Quinn", "Marlow", "Hawthorn Way", "Vienna", "VA"],
  ["Parker", "Sloane", "Aspen Court", "Silver Spring", "MD"], ["Drew", "Calloway", "Juniper Lane", "Alexandria", "VA"], ["Reese", "Bramble", "Willow Bend", "McLean", "VA"],
  ["Emerson", "Vale", "Cedar Hill Road", "Potomac", "MD"], ["Harper", "Lind", "Poplar Street", "Falls Church", "VA"], ["Rowan", "Ellery", "Magnolia Drive", "Gaithersburg", "MD"],
];

export async function loadSample(ctx: { who: string; origin: string }) {
  if ((await list("clients")).length) throw new Error("Sample data only loads into an empty CRM.");
  const s = await getSettings();
  const t = today();
  const who = ctx.who;
  s.taxRates = s.taxRates.length ? s.taxRates : [{ id: "tx_std", name: "Sales tax 6%", rate: 6, isDefault: true }];
  s.paymentInstructions = s.paymentInstructions || "Pay by check to our office, or by card from the client hub.";
  s.sampleData = true;
  await saveSettings(s);

  const items: Item[] = [
    { id: "it_svc_install", name: "Installation", description: "Professional installation, labor and equipment.", kind: "service", unitPrice: 450, unitCost: 120, taxable: true, active: true, createdAt: nowIso() },
    { id: "it_svc_maint", name: "Maintenance visit", description: "Routine service visit.", kind: "service", unitPrice: 125, unitCost: 40, taxable: true, active: true, createdAt: nowIso() },
    { id: "it_svc_removal", name: "Removal and storage", kind: "service", unitPrice: 200, unitCost: 60, taxable: true, active: true, createdAt: nowIso() },
    { id: "it_prod_kit", name: "Materials kit", description: "Parts and materials for the job.", kind: "product", unitPrice: 180, unitCost: 75, taxable: true, active: true, createdAt: nowIso() },
    { id: "it_svc_hour", name: "Labor (per hour)", kind: "service", unitPrice: 85, unitCost: 30, taxable: false, active: true, createdAt: nowIso() },
    { id: "it_svc_consult", name: "Design consultation", kind: "service", unitPrice: 0, taxable: false, active: true, createdAt: nowIso() },
  ];
  await putMany("items", items);
  const members = await list("members");
  if (!members.length) {
    await putMany("members", [
      { id: "m_demo1", name: "Sam Rivera", role: "admin", color: "#0F766E", costRate: 0, active: true, createdAt: nowIso() },
      { id: "m_demo2", name: "Lee Park", role: "worker", color: "#B45309", costRate: 24, active: true, createdAt: nowIso() },
      { id: "m_demo3", name: "Alex Moreno", role: "worker", color: "#7C3AED", costRate: 22, active: true, createdAt: nowIso() },
    ]);
  }
  const team = (await list("members")).filter((m) => m.active);
  const worker = (i: number) => team[i % team.length]?.id;
  const sources = ["Google", "Referral", "Facebook", "Website", "Repeat client", "Yard sign"];

  const clients: Client[] = [];
  for (const [i, [first, last, street, city, state]] of PEOPLE.entries()) {
    const c = await saveRecord("clients", {
      firstName: first, lastName: last, email: `${first.toLowerCase()}.${last.toLowerCase()}@example.com`, phone: `(555) 01${String(10 + i).padStart(2, "0")}-${String(1000 + i * 37).slice(0, 4)}`,
      properties: [{ id: "", street1: `${100 + i * 13} ${street}`, city, state, zip: String(20000 + i * 111).slice(0, 5) }], tags: i % 4 === 0 ? ["VIP"] : [], source: sources[i % sources.length],
      createdAt: new Date(Date.now() - (60 - i * 4) * 86400000).toISOString(),
    } as Partial<Client>, who);
    clients.push(c);
  }
  const line = (id: string, qty = 1, extra: any = {}) => { const it = items.find((x) => x.id === id)!; return { id: "", itemId: it.id, name: it.name, description: it.description, qty, unitPrice: it.unitPrice, unitCost: it.unitCost, taxable: it.taxable, ...extra }; };

  // Requests
  await saveRecord("requests", { clientId: clients[10].id, title: "Quote for a new installation", details: "Front of the house and two trees.", preferredDate: addDays(t, 3), preferredTimes: ["morning"], status: "new", source: "Website" } as Partial<WorkRequest>, who);
  await saveRecord("requests", { clientId: clients[11].id, title: "Site visit to measure", details: "Large backyard.", status: "new", assessment: { start: `${addDays(t, 1)}T10:00`, end: `${addDays(t, 1)}T11:00`, assignees: [worker(0)!] } } as Partial<WorkRequest>, who);

  // Quotes in every state
  const mkQuote = async (c: Client, extra: Partial<Quote>, lines: any[]) => saveRecord("quotes", { clientId: c.id, propertyId: c.properties[0].id, title: "Installation package", items: lines, taxRateId: "tx_std", ...extra } as Partial<Quote>, who);
  await mkQuote(clients[9], { status: "draft" }, [line("it_svc_install"), line("it_prod_kit", 2)]);
  const qSent = await mkQuote(clients[8], {}, [line("it_svc_install", 2), line("it_prod_kit", 3), line("it_svc_removal", 1, { optional: true })]);
  await act("quote.send", { id: qSent.id }, { ...ctx, owner: true });
  const qChanges = await mkQuote(clients[7], { status: "changes", changesNote: "Can you add the side yard?" }, [line("it_svc_install")]);
  void qChanges;
  const qApproved = await mkQuote(clients[6], { deposit: { kind: "pct", value: 50 } }, [line("it_svc_install"), line("it_prod_kit"), line("it_svc_removal")]);
  await act("quote.send", { id: qApproved.id }, { ...ctx, owner: true });
  await act("quote.approve", { id: qApproved.id, by: "Parker Sloane" }, { ...ctx, owner: true });
  await act("payment.record", { quoteId: qApproved.id, amount: 450, method: "card", date: addDays(t, -2) }, { ...ctx, owner: true });

  // Jobs: finished and invoiced, finished and waiting to invoice, today's, upcoming, recurring
  const jobs: Job[] = [];
  for (let i = 0; i < 6; i++) {
    const q = await mkQuote(clients[i], { status: "sent", sentAt: new Date(Date.now() - (30 - i * 4) * 86400000).toISOString() }, [line("it_svc_install", 1 + (i % 2)), line("it_prod_kit", 1 + (i % 3))]);
    await act("quote.approve", { id: q.id, by: `${clients[i].firstName} ${clients[i].lastName}` }, { ...ctx, owner: true });
    const { id } = await act("quote.convert", { id: q.id }, { ...ctx, owner: true });
    const start = addDays(t, [-25, -18, -10, -4, 0, 5][i]);
    const j = await saveRecord("jobs", { id, startDate: start, startTime: "09:00", endTime: "13:00", assignees: [worker(i + 1)!] } as Partial<Job>, who);
    jobs.push(j);
  }
  // Recurring maintenance
  const rec = await saveRecord("jobs", { clientId: clients[4].id, propertyId: clients[4].properties[0].id, title: "Monthly maintenance", items: [line("it_svc_maint")], taxRateId: "tx_std", kind: "recurring", startDate: addDays(t, -40), startTime: "14:00", endTime: "15:00", recurrence: { freq: "monthly", interval: 1, count: 6 }, billing: "per_visit", assignees: [worker(2)!] } as Partial<Job>, who);
  jobs.push(rec);

  const vs = await list("visits");
  const ctxO = { ...ctx, owner: true };
  // Close the past jobs; invoice the first three, pay two in full and one partly.
  for (const [i, j] of jobs.slice(0, 4).entries()) {
    for (const v of vs.filter((v) => v.jobId === j.id)) await act("visit.complete", { id: v.id }, ctxO);
    await saveRecord("time", { memberId: j.assignees[0], jobId: j.id, date: j.startDate, minutes: 240 + i * 30 }, who);
    if (i < 3) {
      await act("job.close", { id: j.id }, ctxO);
      const { id: invId } = await act("invoice.fromJob", { jobId: j.id }, ctxO);
      await saveRecord("invoices", { id: invId, issueDate: addDays(j.startDate!, 1), terms: i === 2 ? "net7" : "net15", status: "sent", sentAt: nowIso() } as any, who);
      const inv = (await list("invoices")).find((x) => x.id === invId)!;
      const { totals } = await import("./money");
      const total = totals(inv, s).total;
      if (i === 0) await act("payment.record", { invoiceId: invId, amount: total, method: "check", reference: "Check 1042", date: addDays(j.startDate!, 6) }, ctxO);
      if (i === 1) await act("payment.record", { invoiceId: invId, amount: Math.round(total / 2), method: "card", tip: 20, date: addDays(j.startDate!, 3) }, ctxO);
    } else {
      await act("job.close", { id: j.id }, ctxO);
    }
  }
  // Recurring: complete the past monthly visits; invoice them.
  for (const v of (await list("visits")).filter((v) => v.jobId === rec.id && v.date < t)) await act("visit.complete", { id: v.id }, ctxO);
  const { id: recInv } = await act("invoice.fromJob", { jobId: rec.id }, ctxO);
  await act("invoice.send", { id: recInv }, ctxO);

  // Books: vendors, a bill, expenses, a bank statement to sort.
  const vendors: Vendor[] = [
    { id: "vn_supply", name: "Northside Supply Co", defaultAccountId: "acc_materials", active: true, createdAt: nowIso() },
    { id: "vn_fuel", name: "Quick Fuel", defaultAccountId: "acc_vehicle", active: true, createdAt: nowIso() },
    { id: "vn_ads", name: "Local Ads Network", defaultAccountId: "acc_advertising", active: true, createdAt: nowIso() },
    { id: "vn_ins", name: "Shield Insurance", defaultAccountId: "acc_insurance", active: true, createdAt: nowIso() },
  ];
  await putMany("vendors", vendors);
  await saveRecord("accounts", { id: "acc_checking", openingBalance: 12000, openingDate: addDays(t, -90) } as any, who);
  await saveRecord("bills", { vendorId: "vn_supply", ref: "INV-5521", date: addDays(t, -20), terms: "net30", lines: [{ accountId: "acc_materials", amount: 1840, description: "Materials", jobId: jobs[0].id }] } as any, who);
  const b2 = await saveRecord("bills", { vendorId: "vn_ins", ref: "POL-2026", date: addDays(t, -50), dueDate: addDays(t, -20), lines: [{ accountId: "acc_insurance", amount: 960, description: "General liability, quarter" }] } as any, who);
  await saveRecord("billpays", { billId: b2.id, vendorId: "vn_ins", date: addDays(t, -22), amount: 960, accountId: "acc_checking", ref: "ACH" } as any, who);
  await saveRecord("expenses", { date: addDays(t, -12), vendorId: "vn_fuel", payee: "Quick Fuel", accountId: "acc_card", lines: [{ accountId: "acc_vehicle", amount: 86.4, description: "Fuel" }] } as any, who);
  await saveRecord("expenses", { date: addDays(t, -9), vendorId: "vn_supply", payee: "Northside Supply Co", accountId: "acc_checking", lines: [{ accountId: "acc_materials", amount: 312.75, description: "Extra parts", jobId: jobs[1].id }] } as any, who);
  await saveRecord("journals", { date: addDays(t, -30), memo: "Owner put money in", lines: [{ accountId: "acc_checking", debit: 2500 }, { accountId: "acc_owner_equity", credit: 2500 }] } as any, who);

  const csv = ["Date,Description,Amount",
    `${addDays(t, -22)},ACH SHIELD INSURANCE PREMIUM,-960.00`,
    `${addDays(t, -14)},LOCAL ADS NETWORK ONLINE,-250.00`,
    `${addDays(t, -9)},NORTHSIDE SUPPLY CO #4411,-312.75`,
    `${addDays(t, -8)},QUICK FUEL 0091,-64.10`,
    `${addDays(t, -6)},MONTHLY SERVICE FEE,-15.00`,
    `${addDays(t, -5)},OFFICE STORE PURCHASE,-48.20`,
    `${addDays(t, -3)},TRANSFER TO SAVINGS,-1000.00`].join("\n");
  await importStatement("acc_checking", csv);
  await saveRule({ name: "Bank fees", contains: "SERVICE FEE", direction: "out", accountId: "acc_bank_fees" });

  s.onboarded = true;
  await saveSettings({ ...(await getSettings()), onboarded: true, sampleData: true });
  return { ok: true, id: newId() };
}
