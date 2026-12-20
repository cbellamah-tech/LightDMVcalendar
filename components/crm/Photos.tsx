"use client";

import { useEffect, useState } from "react";
import { Camera, Play } from "lucide-react";
import { Btn, call, Modal, run, toast } from "./ui";
import { CameraSheet, uploadFile, type Shot } from "./Camera";

/* Photos on a client, job or visit: the grid, the in-app camera, and a caption, phase and time on each. */

export const PHASE_LABEL: Record<string, string> = { before: "Before", during: "During", after: "After", takedown: "Takedown", issue: "Problem", other: "Other" };
const stamp = (iso: string) => new Date(iso).toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

export async function savePhotoShot(s: Shot, target: { clientId?: string; jobId?: string; visitId?: string; checkItemId?: string }) {
  const url = await uploadFile("/api/crm/photos", s.blob, s.type, target.jobId ? `jobs/${target.jobId}` : target.clientId ? `clients/${target.clientId}` : "misc");
  return call("/api/crm/photos", { json: { action: "add", url, kind: s.kind, caption: s.caption, phase: s.phase, takenAt: s.takenAt, lat: s.lat, lng: s.lng, ...target } });
}

export function PhotoGrid({ rows, onOpen, small }: { rows: any[]; onOpen: (p: any) => void; small?: boolean }) {
  if (!rows.length) return null;
  return (
    <div className={`grid gap-2 ${small ? "grid-cols-3 sm:grid-cols-4" : "grid-cols-2 sm:grid-cols-3 lg:grid-cols-4"}`}>
      {rows.map((p) => (
        <button key={p.id} onClick={() => onOpen(p)} className="group overflow-hidden rounded-lg border border-[var(--crm-line)] bg-white text-left hover:bg-[#EEECE7]">
          <div className="relative aspect-[4/3] bg-slate-100">
            {p.kind === "video" ? <><video src={p.url} muted playsInline preload="metadata" className="h-full w-full object-cover" /><Play size={28} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-white drop-shadow" /></> : <img src={p.thumb || p.url} alt={p.caption || ""} loading="lazy" className="h-full w-full object-cover" />}
            <span className="absolute left-1.5 top-1.5 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-bold text-white">{p.label || PHASE_LABEL[p.phase] || "Photo"}</span>
          </div>
          {!small && <div className="p-2"><div className="truncate text-[13px] font-semibold text-[var(--crm-ink)]">{p.caption || <span className="text-[var(--crm-muted)]">No caption</span>}</div><div className="truncate text-[11px] text-[var(--crm-muted)]">{p.takenAt ? stamp(p.takenAt) : p.year || ""}{p.by ? ` · ${p.by}` : ""}</div></div>}
        </button>
      ))}
    </div>
  );
}

export function PhotoViewer({ p, onClose, onChanged, canEdit = true }: { p: any | null; onClose: () => void; onChanged?: () => void; canEdit?: boolean }) {
  const [cap, setCap] = useState("");
  const [phase, setPhase] = useState("other");
  const [hide, setHide] = useState(false);
  useEffect(() => { if (p) { setCap(p.caption || ""); setPhase(p.phase || "other"); setHide(!!p.hideFromClient); } }, [p]);
  if (!p) return null;
  const own = !!p.id && !p.drive && canEdit;
  return (
    <Modal open onClose={onClose} wide title={p.caption || PHASE_LABEL[p.phase] || "Photo"} footer={<>
      {own && <Btn kind="danger" onClick={async () => { if (confirm("Delete this photo?") && (await run(() => call("/api/crm/photos", { json: { action: "delete", id: p.id } }), "Deleted"))) { onClose(); onChanged?.(); } }}>Delete</Btn>}
      <span className="flex-1" />
      <Btn onClick={onClose}>Close</Btn>
      {own && <Btn kind="primary" onClick={async () => { if (await run(() => call("/api/crm/photos", { json: { action: "edit", id: p.id, caption: cap, phase, hideFromClient: hide } }), "Saved")) { onClose(); onChanged?.(); } }}>Save</Btn>}
    </>}>
      <div className="space-y-3">
        {p.kind === "video" ? <video src={p.url} controls playsInline className="max-h-[60vh] w-full rounded-lg bg-black" /> : <img src={p.url} alt={p.caption || ""} className="max-h-[60vh] w-full rounded-lg bg-slate-100 object-contain" />}
        <div className="text-[13px] text-[var(--crm-muted)]">{p.takenAt ? stamp(p.takenAt) : p.year ? `${p.year} season` : ""}{p.by ? ` · taken by ${p.by}` : ""}{p.fromClient ? " · sent by the client" : ""}{p.lat ? <> · <a className="crm-link" target="_blank" rel="noreferrer" href={`https://www.google.com/maps?q=${p.lat},${p.lng}`}>where it was taken</a></> : null}{p.clientName ? ` · ${p.clientName}` : ""}{p.jobNum ? ` · job #${p.jobNum}` : ""}</div>
        {own && (
          <>
            <input value={cap} onChange={(e) => setCap(e.target.value)} placeholder="What does this show?" aria-label="Caption" className="h-12 w-full rounded-lg border border-[#CFD3DA] px-3 text-[14px]" />
            <div className="flex flex-wrap gap-2">{Object.entries(PHASE_LABEL).map(([id, l]) => <button key={id} onClick={() => setPhase(id)} className={`rounded-full border px-3 py-1 text-[13px] font-semibold ${phase === id ? "border-[#112E5B] bg-[#E6ECF6]" : "border-[#CFD3DA]"}`}>{l}</button>)}</div>
            <label className="flex items-center gap-2 text-[14px]"><input type="checkbox" checked={hide} onChange={(e) => setHide(e.target.checked)} /> Office only (hide from the client&apos;s portal)</label>
          </>
        )}
        {p.drive && <a className="crm-link text-[14px]" href={p.url} target="_blank" rel="noreferrer">Open full size</a>}
      </div>
    </Modal>
  );
}

/** A photos card for a client or job page. extra: photos from elsewhere (last seasons' takedown photos in Drive). */
export function PhotosPanel({ target, title = "Photos", extra = [], markupTitle, defaultPhase }: { target: { clientId?: string; jobId?: string; visitId?: string }; title?: string; extra?: any[]; markupTitle?: string; defaultPhase?: string }) {
  const [rows, setRows] = useState<any[] | null>(null);
  const [cam, setCam] = useState(false);
  const [open, setOpen] = useState<any>(null);
  const q = new URLSearchParams(Object.entries(target).filter(([, v]) => v) as [string, string][]).toString();
  const load = () => call<any[]>(`/api/crm/photos?${q}`).then(setRows).catch(() => setRows([]));
  useEffect(() => { load(); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const all = [...(rows ?? []), ...extra];
  return (
    <div className="rounded-lg border border-[var(--crm-line)] bg-white p-4">
      <div className="mb-3 flex items-center justify-between gap-2"><h2 className="text-[20px] font-bold">{title}{all.length ? <span className="ml-2 text-[14px] font-normal text-[var(--crm-muted)]">{all.length}</span> : null}</h2><Btn small onClick={() => setCam(true)}><Camera size={14} /> Take Photos</Btn></div>
      {all.length ? <PhotoGrid rows={all} onOpen={setOpen} /> : <div className="rounded-lg border border-dashed border-[#CFD3DA] p-6 text-center text-[14px] text-[var(--crm-muted)]">No photos yet. Crews add them from the job in the app&apos;s camera.</div>}
      <CameraSheet open={cam} onClose={() => { setCam(false); load(); }} title={title} markupTitle={markupTitle} defaultPhase={defaultPhase} onShot={async (s) => { await savePhotoShot(s, target); toast("Photo saved"); }} />
      <PhotoViewer p={open} onClose={() => setOpen(null)} onChanged={load} />
    </div>
  );
}
