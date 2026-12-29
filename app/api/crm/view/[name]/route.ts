import { NextRequest, NextResponse } from "next/server";
import { bad, can, crmCtx, isRes } from "@/lib/crm/access";
import { VIEW_AREA } from "@/lib/crm/perms";
import * as V from "@/lib/crm/views";
import * as B from "@/lib/crm/booksViews";
import { reconcileState } from "@/lib/crm/bank";
import { get, list, loadMany } from "@/lib/crm/db";
import { addressLine, clientName } from "@/lib/crm/status";
import { totals } from "@/lib/crm/money";
import { getSettings } from "@/lib/crm/setup";

export const dynamic = "force-dynamic";

const BOOKS = new Set(["rules", "accounts", "books", "banking", "undeposited", "vendors", "expenses", "journal", "bills", "rec", "bill", "expense", "vendor", "receipts"]);

export async function GET(req: NextRequest, { params }: { params: { name: string } }) {
  const ctx = await crmCtx(req, "office");
  if (isRes(ctx)) return ctx;
  const area = BOOKS.has(params.name) ? "books" : VIEW_AREA[params.name];
  if (area && !can(ctx, area, 1)) return bad("You don't have permission to see this.", 403);
  const q = req.nextUrl.searchParams;
  const id = q.get("id") || "";
  try {
    let data: unknown;
    switch (params.name) {
      case "home": data = await V.homeView(ctx.origin); break;
      case "clients": data = await V.clientsView(); break;
      case "requests": data = await V.requestsView(); break;
      case "quotes": data = await V.quotesView(); break;
      case "jobs": data = await V.jobsView(); break;
      case "invoices": data = await V.invoicesView(); break;
      case "payments": data = await V.paymentsView(); break;
      case "templates": data = await V.templatesView(); break;
      case "template": data = await get("templates", id); break;
      case "schedule": data = await V.scheduleView(q.get("from") || "", q.get("to") || ""); break;
      case "client": data = await V.clientDetail(id); break;
      case "job": data = await V.jobDetail(id, ctx.owner); break;
      case "quote": data = await V.docWithClient("quotes", id); break;
      case "invoice": data = await V.docWithClient("invoices", id); break;
      case "request": data = await V.docWithClient("requests", id); break;
      case "time": {
        const d = await loadMany(["time", "jobs", "members"]);
        const from = q.get("from") || "0000", to = q.get("to") || "9999";
        data = d.time.filter((x) => x.date >= from && x.date <= to).map((x) => ({ ...x, jobNum: d.jobs.find((j) => j.id === x.jobId)?.num, jobTitle: d.jobs.find((j) => j.id === x.jobId)?.title })).sort((a, b) => b.date.localeCompare(a.date) || (b.start || "").localeCompare(a.start || ""));
        break;
      }
      case "search": {
        const term = (q.get("q") || "").toLowerCase().trim();
        if (term.length < 2) { data = []; break; }
        const s = await getSettings();
        const d = await loadMany(["clients", "quotes", "jobs", "invoices", "requests"]);
        const cs = new Map(d.clients.map((c) => [c.id, c]));
        const hit = (...xs: (string | number | undefined)[]) => xs.some((x) => x != null && String(x).toLowerCase().includes(term));
        const out: { kind: string; id: string; label: string; sub: string; href: string }[] = [];
        for (const c of d.clients) if (hit(clientName(c), c.email, c.phone, c.companyName, ...c.properties.map(addressLine))) out.push({ kind: "Client", id: c.id, label: clientName(c), sub: addressLine(c.properties[0]) || c.email || "", href: `/crm/clients/${c.id}` });
        const nm = (id: string) => clientName(cs.get(id));
        for (const x of d.requests) if (hit(x.title, `#${x.num}`, nm(x.clientId))) out.push({ kind: "Request", id: x.id, label: `#${x.num} ${x.title}`, sub: nm(x.clientId), href: `/crm/requests/${x.id}` });
        for (const x of d.quotes) if (hit(x.title, `#${x.num}`, String(x.num), nm(x.clientId))) out.push({ kind: "Quote", id: x.id, label: `#${x.num} ${x.title}`, sub: `${nm(x.clientId)} · $${totals(x, s).total.toFixed(2)}`, href: `/crm/quotes/${x.id}` });
        for (const x of d.jobs) if (hit(x.title, `#${x.num}`, String(x.num), nm(x.clientId))) out.push({ kind: "Job", id: x.id, label: `#${x.num} ${x.title}`, sub: nm(x.clientId), href: `/crm/jobs/${x.id}` });
        for (const x of d.invoices) if (hit(x.subject, `#${x.num}`, String(x.num), nm(x.clientId))) out.push({ kind: "Invoice", id: x.id, label: `#${x.num} ${x.subject}`, sub: nm(x.clientId), href: `/crm/invoices/${x.id}` });
        data = out.slice(0, 40);
        break;
      }
      // Books (owners)
      case "books": data = await B.booksHome(); break;
      case "accounts": data = await B.accountsView(); break;
      case "banking": data = await B.bankingView(id); break;
      case "undeposited": data = await B.undepositedView(); break;
      case "vendors": data = await B.vendorsView(); break;
      case "expenses": data = await B.expensesView(); break;
      case "receipts": data = await B.receiptsNeeded(); break;
      case "journal": data = await B.journalView(); break;
      case "bills": data = await V.billsView(); break;
      case "bill": {
        const b = await get("bills", id);
        data = b ? { bill: b, payments: (await list("billpays")).filter((p) => p.billId === id), vendor: await get("vendors", b.vendorId) } : null;
        break;
      }
      case "vendor": {
        const v = await get("vendors", id);
        const bills = (await V.billsView()).filter((b) => b.vendorId === id);
        const expenses = (await B.expensesView()).filter((e) => e.vendorId === id);
        data = v ? { vendor: v, bills, expenses } : null;
        break;
      }
      case "expense": data = await get("expenses", id); break;
      case "rules": data = await list("rules"); break;
      case "rec": data = await reconcileState(id); break;
      default: return bad("Unknown view", 404);
    }
    if (data === null) return bad("Not found", 404);
    return NextResponse.json(data);
  } catch (e) { return bad(e, 500); }
}
