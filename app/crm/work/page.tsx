"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, Circle, MapPin, Phone } from "lucide-react";
import { Btn, call, Card, hours, Loading, PageHead, Pill, run, Select, timeRange, Toggle, useBoot, Input } from "@/components/crm/ui";

/* My work: what a crew member needs on a phone. Today's and this week's visits, directions, the checklist, mark done, and a time clock. */
export default function MyWork() {
  const { boot } = useBoot();
  const [member, setMember] = useState(boot?.me.memberId || "");
  const [d, setD] = useState<any>(null);
  const [now, setNow] = useState(Date.now());
  const load = async () => setD(await call(`/api/crm/work${member ? `?member=${member}` : ""}`));
  useEffect(() => { load().catch(() => {}); }, [member]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  if (!d) return <Loading />;
  const post = (body: any, ok?: string) => run(() => call("/api/crm/work", { json: { memberId: member || undefined, ...body } }), ok).then(load);
  const days = [...new Set(d.visits.map((v: any) => v.date))] as string[];
  return (
    <div className="mx-auto max-w-2xl">
      <PageHead title="My work" sub={d.member ? d.member.name : undefined} />
      {boot?.me.office && (
        <div className="mb-4"><Select value={member} onValue={setMember} options={(d.members ?? []).map((m: any) => ({ id: m.id, label: m.name }))} placeholder="Pick a person" /></div>
      )}
      {!d.member ? (
        <Card><p className="text-[14px] text-[var(--crm-text)]">{boot?.me.office ? "Pick a person above, or link your own login under Settings > Team." : "Your login isn't on the team list yet. Ask the office to link it under Settings > Team."}</p></Card>
      ) : (
        <>
          <Card className="mb-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-[13px] font-semibold uppercase text-[var(--crm-muted)]">Time clock</div>
                {d.running ? <div className="text-[20px] font-extrabold text-emerald-700">On the clock · {hours(Math.round((now - Date.parse(d.running.start)) / 60000))}</div> : <div className="text-[20px] font-extrabold text-[var(--crm-ink)]">Off the clock</div>}
                <div className="text-[12px] text-[var(--crm-muted)]">This week: {hours(d.weekMinutes)}</div>
              </div>
              {d.running ? <Btn kind="danger" onClick={() => post({ action: "clockOut" }, "Clocked out")}>Clock out</Btn> : <Btn kind="primary" onClick={() => post({ action: "clockIn" }, "Clocked in")}>Clock in</Btn>}
            </div>
          </Card>
          {!d.visits.length && <Card><p className="text-center text-[14px] text-[var(--crm-muted)]">No visits this week.</p></Card>}
          {days.map((day) => (
            <div key={day} className="mb-5">
              <div className={`mb-2 text-[14px] font-bold ${day === boot?.today ? "crm-accent-text" : "text-[var(--crm-muted)]"}`}>{day === boot?.today ? "Today" : new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" })}</div>
              <div className="space-y-3">
                {d.visits.filter((v: any) => v.date === day).map((v: any) => <VisitCard key={v.id} v={v} post={post} running={d.running} />)}
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}

function VisitCard({ v, post, running }: { v: any; post: (b: any, ok?: string) => Promise<any>; running: any }) {
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(false);
  return (
    <div className={`rounded-xl border bg-white p-4 ${v.completedAt ? "border-emerald-200" : "border-slate-200"}`}>
      <div className="flex items-start gap-3">
        <button onClick={() => post({ action: "complete", visitId: v.id, undo: !!v.completedAt }, v.completedAt ? undefined : "Marked done")}>{v.completedAt ? <CheckCircle2 size={26} className="text-emerald-600" /> : <Circle size={26} className="text-slate-300" />}</button>
        <div className="min-w-0 flex-1" onClick={() => setOpen((o) => !o)}>
          <div className="text-[15px] font-bold text-[var(--crm-ink)]">{v.clientName}</div>
          <div className="text-[14px] text-[var(--crm-text)]">{timeRange(v.startTime, v.endTime)} · {v.title}{v.jobNum ? ` · job #${v.jobNum}` : ""}</div>
          {v.date < new Date().toISOString().slice(0, 10) && !v.completedAt && <Pill tone="red">Late</Pill>}
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {v.address && <a target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(v.address)}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-[13px] font-semibold text-[var(--crm-text)]"><MapPin size={14} />Directions</a>}
        {v.phone && <a href={`tel:${v.phone}`} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-[13px] font-semibold text-[var(--crm-text)]"><Phone size={14} />Call</a>}
        {!running && !v.completedAt && <Btn small onClick={() => post({ action: "clockIn", jobId: v.jobId, visitId: v.id }, "Clocked in on this job")}>Clock in here</Btn>}
        <Btn small kind="ghost" onClick={() => setOpen((o) => !o)}>{open ? "Less" : "Details"}</Btn>
      </div>
      {open && (
        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 text-[14px]">
          {v.address && <div className="text-[var(--crm-text)]">{v.address}</div>}
          {v.instructions && <div className="rounded-lg bg-amber-50 p-2 text-[var(--crm-ink)]">{v.instructions}</div>}
          {v.items.length > 0 && <ul className="space-y-1">{v.items.map((l: any, i: number) => <li key={i}><b>{l.qty} × {l.name}</b>{l.description && <div className="whitespace-pre-line text-[12px] text-[var(--crm-muted)]">{l.description}</div>}</li>)}</ul>}
          {v.checklist.length > 0 && <div className="space-y-1">{v.checklist.map((c: any) => <div key={c.id}><Toggle checked={!!c.done} onChange={(on) => post({ action: "check", visitId: v.id, itemId: c.id, done: on })} label={c.text} /></div>)}</div>}
          <div className="flex gap-2"><Input placeholder="Note for the office" value={note} onValue={setNote} /><Btn onClick={async () => { if (note.trim()) { await post({ action: "note", visitId: v.id, text: note }, "Note sent"); setNote(""); } }}>Send</Btn></div>
        </div>
      )}
    </div>
  );
}

