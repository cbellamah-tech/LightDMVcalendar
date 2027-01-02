"use client";

import { useEffect, useRef, useState } from "react";
import { Plug, X } from "lucide-react";
import PhotoButton from "@/components/PhotoButton";
import { api, NAVY } from "@/components/ui";

/* "For next year" on a takedown: an outlet photo, where the outlet is, and three small optional notes. Saved to the
   house, so next season's install crew sees it. On any other job it shows read-only when there is something saved. */
type Notes = { outlet?: string; outletPhotos: string[]; power?: string; access?: string; notes?: string; at?: number; by?: string };
const SMALL: [keyof Notes, string, string][] = [
  ["power", "Timer and power setup", "Timer in the garage, one extension cord to the porch"],
  ["access", "Access", "Gate code, dog, parking, where the ladder goes"],
  ["notes", "Damage or customer notes", "Cracked gutter on the left, customer wants more trees next year"],
];

export default function NextYear({ jobId, edit, onView }: { jobId: string; edit: boolean; onView: (u: string) => void }) {
  const [n, setN] = useState<Notes | null | undefined>(undefined);
  const [draft, setDraft] = useState<Partial<Notes>>({});
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => { api<{ notes: Notes | null }>(`/api/jobs/${jobId}/house`).then((r) => setN(r.notes)).catch(() => setN(null)); }, [jobId]);
  if (n === undefined) return null;
  const v = { outletPhotos: [], ...(n ?? {}), ...draft } as Notes;

  const save = async (body: Record<string, unknown>) => {
    try { const r = await api<{ notes: Notes }>(`/api/jobs/${jobId}/house`, { method: "POST", json: body }); setN(r.notes); setMsg("Saved"); }
    catch (e: any) { setMsg(e.message); }
  };
  const type = (k: keyof Notes, val: string) => {
    setDraft((d) => ({ ...d, [k]: val })); setMsg("");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save({ [k]: val }), 800);
  };

  if (!edit) {
    if (!n || !(n.outlet || n.outletPhotos.length || n.power || n.access || n.notes)) return null;
    return (
      <div className="bg-amber-50 rounded-xl border border-amber-200 p-3 space-y-2">
        <div className="font-bold flex items-center gap-1.5" style={{ color: NAVY }}><Plug size={16} /> From last takedown</div>
        {n.outletPhotos.length > 0 && <div className="flex gap-2 flex-wrap">{n.outletPhotos.map((u) => <img key={u} src={u} alt="Outlet" onClick={() => onView(u)} className="w-20 h-20 object-cover rounded-md cursor-pointer" />)}</div>}
        {n.outlet && <p className="text-sm"><b>Outlet:</b> {n.outlet}</p>}
        {SMALL.map(([k, l]) => n[k] ? <p key={k} className="text-sm"><b>{l}:</b> {String(n[k])}</p> : null)}
      </div>
    );
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-3 space-y-2">
      <div className="flex items-center justify-between">
        <div className="font-bold flex items-center gap-1.5" style={{ color: NAVY }}><Plug size={16} /> For next year</div>
        {msg && <span className="text-xs text-slate-500">{msg}</span>}
      </div>
      <div className="flex gap-2 flex-wrap items-center">
        {v.outletPhotos.map((u) => (
          <div key={u} className="relative">
            <img src={u} alt="Outlet" onClick={() => onView(u)} className="w-16 h-16 object-cover rounded-md cursor-pointer" />
            <button onClick={() => save({ removePhoto: u })} aria-label="Remove photo" className="absolute -top-1.5 -right-1.5 bg-white rounded-full shadow p-0.5"><X size={12} /></button>
          </div>
        ))}
        <PhotoButton folder={`jobs/${jobId}/outlet`} label={v.outletPhotos.length ? "More" : "Photo of the outlet"} className="text-sm py-2" onUploaded={(urls) => save({ addPhotos: urls })} />
      </div>
      <label className="block text-sm font-semibold">Where on the house is the outlet?
        <input value={v.outlet ?? ""} onChange={(e) => type("outlet", e.target.value)} placeholder="Left side of the garage, behind the bush" className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" />
      </label>
      {SMALL.map(([k, l, ph]) => (
        <label key={k} className="block text-xs font-semibold text-slate-600">{l} <span className="font-normal text-slate-400">(optional)</span>
          <input value={String(v[k] ?? "")} onChange={(e) => type(k, e.target.value)} placeholder={ph} className="mt-0.5 w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-normal text-slate-900" />
        </label>
      ))}
      <p className="text-[11px] text-slate-400">Saved to this house. Next year's install crew sees it.</p>
    </div>
  );
}
