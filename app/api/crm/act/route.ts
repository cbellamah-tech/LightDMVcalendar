import { NextRequest, NextResponse } from "next/server";
import { bad, can, crmCtx, isRes } from "@/lib/crm/access";
import { actArea } from "@/lib/crm/perms";
import { act } from "@/lib/crm/actions";
import * as Bank from "@/lib/crm/bank";
import { getSettings, ensureChart, DEFAULT_SETTINGS } from "@/lib/crm/setup";
import { saveSettings, wipeAll, meta, list, put, nowIso } from "@/lib/crm/db";
import { loadSample } from "@/lib/crm/sample";
import { COLLECTIONS, Settings } from "@/lib/crm/types";
import { saveRecord } from "@/lib/crm/save";
import { r2 } from "@/lib/crm/money";

const SETTING_LABELS: Record<string, string> = { company: "company details", taxRates: "tax rates", hours: "business hours", regional: "regional settings", work: "work settings", daySheet: "day sheet", hub: "client hub", payments: "payments", messages: "emails and texts", automations: "automations", customFields: "custom fields", crews: "crews", leadSources: "lead sources", clientTags: "client tags", defaultTerms: "payment terms" };
const settingLabel = (k: string) => SETTING_LABELS[k] || k.replace(/([A-Z])/g, " $1").toLowerCase();

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const OWNER_ONLY = /^(settings|sample|wipe|import)\.|^stripe\.(connect|disconnect|refund)$/;
// Bookkeeping actions: owners, or anyone given Bookkeeping "View and edit" (an accountant login).
const BOOKS_ACT = /^(bank|rec|deposit|bill|payroll|receipt)\./;

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "");
  const ctx = await crmCtx(req, OWNER_ONLY.test(action) && action !== "settings.get" ? "owner" : "office");
  if (isRes(ctx)) return ctx;
  if (BOOKS_ACT.test(action) && !can(ctx, "books", 2)) return bad("You don't have permission to work the books.", 403);
  const area = actArea(action);
  if (area && !can(ctx, area, 2)) return bad("You don't have permission to do this.", 403);
  try {
    switch (action) {
      case "bank.import": return NextResponse.json(await Bank.importStatement(body.accountId, String(body.csv || ""), !!body.flip));
      case "bank.add": return NextResponse.json(await Bank.addTxn(body.id, body));
      case "bank.addMany": {
        let n = 0;
        for (const id of body.ids || []) { const t = (await list("banktxns")).find((x) => x.id === id); const acc = t?.suggestion?.accountId; if (t && acc && t.status === "review") { await Bank.addTxn(id, { accountId: acc, vendorId: t.suggestion?.vendorId }); n++; } }
        return NextResponse.json({ added: n });
      }
      case "bank.match": return NextResponse.json(await Bank.matchTxn(body.id, body.kind, body.docId));
      case "bank.exclude": return NextResponse.json(await Bank.excludeTxn(body.id, !!body.undo));
      case "bank.undo": return NextResponse.json(await Bank.undoTxn(body.id));
      case "bank.rule": return NextResponse.json(await Bank.saveRule(body.rule || {}));
      case "bank.refresh": await Bank.refreshSuggestions(body.accountId); return NextResponse.json({ ok: true });
      case "rec.start": return NextResponse.json(await Bank.startReconcile(body.accountId, body.statementDate, Number(body.statementBalance)));
      case "rec.tick": return NextResponse.json(await Bank.tickReconcile(body.id, body.keys || [], !!body.on));
      case "rec.finish": return NextResponse.json(await Bank.finishReconcile(body.id, !!body.force));
      case "rec.undo": return NextResponse.json(await Bank.undoReconcile(body.id));
      case "bill.pay": {
        const b = (await list("bills")).find((x) => x.id === body.id);
        if (!b) return bad("That bill is gone.");
        const p = await saveRecord("billpays", { billId: b.id, vendorId: b.vendorId, date: body.date, amount: r2(Number(body.amount)), accountId: body.accountId || "acc_checking", ref: body.ref } as any, ctx.who);
        return NextResponse.json(p);
      }
      case "deposit.make": {
        const pays = (await list("payments")).filter((p) => (body.paymentIds || []).includes(p.id) && !p.depositId);
        if (!pays.length && !(body.lines || []).length) return bad("Pick at least one payment.");
        const dp = await saveRecord("deposits", { date: body.date, accountId: body.accountId || "acc_checking", paymentIds: pays.map((p) => p.id), lines: body.lines || [], memo: body.memo } as any, ctx.who);
        for (const p of pays) await put("payments", { ...p, depositId: dp.id });
        return NextResponse.json(dp);
      }
      case "deposit.delete": {
        const dp = (await list("deposits")).find((x) => x.id === body.id);
        if (!dp) return bad("That deposit is gone.");
        for (const p of (await list("payments")).filter((p) => p.depositId === dp.id)) await put("payments", { ...p, depositId: undefined });
        const { remove } = await import("@/lib/crm/db");
        await remove("deposits", dp.id);
        return NextResponse.json({ ok: true });
      }
      case "settings.save": {
        const cur = await getSettings();
        const { mergeSettings } = await import("@/lib/crm/setup");
        const next: Settings = mergeSettings(cur, body.settings ?? {});
        next.taxRates = (next.taxRates || []).filter((t) => t && t.name).map((t, i) => ({ id: t.id || `tx_${Date.now().toString(36)}${i}`, name: String(t.name).slice(0, 80), rate: Number(t.rate) || 0, isDefault: !!t.isDefault, state: typeof t.state === "string" && /^[A-Z]{2}$/.test(t.state) ? t.state : undefined }));
        next.fiscalYearStart = Math.min(12, Math.max(1, Number(next.fiscalYearStart) || 1));
        const saved = await saveSettings(next);
        const changed = Object.keys(body.settings ?? {}).filter((k) => JSON.stringify((cur as any)[k]) !== JSON.stringify((saved as any)[k]));
        if (changed.length) { const { logAccount } = await import("@/lib/crm/accountLog"); await logAccount(ctx.who, "settings", `Changed settings: ${changed.map(settingLabel).join(", ")}`); }
        return NextResponse.json(saved);
      }
      case "settings.calLink": {
        const { newToken } = await import("@/lib/crm/db");
        const tokens = (await meta.get<Record<string, string>>("cal:tokens")) ?? {};
        const id = String(body.memberId || "");
        if (!id) return bad("Pick a person.");
        if (!tokens[id] || body.renew) { tokens[id] = newToken(); await meta.set("cal:tokens", tokens); }
        return NextResponse.json({ url: `${ctx.origin}/api/crm-cal/${tokens[id]}` });
      }
      case "settings.activity": { const { accountLog } = await import("@/lib/crm/accountLog"); return NextResponse.json(await accountLog()); }
      case "stripe.connect": { const S = await import("@/lib/crm/stripe"); const r = await S.connectStripe(String(body.key || "")); const { logAccount } = await import("@/lib/crm/accountLog"); await logAccount(ctx.who, "payments", "Connected Stripe for online payments"); return NextResponse.json(r); }
      case "stripe.disconnect": { const S = await import("@/lib/crm/stripe"); const r = await S.disconnectStripe(); const { logAccount } = await import("@/lib/crm/accountLog"); await logAccount(ctx.who, "payments", "Disconnected Stripe"); return NextResponse.json(r); }
      case "sample.load": return NextResponse.json(await loadSample({ who: ctx.who, origin: ctx.origin }));
      case "wipe.all": {
        if (body.confirm !== "ERASE") return bad("Type ERASE to confirm.");
        await wipeAll(COLLECTIONS);
        await meta.del("import:jobber");
        await saveSettings({ ...DEFAULT_SETTINGS, company: (await getSettings()).company, onboarded: true });
        await ensureChart();
        // The team comes back from the app's logins.
        const { listUsers } = await import("@/lib/users");
        const users = (await listUsers()).filter((u) => u.active && u.role !== "signs");
        const { memberColor } = await import("@/lib/crm/setup");
        for (const [i, u] of users.entries()) await put("members", { id: `m_${u.id}`, name: u.name, phone: u.phone, role: u.role === "owner" ? "admin" : u.role === "manager" ? "manager" : "worker", color: memberColor(i), appUserId: u.id, active: true, createdAt: nowIso() });
        return NextResponse.json({ ok: true });
      }
      case "import.jobber": {
        const { jobberImportStep } = await import("@/lib/crm/jobberImport");
        return NextResponse.json(await jobberImportStep(!!body.restart));
      }
      case "import.status": return NextResponse.json((await meta.get("import:jobber")) ?? null);
      case "import.clientsCsv": {
        const { importClientsCsv } = await import("@/lib/crm/jobberImport");
        return NextResponse.json(await importClientsCsv(String(body.csv || ""), ctx.who));
      }
    }
    return NextResponse.json(await act(action, body, ctx));
  } catch (e) { return bad(e); }
}
