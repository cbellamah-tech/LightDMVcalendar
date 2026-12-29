import { NextRequest, NextResponse } from "next/server";
import { getSession } from "../auth";
import { list } from "./db";
import { BOOKS_COLS, Col, COLLECTIONS } from "./types";
import { COL_AREA, permsOf, type Area, type Level, type Perms } from "./perms";

/* Who may do what in the CRM. Owners see everything, the books included. Office staff (managers) run the work
   side. Crew see only their own visits and their own time clock (the "My work" page). */

export type Ctx = { who: string; uid: string; owner: boolean; office: boolean; memberId?: string; origin: string; perms: Perms };

export async function crmCtx(req: NextRequest, need: "office" | "owner" | "any" = "office"): Promise<Ctx | NextResponse> {
  const s = await getSession();
  if (!s) return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  const owner = s.role === "owner";
  const office = owner || s.role === "manager";
  if ((need === "office" && !office) || (need === "owner" && !owner) || (need === "any" && s.role === "signs")) {
    return NextResponse.json({ error: "Not allowed" }, { status: 403 });
  }
  const member = (await list("members")).find((m) => m.appUserId === s.uid && m.active);
  return { who: s.name, uid: s.uid, owner, office, memberId: member?.id, origin: originOf(req), perms: permsOf(member, s.role) };
}

export function originOf(req: NextRequest) {
  const env = process.env.APP_URL?.trim();
  if (env) return env.replace(/\/$/, "");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || req.nextUrl.host;
  const proto = req.headers.get("x-forwarded-proto") || req.nextUrl.protocol.replace(":", "") || "https";
  return `${proto}://${host}`;
}

export function colAllowed(col: string, ctx: Ctx, level: Level = 1): col is Col {
  if (!COLLECTIONS.includes(col as Col)) return false;
  if (col === "payouts") return false; // copied from the card processor, never typed
  if (BOOKS_COLS.includes(col as Col)) return ctx.owner || can(ctx, "books", level);
  if (!ctx.office) return false;
  const area = COL_AREA[col];
  return !area || can(ctx, area, level);
}

/** The person's level in an area (Settings > Team > permissions). Owners pass everything. */
export const can = (ctx: Pick<Ctx, "owner" | "perms">, area: Area, level: Level = 1) => ctx.owner || (ctx.perms?.[area] ?? 0) >= level;

export const bad = (e: unknown, status = 400) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });
export const isRes = (x: unknown): x is NextResponse => x instanceof NextResponse;
