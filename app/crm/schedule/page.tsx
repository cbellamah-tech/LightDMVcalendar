"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ChevronLeft, ChevronRight, MapPin } from "lucide-react";
import { Avatar, Btn, Card, delRec, doAct, Field, fmtDate, Input, Loading, Modal, Pill, run, saveRec, Select, Textarea, timeRange, useBoot, useView, weekStartDay } from "@/components/crm/ui";
import { FilterPill, ListHead } from "@/components/crm/jb";
import { MembersPicker } from "@/components/crm/editors";

const add = (ymd: string, n: number) => { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
/** Days since the first day of the week (Settings > Regional: Sunday or Monday). */
const dow = (ymd: string) => (new Date(ymd + "T12:00:00Z").getUTCDay() - weekStartDay() + 7) % 7;
const monthStart = (ymd: string) => ymd.slice(0, 8) + "01";
const monthEnd = (ymd: string) => { const d = new Date(monthStart(ymd) + "T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() + 1); d.setUTCDate(0); return d.toISOString().slice(0, 10); };

type Item = { type: string; id: string; jobId?: string; jobNum?: number; clientId?: string; clientName: string; title: string; date: string; startTime?: string; endTime?: string; assignees: string[]; done: boolean; late: boolean; address: string; kind: string; instructions?: string; notes?: string };

export default function SchedulePage() {
  const { boot } = useBoot();
  const sp = useSearchParams();
  const [mode, setMode] = useState<"day" | "week" | "month" | "list">((sp.get("mode") as any) || "month");
  useEffect(() => { if (!sp.get("mode") && window.innerWidth < 768) setMode("list"); }, [sp]);
  const [typeF, setTypeF] = useState("all");
  const [statusF, setStatusF] = useState("all");
  const [date, setDate] = useState(sp.get("date") || boot!.today);
  const [who, setWho] = useState("");
  const [open, setOpen] = useState<Item | null>(null);
  const [creating, setCreating] = useState<any>(null);
  useEffect(() => { if (sp.get("new")) setCreating({ title: "", date: boot!.today, assignees: [], kind: "task" }); }, [sp, boot]);
  const range = useMemo(() => {
    if (mode === "day") return { from: date, to: date };
    if (mode === "week") { const s = add(date, -dow(date)); return { from: s, to: add(s, 6) }; }
    if (mode === "month") { const s = monthStart(date); const gs = add(s, -dow(s)); const e = monthEnd(date); return { from: gs, to: add(e, 6 - dow(e)) }; }
    return { from: date, to: add(date, 30) };
  }, [mode, date]);
  const { data, reload } = useView<{ items: Item[]; unscheduled: any[] }>("schedule", range);
  const items = (data?.items ?? []).filter((i) => (!who || (who === "none" ? !i.assignees.length : i.assignees.includes(who)))
    && (typeF === "all" || (typeF === "visit" ? i.type !== "assessment" && i.kind !== "task" && i.kind !== "event" : typeF === "assessment" ? i.type === "assessment" : i.kind === typeF))
    && (statusF === "all" || (statusF === "done" ? i.done : statusF === "late" ? i.late && !i.done : !i.done)));
  const days: string[] = [];
  for (let d = range.from; d <= range.to; d = add(d, 1)) days.push(d);
  const step = (n: number) => setDate(mode === "day" ? add(date, n) : mode === "week" ? add(date, 7 * n) : mode === "month" ? (() => { const d = new Date(monthStart(date) + "T12:00:00Z"); d.setUTCMonth(d.getUTCMonth() + n); return d.toISOString().slice(0, 10); })() : add(date, 30 * n));
  const move = async (it: Item, to: string) => {
    if (it.date === to) return;
    await run(() => doAct(it.type === "assessment" ? "assessment.move" : "visit.move", { id: it.id, date: to }), `Moved to ${fmtDate(to)}`);
    reload();
  };
  const memberOf = (id: string) => boot!.members.find((m) => m.id === id);
  const title = mode === "month" ? new Date(date + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" }) : mode === "day" ? fmtDate(date, true) : `${fmtDate(range.from)} – ${fmtDate(range.to, true)}`;

  const Chip = ({ it, compact }: { it: Item; compact?: boolean }) => {
    const m = memberOf(it.assignees[0]);
    return (
      <button draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", JSON.stringify({ id: it.id }))} onClick={() => setOpen(it)}
        className={`block w-full rounded-md border-l-4 px-2 py-1 text-left text-[12px] leading-tight shadow-sm transition hover:brightness-95 ${it.done ? "bg-slate-100 text-[var(--crm-muted)] line-through" : it.late ? "bg-rose-50 text-rose-800" : it.type === "assessment" ? "bg-sky-50 text-sky-900" : it.kind === "task" ? "bg-amber-50 text-amber-900" : "bg-white text-[var(--crm-ink)]"}`}
        style={{ borderLeftColor: m?.color || "#94A3B8" }}>
        <div className="font-semibold">{it.startTime ? `${timeRange(it.startTime)} ` : ""}{it.clientName || it.title}</div>
        {!compact && <div className="truncate opacity-75">{it.clientName ? it.title : ""}</div>}
      </button>
    );
  };

  const DayCell = ({ d, children, tall }: { d: string; children: React.ReactNode; tall?: boolean }) => (
    <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const { id } = JSON.parse(e.dataTransfer.getData("text/plain") || "{}"); const it = items.find((x) => x.id === id); if (it) move(it, d); }}
      onDoubleClick={() => setCreating({ title: "", date: d, assignees: who && who !== "none" ? [who] : [], kind: "task" })}
      className={`border-b border-r border-slate-200 p-1.5 ${tall ? "min-h-[420px]" : "min-h-[110px]"} ${d === boot!.today ? "bg-[#F3F6FB]" : mode === "month" && d.slice(0, 7) !== date.slice(0, 7) ? "bg-slate-50" : "bg-white"}`}>
      {children}
    </div>
  );

  return (
    <div>
      <ListHead title="Schedule" actions={<>
        <Btn href="/crm/schedule/routes">Route Planner</Btn>
        <Btn href={`/crm/schedule/day-sheet?date=${date}`}>Day Sheet</Btn>
        <Btn href="/crm/jobs/new">New Job</Btn>
        <Btn kind="primary" onClick={() => setCreating({ title: "", date, assignees: [], kind: "task" })}>New Task</Btn>
      </>} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Btn small onClick={() => setDate(boot!.today)}>Today</Btn>
        <button onClick={() => step(-1)} className="rounded-md p-1.5 text-[var(--crm-text)] hover:bg-[#EEECE7]" aria-label="Previous"><ChevronLeft size={18} /></button>
        <button onClick={() => step(1)} className="rounded-md p-1.5 text-[var(--crm-text)] hover:bg-[#EEECE7]" aria-label="Next"><ChevronRight size={18} /></button>
        <h2 className="px-1 text-[20px] font-extrabold text-[var(--crm-ink)]">{title}</h2>
        <div className="ml-auto inline-flex overflow-hidden rounded-lg border border-[#CFD3DA]">
          {(["month", "week", "day", "list"] as const).map((m) => <button key={m} onClick={() => setMode(m)} className={`px-3.5 py-1.5 text-[14px] font-semibold capitalize ${mode === m ? "bg-[#112E5B] text-white" : "bg-white text-[var(--crm-text)] hover:bg-[#EEECE7]"}`}>{m}</button>)}
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <FilterPill label="Type" value={typeF} onChange={setTypeF} options={[{ id: "all", label: "All" }, { id: "visit", label: "Visits" }, { id: "assessment", label: "Assessments" }, { id: "task", label: "Tasks" }, { id: "event", label: "Events" }]} />
        <FilterPill label="Team" value={who || "all"} onChange={(v) => setWho(v === "all" ? "" : v)} options={[{ id: "all", label: "Everyone" }, { id: "none", label: "Unassigned" }, ...boot!.members.filter((m) => m.active).map((m) => ({ id: m.id, label: m.name }))]} />
        <FilterPill label="Status" value={statusF} onChange={setStatusF} options={[{ id: "all", label: "All" }, { id: "open", label: "Not done" }, { id: "late", label: "Overdue" }, { id: "done", label: "Completed" }]} />
        <span className="ml-auto hidden text-[13px] text-[var(--crm-muted)] md:inline">Drag a visit to move it. Double-click a day to add a task.</span>
      </div>
      {!data ? <Loading /> : (
        <div className="grid gap-5 xl:grid-cols-[1fr_260px]">
          <div className="min-w-0">
            {mode === "list" || mode === "day" ? (
              <Card pad={false}>
                {days.map((d) => { const its = items.filter((i) => i.date === d); if (!its.length && mode === "list") return null; return (
                  <div key={d} className="border-b border-slate-100 last:border-0" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { const { id } = JSON.parse(e.dataTransfer.getData("text/plain") || "{}"); const it = items.find((x) => x.id === id); if (it) move(it, d); }}>
                    <div className={`px-4 py-2 text-[13px] font-bold ${d === boot!.today ? "crm-accent-text" : "text-[var(--crm-muted)]"}`}>{new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" })}</div>
                    {!its.length ? <div className="px-4 pb-3 text-[13px] text-[var(--crm-muted)]">Nothing scheduled.</div> : its.map((it) => (
                      <button key={it.id} onClick={() => setOpen(it)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-[#EEECE7]">
                        <span className="w-24 shrink-0 text-[13px] text-[var(--crm-muted)]">{timeRange(it.startTime, it.endTime)}</span>
                        <span className="min-w-0 flex-1"><span className={`block truncate text-[14px] font-semibold ${it.done ? "text-[var(--crm-muted)] line-through" : "text-[var(--crm-ink)]"}`}>{it.clientName || it.title}</span><span className="block truncate text-[12px] text-[var(--crm-muted)]">{it.clientName ? it.title : ""}{it.address ? ` · ${it.address}` : ""}</span></span>
                        {it.late && <Pill tone="red">Late</Pill>}{it.type === "assessment" && <Pill tone="blue">Assessment</Pill>}{it.kind === "task" && <Pill tone="amber">Task</Pill>}
                        <span className="flex -space-x-1.5">{it.assignees.map((a) => <Avatar key={a} m={memberOf(a)} />)}</span>
                      </button>
                    ))}
                  </div>); })}
                {mode === "list" && !items.length && <div className="p-8 text-center text-[var(--crm-muted)]">Nothing in the next 30 days.</div>}
              </Card>
            ) : (
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <div className="grid min-w-[760px] grid-cols-7 border-l border-t border-slate-200">
                  {(weekStartDay() === 1 ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] : ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]).map((d) => <div key={d} className="border-b border-r border-slate-200 bg-slate-50 px-2 py-1.5 text-[12px] font-bold uppercase text-[var(--crm-muted)]">{d}</div>)}
                  {days.map((d) => (
                    <DayCell key={d} d={d} tall={mode === "week"}>
                      <div className="mb-1 flex items-center justify-between"><span className={`text-[12px] font-bold ${d === boot!.today ? "flex h-6 w-6 items-center justify-center rounded-full bg-[#112E5B] text-white" : "text-[var(--crm-text)]"}`}>{Number(d.slice(8))}</span>{items.filter((i) => i.date === d).length > 0 && <span className="text-[11.5px] text-[var(--crm-muted)]">{items.filter((i) => i.date === d).length} {items.filter((i) => i.date === d).length === 1 ? "visit" : "visits"}</span>}</div>
                      <div className="space-y-1">
                        {items.filter((i) => i.date === d).slice(0, mode === "month" ? 4 : 50).map((it) => <Chip key={it.id} it={it} compact={mode === "month"} />)}
                        {mode === "month" && items.filter((i) => i.date === d).length > 4 && <button onClick={() => { setDate(d); setMode("day"); }} className="text-[11.5px] font-semibold text-[var(--crm-muted)]">+{items.filter((i) => i.date === d).length - 4} more</button>}
                      </div>
                    </DayCell>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div className="space-y-4">
            <Card title={`Unscheduled jobs (${data.unscheduled.length})`} pad={false}>
              {!data.unscheduled.length ? <div className="p-4 text-[13px] text-[var(--crm-muted)]">Every active job has a date.</div> : (
                <ul className="divide-y divide-slate-100">{data.unscheduled.map((j: any) => <li key={j.id}><Link href={`/crm/jobs/${j.id}`} className="block px-4 py-2 hover:bg-[#EEECE7]"><div className="text-[14px] font-semibold text-[var(--crm-ink)]">#{j.num} {j.clientName}</div><div className="text-[12px] text-[var(--crm-muted)]">{j.title}</div></Link></li>)}</ul>
              )}
            </Card>
            <Card title="Team">
              <ul className="space-y-1.5">{boot!.members.filter((m) => m.active).map((m) => <li key={m.id} className="flex items-center gap-2 text-[14px]"><Avatar m={m} size={20} />{m.name}<span className="ml-auto text-[12px] text-[var(--crm-muted)]">{items.filter((i) => i.assignees.includes(m.id)).length}</span></li>)}</ul>
            </Card>
          </div>
        </div>
      )}

      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? (open.type === "assessment" ? "Assessment" : open.kind === "task" ? "Task" : `Visit${open.jobNum ? ` · job #${open.jobNum}` : ""}`) : ""}
        footer={open && <>
          {open.type !== "assessment" && <Btn onClick={async () => { await run(() => doAct("visit.complete", { id: open.id, undo: open.done })); setOpen(null); reload(); }}>{open.done ? "Mark not done" : "Mark done"}</Btn>}
          {open.type === "assessment" && <Btn onClick={async () => { await run(() => doAct("request.completeAssessment", { id: open.id, undo: open.done })); setOpen(null); reload(); }}>{open.done ? "Mark not done" : "Mark done"}</Btn>}
          {open.jobId && <Btn href={`/crm/jobs/${open.jobId}`}>Open job</Btn>}
          {open.type === "assessment" && <Btn href={`/crm/requests/${open.id}`}>Open request</Btn>}
          {!open.jobId && open.type !== "assessment" && <Btn kind="danger" onClick={async () => { if (confirm("Delete this task?")) { await run(() => delRec("visits", open.id)); setOpen(null); reload(); } }}>Delete</Btn>}
          <Btn kind="primary" onClick={async () => { await run(() => doAct(open.type === "assessment" ? "assessment.move" : "visit.move", { id: open.id, date: open.date, startTime: open.startTime, endTime: open.endTime, assignees: open.assignees }), "Saved"); setOpen(null); reload(); }}>Save</Btn>
        </>}>
        {open && (
          <div className="space-y-3">
            <div>
              <div className="text-[16px] font-bold text-[var(--crm-ink)]">{open.clientName || open.title}</div>
              {open.clientName && <div className="text-[14px] text-[var(--crm-text)]">{open.title}</div>}
              {open.address && <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(open.address)}`} className="mt-1 flex items-center gap-1 text-[14px] text-[var(--crm-text)] hover:underline"><MapPin size={14} />{open.address}</a>}
              {open.instructions && <div className="mt-2 rounded-lg bg-slate-50 p-2 text-[13px] text-[var(--crm-text)]">{open.instructions}</div>}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Date"><Input type="date" value={open.date} onValue={(v) => setOpen({ ...open, date: v })} /></Field>
              <Field label="Start"><Input type="time" value={open.startTime ?? ""} onValue={(v) => setOpen({ ...open, startTime: v })} /></Field>
              <Field label="End"><Input type="time" value={open.endTime ?? ""} onValue={(v) => setOpen({ ...open, endTime: v })} /></Field>
            </div>
            <Field label="Team"><MembersPicker value={open.assignees} onChange={(v) => setOpen({ ...open, assignees: v })} /></Field>
          </div>
        )}
      </Modal>

      <Modal open={!!creating} onClose={() => setCreating(null)} title="New task or event"
        footer={<><Btn onClick={() => setCreating(null)}>Cancel</Btn><Btn kind="primary" onClick={async () => { const r = await run(() => saveRec("visits", creating), "Added to the schedule"); if (r) { setCreating(null); reload(); } }}>Save</Btn></>}>
        {creating && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="What" className="sm:col-span-3"><Input value={creating.title} onValue={(v) => setCreating({ ...creating, title: v })} placeholder="e.g. Pick up materials" /></Field>
            <Field label="Kind"><Select value={creating.kind} onValue={(v) => setCreating({ ...creating, kind: v })} options={[{ id: "task", label: "Task" }, { id: "event", label: "Event" }]} /></Field>
            <Field label="Date"><Input type="date" value={creating.date} onValue={(v) => setCreating({ ...creating, date: v })} /></Field>
            <Field label="Start"><Input type="time" value={creating.startTime ?? ""} onValue={(v) => setCreating({ ...creating, startTime: v })} /></Field>
            <Field label="Team" className="sm:col-span-3"><MembersPicker value={creating.assignees} onChange={(v) => setCreating({ ...creating, assignees: v })} /></Field>
            <Field label="Notes" className="sm:col-span-3"><Textarea value={creating.instructions ?? ""} onValue={(v) => setCreating({ ...creating, instructions: v })} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
