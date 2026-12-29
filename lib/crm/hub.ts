import { list, loadMany, nowIso, put } from "./db";
import { today } from "./dates";
import { r2, totals } from "./money";
import { getSettings } from "./setup";
import { logActivity, saveRecord } from "./save";
import { clientName, invoiceMoney, invoiceStatus, quoteStatus, addressLine } from "./status";
import type { Client, Quote, WorkRequest } from "./types";
import { confirmSession, createCheckout, stripeKey } from "./stripe";
import { arrivalText } from "./messages";

/* The client hub: a private page per client (no password, a long random link) where they approve quotes,
   pick optional extras, ask for changes, see visits, pay invoices and ask for new work. */

export async function clientByToken(token: string): Promise<Client | null> {
  if (!token || token.length < 16) return null;
  return (await list("clients")).find((c) => c.hubToken === token && !c.archived) ?? null;
}

export async function hubView(token: string, origin?: string) {
  const c = await clientByToken(token);
  if (!c) return null;
  const s = await getSettings();
  const d = await loadMany(["quotes", "invoices", "payments", "visits", "requests", "jobs"]);
  const t = today();
  const quotes = d.quotes.filter((q) => q.clientId === c.id && !["draft", "archived"].includes(q.status)).map((q) => ({
    id: q.id, num: q.num, title: q.title, status: q.status, view: quoteStatus(q, t), items: q.items, discount: q.discount, taxRateId: q.taxRateId, deposit: q.deposit,
    message: q.message, sentAt: q.sentAt, approvedAt: q.approvedAt, approvedBy: q.approvedBy, expiresAt: q.expiresAt, totals: totals(q, s), changesNote: q.changesNote, intro: q.intro, introImage: q.introImage, contract: q.contract, show: (q as any).show, images: (q as any).images,
    depositPaid: r2(d.payments.filter((p) => p.quoteId === q.id && p.status !== "failed").reduce((a, p) => a + p.amount, 0)),
  })).sort((a, b) => b.num - a.num);
  const invoices = d.invoices.filter((i) => i.clientId === c.id && ["sent", "bad_debt"].includes(i.status)).map((i) => {
    const m = invoiceMoney(i, d.payments, s);
    return { id: i.id, num: i.num, subject: i.subject, items: i.items, discount: i.discount, taxRateId: i.taxRateId, issueDate: i.issueDate, dueDate: i.dueDate, message: i.message, contract: i.contract, show: i.show, allowPartial: !!i.allowPartial, totals: m, view: invoiceStatus(i, m.balance, t), payments: d.payments.filter((p) => p.invoiceId === i.id).filter((p) => p.status !== "failed").map((p) => ({ date: p.date, amount: p.amount, method: p.method, status: p.status })) };
  }).sort((a, b) => b.num - a.num);
  const visits = s.hub.showVisits ? d.visits.filter((v) => v.clientId === c.id && v.date >= t && !v.completedAt).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 20).map((v) => ({ id: v.id, title: v.title, date: v.date, when: s.hub.showTimes === false ? "" : v.startTime ? arrivalText(s, v.startTime, (s.work?.arrivalWindow ?? 0) > 0 ? undefined : v.endTime) : "" })) : [];
  const done = d.visits.filter((v) => v.clientId === c.id && v.completedAt).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map((v) => ({ id: v.id, title: v.title, date: v.date }));
  const requests = d.requests.filter((r) => r.clientId === c.id && r.status !== "archived").map((r) => ({ id: r.id, num: r.num, title: r.title, createdAt: r.createdAt, status: r.status })).slice(0, 10);
  // Their own job photos (anything the office hasn't hidden), newest first.
  const photos = s.hub.photos === false ? [] : (await list("photos")).filter((ph) => ph.clientId === c.id && !ph.hideFromClient).sort((a, b) => b.takenAt.localeCompare(a.takenAt)).slice(0, 300)
    .map((ph) => ({ id: ph.id, url: ph.url, kind: ph.kind, phase: ph.phase, caption: ph.caption, takenAt: ph.takenAt, job: d.jobs.find((j) => j.id === ph.jobId)?.title, fromClient: !!ph.fromClient }));
  let referral: { link: string; reward?: string; friendOffer?: string; count: number } | null = null;
  if (s.referral?.on) {
    const { ensureRefCode, shortUrl } = await import("./links");
    const withCode = await ensureRefCode(c);
    const all = await list("clients");
    referral = { link: shortUrl(origin || "", "ref", withCode.refCode!), reward: s.referral.reward, friendOffer: s.referral.friendOffer, count: all.filter((x) => x.referredBy === c.id).length };
  }
  const neighbors = s.hub.neighbors === false ? null : await (await import("./neighbors")).neighborsFor(c).catch(() => null);
  return {
    photos, referral, neighbors: neighbors && neighbors.dots.length ? neighbors : null, serviceTickets: s.hub.serviceTickets !== false && s.hub.requestWork,
    company: s.hideAddress ? { ...s.company, address: undefined } : s.company, hub: s.hub, form: (await import("./forms")).pickForm(s) ?? null, hours: s.showHours ? s.hours : undefined, cardLimit: s.payments.cardLimit, paymentInstructions: s.paymentInstructions, taxRates: s.taxRates, online: !!(await stripeKey()) && s.hub.payOnline, payments: s.payments,
    client: { name: clientName(c), firstName: c.firstName, email: c.email, phone: c.phone, address: addressLine(c.properties[0] || c.billing), properties: c.properties.map((p) => ({ id: p.id, label: addressLine(p) })) },
    quotes, invoices, visits, done, requests,
    balance: r2(invoices.reduce((a, i) => a + (i.view.key === "paid" ? 0 : i.totals.balance), 0)),
  };
}

export async function hubAct(token: string, action: string, p: any, origin: string) {
  const c = await clientByToken(token);
  if (!c) throw new Error("This link is no longer active. Ask us for a new one.");
  const s = await getSettings();
  const who = `${clientName(c)} (client hub)`;
  switch (action) {
    case "viewed": {
      const col = p.kind === "invoice" ? "invoices" : "quotes";
      const rec: any = (await list(col)).find((r: any) => r.id === p.id && r.clientId === c.id);
      if (rec && !rec.viewedAt) { await put(col, { ...rec, viewedAt: nowIso() }); await logActivity("viewed", `${p.kind === "invoice" ? "Invoice" : "Quote"} #${rec.num} viewed by the client`, { col, id: rec.id }, c.id, who); }
      return { ok: true };
    }
    case "approve": {
      if (!s.hub.approveQuotes) throw new Error("Please call us to approve this quote.");
      const q = (await list("quotes")).find((x) => x.id === p.id && x.clientId === c.id) as Quote | undefined;
      if (!q || !["sent", "changes"].includes(q.status)) throw new Error("This quote can't be approved online any more.");
      const sig = String(p.signature || "").trim().slice(0, 120) || (s.hub.requireSignature === false ? clientName(c) : "");
      if (sig.length < 2) throw new Error("Type your name to approve.");
      const picked = new Set<string>(Array.isArray(p.selected) ? p.selected : []);
      const items = q.items.map((l) => (l.optional ? { ...l, selected: picked.has(l.id) } : l));
      const next: Quote = { ...q, items, status: "approved", approvedAt: nowIso(), approvedBy: sig, updatedAt: nowIso() };
      await put("quotes", next);
      await logActivity("approved", `Quote #${q.num} approved by ${sig} in the client hub`, { col: "quotes", id: q.id }, c.id, who);
      return { ok: true, deposit: totals(next, s).deposit };
    }
    case "changes": {
      if (!s.hub.requestChanges) throw new Error("Please call us to change this quote.");
      const q = (await list("quotes")).find((x) => x.id === p.id && x.clientId === c.id);
      if (!q || !["sent", "changes"].includes(q.status)) throw new Error("This quote can't be changed online any more.");
      const note = String(p.note || "").trim().slice(0, 3000);
      if (!note) throw new Error("Tell us what to change.");
      await put("quotes", { ...q, status: "changes", changesNote: note, updatedAt: nowIso() });
      await logActivity("changes", `Changes requested on quote #${q.num}: ${note}`, { col: "quotes", id: q.id }, c.id, who);
      return { ok: true };
    }
    case "request": {
      if (!s.hub.requestWork) throw new Error("Please call us to book work.");
      const { pickForm, collectAnswers, answersText } = await import("./forms");
      const form = p.answers ? pickForm(s, p.formId) : undefined;
      const answers = collectAnswers(form, p.answers);
      const title = String(p.title || answers.find((x) => x.a.length <= 120)?.a || "").trim().slice(0, 200) || form?.name || "New request";
      const r = await saveRecord("requests", { clientId: c.id, propertyId: c.properties.find((x) => x.id === p.propertyId)?.id || c.properties[0]?.id, title, details: String(p.details || answersText(answers)).slice(0, 4000), formId: form?.id, answers, preferredDate: p.preferredDate, preferredTimes: p.times, status: "new", fromHub: true, source: "Client hub" } as Partial<WorkRequest>, who);
      return { ok: true, id: r.id };
    }
    case "service": return serviceTicket(c, p, who);
    case "sign": {
      const { signedUpload } = await import("../photos");
      const type = String(p.type || "");
      if (!/^image\/(jpeg|png|webp|heic|heif)$|^video\/(mp4|quicktime|webm)$/.test(type)) throw new Error("Send a photo or a short video.");
      return (await signedUpload(`hub/${c.id}`, type)) ?? { direct: true };
    }
    case "pay": return startCheckout(c, p, origin);
    case "confirm": return confirmCheckout(c, String(p.session || ""));
  }
  throw new Error("Unknown action");
}

/* Online payments go through lib/crm/stripe.ts (Stripe Checkout). Without Stripe connected the hub shows the
   business's own payment instructions instead. */
async function startCheckout(c: Client, p: any, origin: string) {
  const s = await getSettings();
  let amount = 0;
  let label = "";
  let methods: ("card" | "ach")[] = [];
  const back = `${origin}/hub/${c.hubToken}`;
  const tip = s.payments.tips && Number(p.tip) > 0 ? r2(Math.min(Number(p.tip), 10000)) : 0;
  if (p.kind === "invoice") {
    const inv = (await list("invoices")).find((i) => i.id === p.id && i.clientId === c.id && i.status === "sent");
    if (!inv) throw new Error("This invoice can't be paid online.");
    const bal = invoiceMoney(inv, await list("payments"), s).balance;
    amount = inv.allowPartial && Number(p.amount) > 0 ? Math.min(r2(Number(p.amount)), bal) : bal;
    label = `Invoice #${inv.num}`;
    if (inv.allowCard ?? s.payments.invoiceCard) methods.push("card");
    if (inv.allowAch ?? s.payments.invoiceAch) methods.push("ach");
    const ses = await createCheckout({ clientId: c.id, invoiceIds: [inv.id], amount, tip, label, email: c.email, methods, successUrl: `${back}/invoice/${inv.id}?paid={CHECKOUT_SESSION_ID}`, cancelUrl: `${back}/invoice/${inv.id}`, by: "Client hub" });
    return { url: ses.url };
  }
  const q = (await list("quotes")).find((x) => x.id === p.id && x.clientId === c.id && ["approved", "converted"].includes(x.status));
  if (!q) throw new Error("This deposit can't be paid online.");
  const paid = (await list("payments")).filter((x) => x.quoteId === q.id && x.status !== "failed").reduce((a, x) => a + x.amount, 0);
  amount = r2(totals(q, s).deposit - paid);
  label = `Deposit for quote #${q.num}`;
  if (q.allowCard ?? s.payments.quoteCard) methods.push("card");
  if (q.allowAch ?? s.payments.quoteAch) methods.push("ach");
  if (!methods.length) throw new Error("Please call us to pay the deposit.");
  const ses = await createCheckout({ clientId: c.id, quoteId: q.id, amount, tip, label, email: c.email, methods, successUrl: `${back}/quote/${q.id}?paid={CHECKOUT_SESSION_ID}`, cancelUrl: `${back}/quote/${q.id}`, by: "Client hub" });
  return { url: ses.url };
}

async function confirmCheckout(c: Client, session: string) {
  const r = await confirmSession(session, `${clientName(c)} (client hub)`);
  if (!r.ok) throw new Error("That payment didn't go through.");
  return r;
}

/** The public "request work" form (online booking). Finds the client by email or phone, or adds a new lead. */
export async function publicRequest(p: any) {
  if (p.website) return { ok: true }; // a bot filled the hidden field
  const s = await getSettings();
  if (!s.hub.requestWork) throw new Error("Online requests are turned off.");
  const email = String(p.email || "").trim().toLowerCase().slice(0, 200);
  const phone = String(p.phone || "").replace(/[^\d+]/g, "").slice(0, 20);
  const first = String(p.firstName || "").trim().slice(0, 80);
  const last = String(p.lastName || "").trim().slice(0, 80);
  if (!first && !last) throw new Error("Please add your name.");
  if (!email && phone.length < 7) throw new Error("Please add an email or phone number so we can reach you.");
  const { pickForm, collectAnswers, answersText } = await import("./forms");
  const form = pickForm(s, p.formId);
  const answers = collectAnswers(form, p.answers);
  const firstShort = answers.find((x) => x.a.length <= 120);
  const clients = await list("clients");
  const digits = (x?: string) => (x || "").replace(/\D/g, "").slice(-10);
  let c = clients.find((x) => (email && x.email?.toLowerCase() === email) || (phone && digits(x.phone) === digits(phone) && digits(phone).length === 10));
  const addr = { street1: String(p.street1 || "").slice(0, 200), city: String(p.city || "").slice(0, 100), state: String(p.state || "").slice(0, 40), zip: String(p.zip || "").slice(0, 20) };
  const isNew = !c;
  if (!c) {
    const referrer = p.ref ? await (await import("./links")).refOwner(String(p.ref).slice(0, 20)) : undefined;
    c = await saveRecord("clients", { firstName: first, lastName: last, email: email || undefined, phone: p.phone, properties: addr.street1 ? [addr as any] : [], tags: [], source: referrer ? "Referral" : String(p.source || "Website").slice(0, 60), ...(referrer ? { referredBy: referrer, referredVia: "link" } : {}) } as Partial<Client>, "Online request form");
  } else if (addr.street1 && !c.properties.some((x) => (x.street1 || "").toLowerCase() === addr.street1.toLowerCase())) {
    c = await saveRecord("clients", { ...c, properties: [...c.properties, addr as any] }, "Online request form");
  }
  const prop = c.properties.find((x) => (x.street1 || "").toLowerCase() === addr.street1.toLowerCase()) || c.properties[0];
  await saveRecord("requests", { clientId: c.id, propertyId: prop?.id, title: String(p.service || p.title || firstShort?.a || form?.name || "Website request").slice(0, 200), details: String(p.details || answersText(answers)).slice(0, 4000), preferredDate: p.preferredDate, preferredTimes: Array.isArray(p.times) ? p.times : [], source: String(p.source || "Website"), status: "new", fromHub: true, formId: form?.id, answers, needsApproval: isNew } as Partial<WorkRequest>, "Online request form");
  return { ok: true, company: s.company.name, confirmTitle: form?.confirmTitle, confirmBody: form?.confirmBody, confirmUrl: form?.confirmUrl };
}

/* A service ticket from the client hub ("a light is out", with photos): it becomes a request, a service job and a
   visit on the next workday, given to the crew with the least booked that day. The visit is marked planned, so it
   rolls forward each day until a crew completes it. Turn the auto-booking off in Settings > Client Hub. */
async function serviceTicket(c: Client, p: any, who: string) {
  const s = await getSettings();
  if (!s.hub.requestWork || s.hub.serviceTickets === false) throw new Error("Please call us about a repair.");
  const what = String(p.details || "").trim().slice(0, 3000);
  if (what.length < 3) throw new Error("Tell us what needs fixing.");
  const { isOurPhotoUrl } = await import("../photos");
  const urls: string[] = (Array.isArray(p.photos) ? p.photos : []).filter((u: unknown) => typeof u === "string" && isOurPhotoUrl(u as string)).slice(0, 12);
  return bookServiceCall(c, { what, title: p.title, propertyId: p.propertyId, photos: urls, caption: p.caption, fromHub: true }, who);
}

/** A repair or warranty call, from the client hub or typed in by the office from a phone call: a request, a service
    job and a visit on the next workday for the least busy crew (rolls forward until done). A client whose lights we
    put up this season is a warranty call: titled "Warranty", noted no charge. */
export async function bookServiceCall(c: Client, p: { what: string; title?: string; propertyId?: string; photos?: string[]; caption?: string; fromHub?: boolean }, who: string) {
  const s = await getSettings();
  const what = p.what;
  const urls = p.photos ?? [];
  const prop = c.properties.find((x) => x.id === p.propertyId) || c.properties[0];
  const { isTakedown } = await import("./takedown");
  const t0 = today(), season = `${Number(t0.slice(5, 7)) >= 8 ? t0.slice(0, 4) : Number(t0.slice(0, 4)) - 1}-08-01`;
  const install = (await list("jobs")).filter((j) => j.clientId === c.id && !isTakedown(j.title) && j.items.length && !/^(service|warranty)\b/i.test(j.title) && (j.startDate || j.createdAt.slice(0, 10)) >= season)
    .sort((a, b) => (b.startDate || b.createdAt).localeCompare(a.startDate || a.createdAt))[0];
  const head = install ? "Warranty" : "Service";
  const title = `${head}: ${String(p.title || what.split(/[.\n]/)[0]).trim().slice(0, 80)}`;
  const note = install ? `Warranty: installed this season (job #${install.num}). No charge for bulbs, clips or repairs to our work.` : "";
  const r = await saveRecord("requests", { clientId: c.id, propertyId: prop?.id, title, details: what, status: "new", fromHub: !!p.fromHub, source: p.fromHub ? "Client hub" : "Phone" } as Partial<WorkRequest>, who);
  const { addPhoto } = await import("./photos");
  for (const u of urls) await addPhoto({ url: u, clientId: c.id, requestId: r.id, phase: "issue", caption: String(p.caption || "").slice(0, 300) || "From the client", kind: /\.(mp4|mov|webm)(\?|$)/i.test(u) ? "video" : "photo" }, { by: who, fromClient: !!p.fromHub });
  if (p.fromHub && s.hub.serviceAutoBook === false) return { ok: true, id: r.id, warranty: !!install };
  const { plannerDefaults } = await import("./planner");
  const { addDays } = await import("./dates");
  const { crewDefs } = await import("./routes");
  const ps = plannerDefaults(s.planner);
  let day = addDays(today(), 1);
  for (let i = 0; i < 14 && !ps.workdays.includes(new Date(`${day}T12:00:00Z`).getUTCDay()); i++) day = addDays(day, 1);
  const [members, visits] = await Promise.all([list("members"), list("visits")]);
  const crews = crewDefs(s, members);
  const load = (ids: string[]) => visits.filter((v) => v.date === day && !v.completedAt && v.assignees.some((a) => ids.includes(a))).length;
  const crew = [...crews].sort((a, b) => load(a.memberIds) - load(b.memberIds))[0];
  const job = await saveRecord("jobs", { clientId: c.id, propertyId: prop?.id, title, instructions: note ? `${what}\n\n${note}` : what, notes: note || undefined, items: [], requestId: r.id, status: "active", startDate: day, assignees: crew?.memberIds ?? [] } as any, who);
  for (const v of (await list("visits")).filter((v) => v.jobId === job.id)) await put("visits", { ...v, planned: true });
  await put("requests", { ...r, status: "converted", jobId: job.id, updatedAt: nowIso() } as any);
  await logActivity("service", `${head} call booked for ${day}${crew ? ` with ${crew.name}` : ""}`, { col: "jobs", id: job.id }, c.id, who);
  return { ok: true, id: r.id, jobId: job.id, date: day, warranty: !!install };
}
