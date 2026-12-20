"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, Printer } from "lucide-react";
import { Btn, fmtDate, Input, Loading, timeRange, useBoot, useView } from "@/components/crm/ui";
import { useState } from "react";

/* The day sheet: one printable page per day with every visit in time order, the team, the address with a map
   link, the instructions and room for notes. What it shows comes from Settings > Schedule > Day sheet. */

export default function DaySheet() {
  const sp = useSearchParams();
  const { boot } = useBoot();
  const [date, setDate] = useState(sp.get("date") || boot!.today);
  const [who, setWho] = useState(sp.get("who") || "");
  const { data } = useView<{ items: any[] }>("schedule", { from: date, to: date });
  const ds = boot!.settings.daySheet ?? {};
  if (!data) return <Loading />;
  const rows = data.items.filter((v) => v.type === "visit" && (!who || v.assignees?.includes(who))).sort((a, b) => (a.startTime || "99").localeCompare(b.startTime || "99"));
  const name = (id: string) => boot!.members.find((m) => m.id === id)?.name;
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center gap-2">
        <Link href="/crm/schedule" className="mr-auto inline-flex items-center gap-1 text-[14px] font-semibold text-[#1D4380] hover:underline"><ChevronLeft size={15} /> Schedule</Link>
        <Input type="date" className="!w-44" value={date} onValue={setDate} aria-label="Day" />
        <select aria-label="Team member" className="rounded-lg border border-[#CFD3DA] bg-white px-3 py-2 text-[14px]" value={who} onChange={(e) => setWho(e.target.value)}>
          <option value="">Everyone</option>{boot!.members.filter((m) => m.active).map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
        <Btn kind="primary" onClick={() => window.print()}><Printer size={15} /> Print</Btn>
      </div>
      <div className="mx-auto max-w-3xl rounded-lg border border-[var(--crm-line)] bg-white p-6 print:border-0 print:p-0">
        <div className="flex items-baseline justify-between border-b-2 border-[#112E5B] pb-2">
          <div className="text-[22px] font-extrabold">Day sheet · {fmtDate(date, true)}</div>
          <div className="text-[14px] text-[var(--crm-text)]">{who ? name(who) : boot!.settings.company.name} · {rows.length} visit{rows.length === 1 ? "" : "s"}</div>
        </div>
        {rows.length === 0 && <div className="py-10 text-center text-[var(--crm-muted)]">No visits this day.</div>}
        <ol className="divide-y divide-slate-200">
          {rows.map((v, i) => (
            <li key={v.id} className="break-inside-avoid py-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-[16px] font-extrabold">{i + 1}. {v.clientName || v.title}</div>
                <div className="text-[14px] font-bold">{timeRange(v.startTime, v.endTime)}</div>
              </div>
              <div className="text-[14px] text-[var(--crm-text)]">{v.title}{v.jobNum ? ` · Job #${v.jobNum}` : ""}</div>
              {v.address && <div className="text-[14px]">{v.address}{ds.map !== false && <a className="no-print ml-2 text-[#1D4380] underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.address)}`}>Map</a>}</div>}
              {v.assignees?.length > 0 && <div className="text-[13px] text-[var(--crm-muted)]">Team: {v.assignees.map(name).filter(Boolean).join(", ")}</div>}
              {v.instructions && <div className="mt-1 whitespace-pre-line rounded bg-slate-50 px-2 py-1 text-[14px]">{v.instructions}</div>}
              {ds.notes !== false && <div className="mt-2 space-y-4 text-[12px] text-[var(--crm-muted)]"><div className="border-b border-dotted border-slate-300 pb-0.5">Notes</div><div className="border-b border-dotted border-slate-300" /></div>}
            </li>
          ))}
        </ol>
        {ds.custom && <div className="mt-4 whitespace-pre-line border-t border-slate-200 pt-3 text-[13px] text-[var(--crm-text)]">{ds.custom}</div>}
      </div>
    </div>
  );
}
