"use client";

import { useEffect, useState } from "react";
import { Camera, CheckCircle2, Circle, MapPin, Phone } from "lucide-react";
import { CameraSheet } from "@/components/crm/Camera";
import { savePhotoShot } from "@/components/crm/Photos";
import { Btn, call, Card, hours, Loading, PageHead, Pill, run, Select, timeRange, Toggle, useBoot, Input } from "@/components/crm/ui";

/* My work: what a crew member needs on a phone. Today's and this week's visits, directions, the checklist, mark done, and a time clock. */
export default function MyWork() {
  const { boot } = useBoot();
  const [member, setMember] = useState(boot?.me.memberId || "");
  const [d, setD] = useState<any>(null);
  const [now, setNow] = useState(Date.now());
  const [pos, setPos] = useState<{ lat: number; lng: number } | null>(null);
  const [cam, setCam] = useState<any>(null);
  useEffect(() => { const w = navigator.geolocation?.watchPosition((p) => setPos({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { enableHighAccuracy: true, maximumAge: 20000 }); return () => { if (w != null) navigator.geolocation.clearWatch(w); }; }, []);
  const load = async () => setD(await call(`/api/crm/work${member ? `?member=${member}` : ""}`));
  useEffect(() => { load().catch(() => {}); }, [member]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);
  if (!d) return <Loading />;
  const post = (body: any, ok?: string) => run(() => call("/api/crm/work", { json: { memberId: member || undefined, ...body } }), ok).then(load);
  const days = [...new Set(d.visits.map((v: any) => v.date))] as string[];
  const here = pos && d.visits.find((v: any) => v.date === boot?.today && !v.completedAt && v.lat && meters(pos, v) < 150);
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
          {here && (
            <div className="mb-5 rounded-xl border-2 border-emerald-500 bg-emerald-50 p-4">
              <div className="text-[13px] font-bold uppercase text-emerald-800">You&apos;re at</div>
              <div className="text-[18px] font-extrabold text-[var(--crm-ink)]">{here.bin ? `Bin ${here.bin} · ` : ""}{here.clientName}</div>
              <div className="mb-3 text-[14px] text-[var(--crm-text)]">{here.title}</div>
              <div className="flex flex-wrap gap-2">
                <Btn kind="primary" onClick={() => setCam(here)}><Camera size={16} /> {here.takedown ? "Takedown photos" : "Take photos"}</Btn>
                {!d.running && <Btn onClick={() => post({ action: "clockIn", jobId: here.jobId, visitId: here.id }, "Clocked in on this job")}>Clock in here</Btn>}
              </div>
            </div>
          )}
          {!d.visits.length && <Card><p className="text-center text-[14px] text-[var(--crm-muted)]">No visits this week.</p></Card>}
          {days.map((day) => (
            <div key={day} className="mb-5">
              <div className={`mb-2 text-[14px] font-bold ${day === boot?.today ? "crm-accent-text" : "text-[var(--crm-muted)]"}`}>{day === boot?.today ? "Today" : new Date(day + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long", month: "short", day: "numeric" })}</div>
              <div className="space-y-3">
                {d.visits.filter((v: any) => v.date === day).map((v: any) => <VisitCard key={v.id} v={v} post={post} running={d.running} onCamera={() => setCam(v)} />)}
              </div>
            </div>
          ))}
        </>
      )}
      <CameraSheet open={!!cam} onClose={() => { setCam(null); load(); }} title={cam ? `${cam.bin ? `Bin ${cam.bin} · ` : ""}${cam.clientName}` : ""} defaultPhase={cam?.takedown ? "takedown" : "during"} markupTitle={cam ? [cam.bin, cam.lastName || String(cam.clientName || "").split(" ").pop()].filter(Boolean).join("-") : ""}
        onShot={async (s) => { await savePhotoShot(s, { visitId: cam.id, jobId: cam.jobId }); }} />
    </div>
  );
}

const meters = (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => { const R = 6371000, r = Math.PI / 180; const x = (b.lng - a.lng) * r * Math.cos(((a.lat + b.lat) / 2) * r), y = (b.lat - a.lat) * r; return Math.sqrt(x * x + y * y) * R; };

function VisitCard({ v, post, running, onCamera }: { v: any; post: (b: any, ok?: string) => Promise<any>; running: any; onCamera: () => void }) {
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
        <Btn small onClick={onCamera}><Camera size={14} /> Photos</Btn>
        <Btn small kind="ghost" onClick={() => setOpen((o) => !o)}>{open ? "Less" : "Details"}</Btn>
      </div>
      {open && (
        <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 text-[14px]">
          {v.address && <div className="text-[var(--crm-text)]">{v.address}</div>}
          {v.instructions && <div className="rounded-lg bg-amber-50 p-2 text-[var(--crm-ink)]">{v.instructions}</div>}
          {v.takedown?.lines?.length > 0 && <TakedownList v={v} post={post} />}
          {v.items.length > 0 && !v.takedown?.lines?.length && <ul className="space-y-1">{v.items.map((l: any, i: number) => <li key={i}><b>{l.qty} × {l.name}</b>{l.unitPrice != null && <span className="ml-1 text-[var(--crm-muted)]">${(l.qty * l.unitPrice).toFixed(2)}</span>}{l.description && <div className="whitespace-pre-line text-[12px] text-[var(--crm-muted)]">{l.description}</div>}</li>)}</ul>}
          {v.checklist.length > 0 && <div className="space-y-1">{v.checklistName && <div className="text-[13px] font-bold uppercase text-[var(--crm-muted)]">{v.checklistName}</div>}{v.checklist.map((c: any) => <div key={c.id} className="flex items-center gap-2"><Toggle checked={!!c.done} onChange={(on) => post({ action: "check", visitId: v.id, itemId: c.id, done: on })} label={<span>{c.text}{c.required && <span className="ml-1 text-[#D24232]">*</span>}{c.photo && <span className="ml-1 text-[12px] text-[var(--crm-muted)]">(photo{c.photoIds?.length ? ` ✓ ${c.photoIds.length}` : ""})</span>}</span>} /></div>)}</div>}
          <div className="flex gap-2"><Input placeholder="Note for the office" value={note} onValue={setNote} /><Btn onClick={async () => { if (note.trim()) { await post({ action: "note", visitId: v.id, text: note }, "Note sent"); setNote(""); } }}>Send</Btn></div>
        </div>
      )}
    </div>
  );
}


function TakedownList({ v, post }: { v: any; post: (b: any, ok?: string) => Promise<any> }) {
  const t = v.takedown;
  const picked = new Set<string>(t.picked);
  const ours = t.lines.filter((l: any) => l.owner === "ours"), theirs = t.lines.filter((l: any) => l.owner === "customer");
  const row = (l: any) => <div key={l.id}><Toggle checked={picked.has(l.id)} onChange={(on) => post({ action: "pickup", visitId: v.id, lineId: l.id, done: on })} label={<span><b>{l.qty} × {l.name}</b>{l.description && <span className="block whitespace-pre-line text-[12px] text-[var(--crm-muted)]">{l.description}</span>}</span>} /></div>;
  return (
    <div className="space-y-3 rounded-lg border border-[var(--crm-line)] p-3">
      <div><div className="text-[15px] font-bold text-[var(--crm-ink)]">What we put up</div><div className="text-[12px] text-[var(--crm-muted)]">From {t.source}. Tick each one as it&apos;s accounted for. {picked.size} of {t.lines.length} done.</div></div>
      {ours.length > 0 && <div className="space-y-1.5"><div className="text-[13px] font-bold uppercase text-emerald-800">Bring back ({ours.length})</div>{ours.map(row)}</div>}
      {theirs.length > 0 && <div className="space-y-1.5"><div className="text-[13px] font-bold uppercase text-[#D24232]">Leave at the house: the client owns these ({theirs.length})</div>{theirs.map(row)}</div>}
    </div>
  );
}
