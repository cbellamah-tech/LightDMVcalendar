import { NextRequest, NextResponse } from "next/server";
import { bad, crmCtx, isRes } from "@/lib/crm/access";
import { loadMany } from "@/lib/crm/db";
import { getSettings, ensureChart } from "@/lib/crm/setup";
import { today } from "@/lib/crm/dates";

export const dynamic = "force-dynamic";

/** What every CRM page needs once: settings, team, catalog, accounts (owners), who's signed in. */
export async function GET(req: NextRequest) {
  const ctx = await crmCtx(req, "any");
  if (isRes(ctx)) return ctx;
  try {
    const settings = await getSettings();
    if (ctx.owner) await ensureChart();
    const d = await loadMany(["members", "items", "accounts", "vendors", "requests", "banktxns"]);
    return NextResponse.json({
      me: { name: ctx.who, owner: ctx.owner, office: ctx.office, memberId: ctx.memberId, perms: ctx.perms },
      settings, today: today(),
      members: ctx.owner ? d.members : d.members.map(({ costRate, ...m }) => m),
      items: ctx.office && ctx.perms.prices ? d.items : ctx.office ? d.items.map(({ unitPrice, unitCost, ...i }) => ({ ...i, unitPrice: 0 })) : [],
      accounts: ctx.owner ? d.accounts : [],
      vendors: ctx.owner ? d.vendors : [],
      badges: ctx.office ? { requests: d.requests.filter((r) => r.status === "new").length, review: ctx.owner ? d.banktxns.filter((t) => t.status === "review").length : 0 } : {},
    });
  } catch (e) { return bad(e, 500); }
}
