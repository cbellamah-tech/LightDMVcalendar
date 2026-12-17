import { NextRequest, NextResponse } from "next/server";
import { loadMany, meta } from "@/lib/crm/db";
import { addDays, today } from "@/lib/crm/dates";
import { addressLine, clientName } from "@/lib/crm/status";
import { getSettings } from "@/lib/crm/setup";

/* A team member's visits as a calendar feed (Google, Apple or Outlook "subscribe by link"). The link carries a
   long random key per person, made in Settings > Schedule; making a new one stops the old link. */

export const dynamic = "force-dynamic";

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (ymd: string, hm?: string) => `${ymd.replace(/-/g, "")}${hm ? `T${hm.replace(":", "").slice(0, 4)}00` : ""}`;

export async function GET(_req: NextRequest, { params }: { params: { token: string } }) {
  const tokens = (await meta.get<Record<string, string>>("cal:tokens")) ?? {};
  const memberId = Object.keys(tokens).find((k) => tokens[k] === params.token && params.token.length >= 24);
  if (!memberId) return new NextResponse("Not found", { status: 404 });
  const s = await getSettings();
  const tz = s.regional?.timezone || "America/New_York";
  const d = await loadMany(["visits", "jobs", "clients"]);
  const cs = new Map(d.clients.map((c) => [c.id, c]));
  const js = new Map(d.jobs.map((j) => [j.id, j]));
  const t = today();
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CRM//Schedule//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${esc(s.company.name)} visits`, `X-WR-TIMEZONE:${tz}`];
  for (const v of d.visits.filter((v) => v.assignees.includes(memberId) && v.date >= addDays(t, -30) && v.date <= addDays(t, 180))) {
    const j = v.jobId ? js.get(v.jobId) : undefined;
    const c = cs.get(v.clientId || j?.clientId || "");
    const where = addressLine(c?.properties.find((p) => p.id === j?.propertyId) || c?.properties[0]);
    lines.push("BEGIN:VEVENT", `UID:${v.id}@crm`, `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`);
    if (v.startTime) {
      lines.push(`DTSTART;TZID=${tz}:${stamp(v.date, v.startTime)}`, `DTEND;TZID=${tz}:${stamp(v.date, v.endTime || v.startTime)}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${stamp(v.date)}`, `DTEND;VALUE=DATE:${stamp(addDays(v.date, 1))}`);
    }
    lines.push(`SUMMARY:${esc([c ? clientName(c) : "", v.title].filter(Boolean).join(" - "))}`);
    if (where) lines.push(`LOCATION:${esc(where)}`);
    if (v.instructions) lines.push(`DESCRIPTION:${esc(v.instructions)}`);
    if (v.completedAt) lines.push("STATUS:CONFIRMED");
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return new NextResponse(lines.join("\r\n"), { headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "no-store" } });
}
