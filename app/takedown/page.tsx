"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Camera, CheckCircle2, ChevronDown, ClipboardCheck, Loader2, MapPin, Package, Route, Undo2 } from "lucide-react";
import { api } from "@/components/ui";

/* Takedown: everything about this season's takedowns on one page, made for a phone. Each stop shows its day, crew,
   bin, what to bring back and what to leave at the house, checklist progress and photos, with one tap to the crew
   checklist, the CRM job and the route planner. Below: installs that still have no takedown booked. */

type Gear = { qty: number; name: string; description?: string; owner: "ours" | "customer"; guessed: boolean };
type Row = {
  id: string; start: string; client: string; address: string; title: string; crew: string; sample: boolean; done: boolean; doneInJobber: boolean;
  progress: { done: number; total: number; requiredLeft: string[] }; started: boolean; photos: number; lastSeasonPhotos: number; bins: string[];
  bringBack: Gear[]; leave: Gear[]; crmJobId?: string;
};
type Unbooked = { id: string; client: string; address: string; installed: string; bins: string[] };
type Data = { rows: Row[]; total: number; done: number; unbooked: Unbooked[] };

const TZ = "America/New_York";
const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA", { timeZone: TZ });
const dayName = (iso: string) => new Date(iso).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: TZ });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: TZ });
const maps = (a: string) => `https://maps.apple.com/?q=${encodeURIComponent(a)}`;
type Tab = "todo" | "done" | "all" | "unbooked";

export default function TakedownPage() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>("todo");
  const [crew, setCrew] = useState("all");
  useEffect(() => { api<Data>("/api/takedown").then(setD).catch((e) => setErr(e.message)); }, []);

  const crews = useMemo(() => [...new Set((d?.rows ?? []).map((r) => r.crew).filter(Boolean))].sort(), [d]);
  const shown = useMemo(() => (d?.rows ?? []).filter((r) => (tab === "all" || (tab === "done" ? r.done : !r.done)) && (crew === "all" || r.crew === crew)), [d, tab, crew]);
  const byDay = useMemo(() => {
    const m = new Map<string, Row[]>();
    for (const r of shown) { const k = dayKey(r.start); m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()];
  }, [shown]);
  const today = dayKey(new Date().toISOString());

  if (err) return <div className="p-4 text-sm text-red-700">{err}</div>;
  if (!d) return <div className="flex items-center gap-2 p-6 text-slate-500"><Loader2 className="animate-spin" size={18} /> Loading takedowns…</div>;
  const left = d.total - d.done;

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-3 pb-24 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-[#112E5B]">Takedown</h1>
          <p className="text-sm text-slate-600">{d.total ? `${d.done} of ${d.total} done · ${left} to go` : "No takedowns booked yet"}{d.unbooked.length ? ` · ${d.unbooked.length} installs not booked` : ""}</p>
        </div>
        <Link href="/crm/schedule/routes" className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#112E5B] px-4 text-sm font-bold text-white"><Route size={18} /> Plan takedown routes</Link>
      </div>

      {d.total > 0 && (
        <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-emerald-500" style={{ width: `${Math.round((d.done / d.total) * 100)}%` }} /></div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {([["todo", `To do ${left}`], ["done", `Done ${d.done}`], ["all", `All ${d.total}`], ["unbooked", `Not booked ${d.unbooked.length}`]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${tab === k ? "bg-[#112E5B] text-white" : "border border-slate-300 bg-white text-slate-700"}`}>{l}</button>
        ))}
        {tab !== "unbooked" && crews.length > 1 && (
          <select value={crew} onChange={(e) => setCrew(e.target.value)} className="h-10 shrink-0 rounded-full border border-slate-300 bg-white px-3 text-sm font-semibold">
            <option value="all">All crews</option>{crews.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        )}
      </div>

      {tab === "unbooked" ? (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">Installed this season, with no takedown visit yet. Book them in Jobber or plan them in the route planner.</p>
          {!d.unbooked.length && <Empty text="Every install this season has a takedown booked." />}
          {d.unbooked.map((u) => (
            <div key={u.id} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3">
              <div className="min-w-0">
                <div className="font-bold text-slate-900">{u.client}</div>
                <a href={maps(u.address)} className="block truncate text-sm text-slate-600">{u.address}</a>
                <div className="text-xs text-slate-500">Installed {dayName(u.installed)}</div>
              </div>
              {u.bins.length > 0 && <Bins bins={u.bins} />}
            </div>
          ))}
        </div>
      ) : (
        <>
          {!shown.length && <Empty text={tab === "done" ? "No takedowns finished yet." : "Nothing left here."} />}
          {byDay.map(([k, rows]) => (
            <section key={k} className="space-y-2">
              <h2 className={`sticky top-0 z-10 -mx-1 bg-[var(--bg,#f8fafc)] px-1 py-1 text-sm font-bold ${k === today ? "text-emerald-700" : "text-slate-700"}`}>
                {k === today ? "Today · " : ""}{dayName(rows[0].start)} <span className="font-normal text-slate-500">· {rows.length} stop{rows.length === 1 ? "" : "s"}</span>
              </h2>
              {rows.map((r) => <Stop key={r.id} r={r} />)}
            </section>
          ))}
        </>
      )}
    </div>
  );
}

function Stop({ r }: { r: Row }) {
  const [open, setOpen] = useState(false);
  const pct = r.progress.total ? Math.round((r.progress.done / r.progress.total) * 100) : 0;
  return (
    <div className={`rounded-xl border bg-white ${r.done ? "border-emerald-200" : "border-slate-200"}`}>
      <div className="p-3">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-bold text-slate-900">{r.done && <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />}<span className="truncate">{r.client}</span></div>
            <a href={maps(r.address)} className="flex items-center gap-1 truncate text-sm text-slate-600"><MapPin size={13} className="shrink-0" />{r.address || "No address"}</a>
            <div className="text-xs text-slate-500">{time(r.start)}{r.crew ? ` · ${r.crew}` : ""}{r.doneInJobber ? " · Done in Jobber" : ""}{r.sample ? " · sample" : ""}</div>
          </div>
          {r.bins.length > 0 && <Bins bins={r.bins} />}
        </div>
        <div className="mt-2 flex items-center gap-2 text-xs text-slate-600">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${r.done ? "bg-emerald-500" : "bg-amber-500"}`} style={{ width: `${r.done ? 100 : pct}%` }} /></div>
          <span>{r.progress.done}/{r.progress.total} checklist</span>
          <span className="flex items-center gap-0.5"><Camera size={12} />{r.photos}</span>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link href={`/jobs/${r.id}`} className="flex h-11 items-center justify-center gap-1.5 rounded-lg bg-[#112E5B] text-sm font-bold text-white"><ClipboardCheck size={16} /> Checklist + photos</Link>
          <button onClick={() => setOpen((o) => !o)} className="flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-300 text-sm font-semibold text-slate-800">
            <Package size={16} /> What to pick up <ChevronDown size={14} className={`transition ${open ? "rotate-180" : ""}`} />
          </button>
        </div>
      </div>
      {open && (
        <div className="space-y-3 border-t border-slate-100 p-3 text-sm">
          <List title={`Bring back (${r.bringBack.length})`} items={r.bringBack} empty="No line items cached yet. Open the checklist once to pull them from Jobber." />
          {r.leave.length > 0 && <List title={`Leave at the house (${r.leave.length})`} items={r.leave} leave />}
          <div className="flex flex-wrap gap-3 text-sm">
            {r.lastSeasonPhotos > 0 && <Link href={`/jobs/${r.id}`} className="font-semibold text-[#112E5B] underline">Last season&apos;s takedown photos ({r.lastSeasonPhotos})</Link>}
            {r.crmJobId && <Link href={`/crm/jobs/${r.crmJobId}`} className="font-semibold text-[#112E5B] underline">Open in CRM</Link>}
          </div>
        </div>
      )}
    </div>
  );
}

function List({ title, items, empty, leave }: { title: string; items: Gear[]; empty?: string; leave?: boolean }) {
  return (
    <div>
      <div className={`mb-1 flex items-center gap-1 text-xs font-bold uppercase tracking-wide ${leave ? "text-amber-700" : "text-slate-500"}`}>{leave && <Undo2 size={12} />}{title}</div>
      {!items.length && empty && <p className="text-slate-500">{empty}</p>}
      <ul className="space-y-1">
        {items.map((g, i) => (
          <li key={i} className="flex gap-2"><span className="w-8 shrink-0 text-right font-bold text-slate-800">{g.qty}×</span><span className="text-slate-800">{g.name}{g.description ? <span className="block text-xs text-slate-500">{g.description}</span> : null}</span></li>
        ))}
      </ul>
    </div>
  );
}

const Bins = ({ bins }: { bins: string[] }) => (
  <div className="flex shrink-0 flex-wrap justify-end gap-1">{bins.slice(0, 3).map((b) => <span key={b} className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">Bin {b}</span>)}</div>
);
const Empty = ({ text }: { text: string }) => <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">{text}</div>;
