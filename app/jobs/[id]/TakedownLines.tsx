"use client";

import { useEffect, useState } from "react";
import { Check, Minus, Plus, Undo2 } from "lucide-react";
import { api, NAVY } from "@/components/ui";

/* The takedown pick list for the crew: every piece of the install (job + invoice) with its count and its design
   picture. Tap a line when it's down and packed (or count trees and wreaths one by one). Customer-owned pieces
   are listed apart: take them down and leave them at the house, or don't touch them at all. */

type Line = { key: string; name: string; description?: string; qty: number; cat: string; action: "take" | "leave" | "stays"; images: string[]; designCount?: number; why?: string; from: string };
type Past = { fileId: string; year: number; sure: boolean; thumb: string; kind: "takedown" | "install"; how?: "bin" | "name" | "gps" };
type Stop = { lines: Line[]; c: { trees: number; wreaths: number }; bin?: string; title: string; past?: Past[]; pastCount?: { trees: number; wreaths: number; year: number; differs: boolean } };

export default function TakedownLines({ jobId, onView, onChange, onShown }: { jobId: string; onView: (u: string) => void; onChange?: (allDone: boolean) => void; onShown?: (shown: boolean) => void }) {
  const [stop, setStop] = useState<Stop | null | undefined>(undefined);
  const [picked, setPicked] = useState<Record<string, number>>({});
  const [err, setErr] = useState("");
  useEffect(() => {
    api<{ stop: Stop | null; picked: Record<string, number> }>(`/api/jobs/${jobId}/takedown`).then((r) => { setStop(r.stop); setPicked(r.picked); }).catch(() => setStop(null));
  }, [jobId]);
  const need = stop?.lines.filter((l) => l.action !== "stays") ?? [];
  const allDone = need.length > 0 && need.every((l) => (picked[l.key] ?? 0) >= l.qty);
  useEffect(() => { if (stop) onChange?.(allDone || !need.length); }, [allDone, stop, need.length, onChange]);
  useEffect(() => { if (stop !== undefined) onShown?.(!!stop?.lines.length); }, [stop, onShown]);
  if (stop === undefined) return null;
  if (!stop || !stop.lines.length) return null;

  async function set(key: string | null, n?: number) {
    setErr("");
    const prev = picked;
    if (key) setPicked({ ...picked, [key]: n! });
    try {
      const r = await api<{ picked: Record<string, number> }>(`/api/jobs/${jobId}/takedown`, { method: "POST", json: key ? { key, n } : { all: true } });
      setPicked(r.picked);
    } catch (e: any) { setPicked(prev); setErr(e.message); }
  }

  const take = stop.lines.filter((l) => l.action === "take"), leave = stop.lines.filter((l) => l.action === "leave"), stays = stop.lines.filter((l) => l.action === "stays");
  const doneN = need.filter((l) => (picked[l.key] ?? 0) >= l.qty).length;
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3">
      {(stop as { partial?: boolean }).partial && <div className="rounded-lg bg-amber-50 p-2 text-sm font-semibold text-amber-900">Only part of this install went up. Take down what&apos;s there and tick it off. Tick anything that was never put up too.</div>}
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="font-bold" style={{ color: NAVY }}>What comes down</h2>
          <div className="text-xs text-slate-500">{stop.c.trees ? `${stop.c.trees} tree${stop.c.trees === 1 ? "" : "s"} · ` : ""}{stop.c.wreaths ? `${stop.c.wreaths} wreath${stop.c.wreaths === 1 ? "" : "s"} · ` : ""}{doneN}/{need.length} lines done</div>
        </div>
        {!allDone && need.length > 1 && <button onClick={() => set(null)} className="h-9 rounded-lg border border-slate-300 px-3 text-sm font-semibold">All down</button>}
      </div>
      <LastTakedown past={(stop.past ?? []).filter((p) => p.kind === "takedown")} count={stop.pastCount} onView={onView} />
      <Group title="Take down, bring back" lines={take} picked={picked} onSet={set} onView={onView} />
      {leave.length > 0 && <Group title="Customer owns these: take down, leave at the house" lines={leave} picked={picked} onSet={set} onView={onView} amber />}
      {stays.length > 0 && (
        <div className="rounded-lg bg-slate-50 p-2">
          <div className="mb-1 flex items-center gap-1 text-xs font-bold uppercase text-slate-500"><Undo2 size={12} /> Don&apos;t touch: stays up</div>
          {stays.map((l) => <div key={l.key} className="text-sm text-slate-700">{l.qty}× {l.name}{l.why ? <span className="block text-xs text-slate-500">{l.why}</span> : null}</div>)}
        </div>
      )}
      {err && <div className="text-sm text-red-600">{err}</div>}
    </div>
  );
}

/** Last seasons' takedown photos of this house from Drive (bin number, name, or taken at this address), newest first. */
function LastTakedown({ past, count, onView }: { past: Past[]; count?: Stop["pastCount"]; onView: (u: string) => void }) {
  if (!past.length) return <div className="text-xs font-bold uppercase text-slate-400">No takedown photo from past years</div>;
  return (
    <div>
      <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Last takedown photos ({past.length})</div>
      {count && <p className={`mb-1 text-xs font-semibold ${count.differs ? "text-amber-800" : "text-emerald-700"}`}>{count.year || "Last"} photo shows {count.trees} tree{count.trees === 1 ? "" : "s"} and {count.wreaths} wreath{count.wreaths === 1 ? "" : "s"}{count.differs ? ": different from this year, check what's up." : ", same as this year."}</p>}
      <div className="flex gap-2 overflow-x-auto pb-1">
        {past.map((p) => (
          <button key={p.fileId} onClick={() => onView(p.thumb)} className="w-32 shrink-0 text-left">
            <img src={p.thumb} alt="" loading="lazy" className="h-32 w-32 rounded-lg bg-slate-100 object-cover" onError={(e) => { (e.target as HTMLImageElement).style.visibility = "hidden"; }} />
            <div className="truncate text-[11px] text-slate-500">{p.year || ""}{p.how === "gps" ? " · taken here" : !p.sure ? " · name match" : ""}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function Group({ title, lines, picked, onSet, onView, amber }: { title: string; lines: Line[]; picked: Record<string, number>; onSet: (k: string, n: number) => void; onView: (u: string) => void; amber?: boolean }) {
  if (!lines.length) return null;
  return (
    <div className="space-y-1.5">
      <div className={`text-xs font-bold uppercase tracking-wide ${amber ? "text-amber-700" : "text-slate-500"}`}>{title}</div>
      {lines.map((l) => {
        const n = picked[l.key] ?? 0, ok = n >= l.qty, counted = l.qty > 1 && (l.cat === "tree" || l.cat === "wreath" || l.cat === "pillar" || l.cat === "bushes");
        return (
          <div key={l.key} className={`flex items-center gap-2 rounded-lg border p-2 ${ok ? "border-green-300 bg-green-50/60" : amber ? "border-amber-200" : "border-slate-200"}`}>
            {l.images[0] && <img src={l.images[0]} alt="" onClick={() => onView(l.images[0])} className="h-14 w-20 shrink-0 cursor-pointer rounded-md border border-slate-200 object-cover" />}
            <div className="min-w-0 flex-1">
              <div className={`text-sm font-semibold ${ok ? "text-slate-500" : "text-slate-900"}`}><span className="font-black">{l.qty}×</span> {l.name}</div>
              {l.designCount != null && l.designCount !== l.qty && <div className="text-xs font-semibold text-amber-800">The design shows {l.designCount}. Count what&apos;s up.</div>}
              {l.from === "invoice" && <div className="text-xs text-sky-700">Added on the invoice</div>}
              {l.why && <div className="text-xs text-amber-800">{l.why}</div>}
            </div>
            {counted ? (
              <div className="flex shrink-0 items-center gap-1">
                <button aria-label="One less" onClick={() => onSet(l.key, Math.max(0, n - 1))} className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300"><Minus size={16} /></button>
                <span className={`w-12 text-center text-sm font-black ${ok ? "text-green-700" : ""}`}>{n}/{l.qty}</span>
                <button aria-label="One more down" onClick={() => onSet(l.key, n + 1)} className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#112E5B] text-white"><Plus size={16} /></button>
              </div>
            ) : (
              <button aria-label={ok ? "Not down yet" : "Down and packed"} onClick={() => onSet(l.key, ok ? 0 : l.qty)}
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 ${ok ? "border-green-600 bg-green-600 text-white" : "border-slate-300"}`}>{ok && <Check size={22} />}</button>
            )}
          </div>
        );
      })}
    </div>
  );
}
