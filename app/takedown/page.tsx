"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Camera, CheckCircle2, ChevronDown, ClipboardCheck, Loader2, MapPin, MessageSquare, Route, Settings2, Sparkles, Undo2, Wand2, X } from "lucide-react";
import { api } from "@/components/ui";

/* Takedown, for the office: every holiday install this season becomes a takedown stop with its own checklist
   (each line of the install and invoice: what to bring back, what stays at the house), planned into routes for
   each crew lead. Permanent, bistro and service jobs never show up; "no takedown" jobs sit on their own list. */

type Line = { key: string; name: string; description?: string; qty: number; cat: string; owner: "ours" | "customer"; action: "take" | "leave" | "stays"; from: string; images: string[]; designCount?: number; why?: string };
type Counts = { trees: number; wreaths: number; lines: number; bringBack: number; leaveAtHouse: number; staysUp: number; designMismatch: string[] };
type Row = {
  id: string; jobberJobId?: string; jobNumber?: number; crmJobId?: string; client: string; last: string; address: string; bin?: string; installedOn?: string; installDone: boolean;
  title: string; cls: string; why: string; lines: Line[]; c: Counts; minutes: number; photoCheck: "none" | "some" | "all"; hasPhone: boolean;
  slot: { date: string; lead: string; order: number; start: string } | null; done: boolean; started: boolean; photos: number; picked: number; toPick: number;
};
type Lead = { id: string; name: string; crew: string; on: boolean };
type Settings = { leads: Lead[]; startAddress: string; dayStart: string; dayMinutes: number; maxStops: number; workdays: number[] };
type Day = { date: string; lead: string; stops: { id: string; start: string; end: string; driveMin: number }[]; driveMin: number; minutes: number };
type Data = { rows: Row[]; source: string; noMapPoint?: number; settings: Settings; plan: { at: number; by: string; start: string; days: Day[] }; leaveUp: Row[]; skipped: { id: string; client: string; title: string; why: string; jobNumber?: number }[] };
type Tab = "routes" | "unplanned" | "leave" | "done" | "skipped";

const NAVY = "#112E5B";
const dayName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" });
const t12 = (hm: string) => { const [h, m] = hm.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")}${h < 12 ? "am" : "pm"}`; };
const todayEt = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const mapsRoute = (home: string, addrs: string[]) => {
  const list = addrs.filter(Boolean).slice(0, 10);
  if (!list.length) return "";
  const u = new URL("https://www.google.com/maps/dir/");
  u.searchParams.set("api", "1");
  if (home) u.searchParams.set("origin", home);
  u.searchParams.set("destination", list[list.length - 1]);
  if (list.length > 1) u.searchParams.set("waypoints", list.slice(0, -1).join("|"));
  u.searchParams.set("travelmode", "driving");
  return u.toString();
};

export default function TakedownPage() {
  const [d, setD] = useState<Data | null>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<Tab>("routes");
  const [lead, setLead] = useState("all");
  const [busy, setBusy] = useState("");
  const [toast, setToast] = useState("");
  const [planner, setPlanner] = useState(false);
  const [setup, setSetup] = useState(false);
  const [texting, setTexting] = useState<{ date: string; lead?: string } | null>(null);

  const load = useCallback(() => api<Data>("/api/takedown").then((x) => { setD(x); setErr(""); }).catch((e) => setErr(e.message)), []);
  useEffect(() => { load(); }, [load]);

  async function act(body: Record<string, unknown>, label: string) {
    setBusy(label); setToast("");
    try { await api("/api/takedown/plan", { method: "POST", json: body }); await load(); }
    catch (e: any) { setToast(e.message); } finally { setBusy(""); }
  }
  async function checkDesigns() {
    setBusy("designs"); setToast("");
    try {
      for (let i = 0; i < 40; i++) {
        const r = await api<{ read: number; left: number; total: number }>("/api/takedown/vision", { method: "POST" });
        setToast(`Read ${r.total - r.left} of ${r.total} design pictures…`);
        if (!r.left || !r.read) break;
      }
      await load(); setToast("Design pictures checked.");
    } catch (e: any) { setToast(e.message); } finally { setBusy(""); }
  }

  const byId = useMemo(() => new Map((d?.rows ?? []).map((r) => [r.id, r])), [d]);
  const leadName = useCallback((id: string) => d?.settings.leads.find((l) => l.id === id)?.name ?? id, [d]);
  const days = useMemo(() => {
    const m = new Map<string, Day[]>();
    for (const x of d?.plan.days ?? []) if (lead === "all" || x.lead === lead) m.set(x.date, [...(m.get(x.date) ?? []), x]);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [d, lead]);

  if (err) return <div className="p-4 text-sm text-red-700">{err} <button className="underline" onClick={load}>Try again</button></div>;
  if (!d) return <div className="flex items-center gap-2 p-6 text-slate-500"><Loader2 className="animate-spin" size={18} /> Building this season's takedowns from Jobber…</div>;

  const all = d.rows;
  const done = all.filter((r) => r.done);
  const unplanned = all.filter((r) => !r.slot && !r.done);
  const planned = all.filter((r) => r.slot && !r.done);
  const trees = all.reduce((t, r) => t + r.c.trees, 0), wreaths = all.reduce((t, r) => t + r.c.wreaths, 0);
  const mismatch = all.filter((r) => r.c.designMismatch.length).length;
  const noPics = all.filter((r) => r.photoCheck === "none").length;

  return (
    <div className="mx-auto max-w-4xl space-y-4 p-3 pb-24 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-[#112E5B]">Takedown</h1>
          <p className="text-sm text-slate-600">
            {all.length} houses to take down · {done.length} done · {planned.length} on a route · {unplanned.length} not planned
          </p>
          <p className="text-xs text-slate-500">{trees} trees · {wreaths} wreaths of ours to bring back{d.leaveUp.length ? ` · ${d.leaveUp.length} not taking down` : ""}{mismatch ? ` · ${mismatch} design checks` : ""}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setPlanner((x) => !x)} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#112E5B] px-4 text-sm font-bold text-white"><Route size={18} /> Plan routes</button>
          <button onClick={() => setSetup((x) => !x)} aria-label="Crew leads and start address" className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800"><Settings2 size={18} /> Leads</button>
        </div>
      </div>

      {all.length > 0 && <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-emerald-500" style={{ width: `${Math.round((done.length / all.length) * 100)}%` }} /></div>}

      {setup && <SetupCard s={d.settings} busy={busy === "settings"} onSave={(settings) => act({ action: "settings", settings }, "settings").then(() => setSetup(false))} />}
      {planner && <PlannerCard d={d} busy={busy === "plan"} unplanned={unplanned.length} onPlan={(o) => act({ action: "plan", ...o }, "plan").then(() => { setPlanner(false); setTab("routes"); })} />}

      {(noPics > 0 || mismatch > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <span>{noPics ? `${noPics} houses have no design pictures yet. ` : ""}{mismatch ? `${mismatch} houses: the design shows a different number of trees or wreaths than the job.` : "Count the trees and wreaths in each design to check them against the job."}</span>
          <button onClick={checkDesigns} disabled={!!busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3 font-bold text-white disabled:opacity-50">{busy === "designs" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Check designs</button>
        </div>
      )}
      {!!d.noMapPoint && <p className="text-xs text-slate-500">{d.noMapPoint} houses aren&apos;t on the map yet. Plan routes looks them up first.</p>}
      {toast && <div className="rounded-lg bg-slate-100 p-2 text-sm text-slate-800">{toast}</div>}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {([["routes", `Routes ${planned.length}`], ["unplanned", `Not planned ${unplanned.length}`], ["leave", `Not taking down ${d.leaveUp.length}`], ["done", `Done ${done.length}`], ["skipped", `Left off ${d.skipped.length}`]] as [Tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${tab === k ? "bg-[#112E5B] text-white" : "border border-slate-300 bg-white text-slate-700"}`}>{l}</button>
        ))}
        {tab === "routes" && (
          <select value={lead} onChange={(e) => setLead(e.target.value)} className="h-10 shrink-0 rounded-full border border-slate-300 bg-white px-3 text-sm font-semibold">
            <option value="all">Every lead</option>{d.settings.leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        )}
      </div>

      {tab === "routes" && (
        <div className="space-y-5">
          {!days.length && <Empty text={unplanned.length ? `Nothing planned yet. Press Plan routes to put ${unplanned.length} houses on routes for the leads.` : "No routes."} />}
          {days.map(([date, routes]) => (
            <section key={date} className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className={`text-base font-black ${date === todayEt() ? "text-emerald-700" : "text-slate-800"}`}>{date === todayEt() ? "Today · " : ""}{dayName(date)} <span className="text-sm font-normal text-slate-500">· {routes.reduce((n, r) => n + r.stops.length, 0)} houses</span></h2>
                <button onClick={() => setTexting({ date })} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800"><MessageSquare size={15} /> Text everyone this day</button>
              </div>
              {routes.map((r) => (
                <RouteCard key={r.lead} r={r} lead={leadName(r.lead)} rows={r.stops.map((x) => byId.get(x.id)).filter(Boolean) as Row[]} times={r.stops} home={d.settings.startAddress}
                  leads={d.settings.leads} busy={busy} onText={() => setTexting({ date, lead: r.lead })}
                  onOptimize={() => act({ action: "optimize", date: r.date, lead: r.lead }, `opt:${r.date}:${r.lead}`)}
                  onMove={(id, to) => act({ action: "move", id, ...to }, `mv:${id}`)} onUnplan={(id) => act({ action: "unplan", id }, `mv:${id}`)} />
              ))}
            </section>
          ))}
        </div>
      )}

      {tab === "unplanned" && (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">Installed this season and not on a route yet. Plan routes puts them on the leads&apos; days by area, or add one to a lead and day by hand.</p>
          {!unplanned.length && <Empty text="Every house is on a route." />}
          {unplanned.map((r) => <StopCard key={r.id} r={r} leads={d.settings.leads} onMove={(to) => act({ action: "move", id: r.id, ...to }, `mv:${r.id}`)} busy={busy === `mv:${r.id}`} />)}
        </div>
      )}

      {tab === "done" && (
        <div className="space-y-2">{!done.length && <Empty text="No takedowns finished yet." />}{done.map((r) => <StopCard key={r.id} r={r} leads={d.settings.leads} />)}</div>
      )}

      {tab === "leave" && (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">Holiday lights we put up but don&apos;t take down (the job says no takedown, or the customer owns the lights and takedown wasn&apos;t included). They never go on a route.</p>
          {!d.leaveUp.length && <Empty text="Nothing here." />}
          {d.leaveUp.map((r) => <StopCard key={r.id} r={r} leads={[]} note={r.why} />)}
        </div>
      )}

      {tab === "skipped" && (
        <div className="space-y-1">
          <p className="pb-1 text-sm text-slate-600">Jobs this season that are not takedowns at all: permanent lighting, bistro lights, year-round and service work.</p>
          {d.skipped.map((x) => (
            <div key={x.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
              <span className="min-w-0 truncate"><b>{x.client}</b> <span className="text-slate-500">· {x.title}</span></span>
              <span className="shrink-0 text-xs text-slate-500">{x.why}</span>
            </div>
          ))}
        </div>
      )}

      {texting && <TextPanel date={texting.date} lead={texting.lead} leadName={texting.lead ? leadName(texting.lead) : undefined} onClose={() => setTexting(null)} />}
      <p className="pt-2 text-center text-xs text-slate-400">From {d.source === "crm" ? "the CRM's copy of Jobber" : "the app's copy of Jobber"}{d.plan.at ? ` · routes planned by ${d.plan.by}, ${new Date(d.plan.at).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}</p>
    </div>
  );
}

function RouteCard({ r, lead, rows, times, home, leads, busy, onOptimize, onMove, onUnplan, onText }: {
  r: Day; lead: string; rows: Row[]; times: Day["stops"]; home: string; leads: Lead[]; busy: string;
  onOptimize: () => void; onMove: (id: string, to: { date: string; lead: string; index?: number }) => void; onUnplan: (id: string) => void; onText: () => void;
}) {
  const trees = rows.reduce((t, x) => t + x.c.trees, 0), wreaths = rows.reduce((t, x) => t + x.c.wreaths, 0);
  const doneN = rows.filter((x) => x.done).length;
  const link = mapsRoute(home, rows.filter((x) => !x.done).map((x) => x.address));
  return (
    <div className="rounded-2xl border border-slate-200 bg-white">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-3">
        <div>
          <div className="text-lg font-black text-[#112E5B]">{lead}</div>
          <div className="text-xs text-slate-500">{rows.length} houses · {doneN} done · {Math.round(r.minutes / 60 * 10) / 10} h with {r.driveMin} min driving · {trees} trees · {wreaths} wreaths</div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {link && <a href={link} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-sm font-semibold text-slate-800"><MapPin size={14} /> Map</a>}
          <button onClick={onOptimize} disabled={!!busy} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-sm font-semibold text-slate-800 disabled:opacity-50">{busy === `opt:${r.date}:${r.lead}` ? <Loader2 size={14} className="animate-spin" /> : <Wand2 size={14} />} Best order</button>
          <button onClick={onText} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-sm font-semibold text-slate-800"><MessageSquare size={14} /> Text</button>
        </div>
      </div>
      <ol className="divide-y divide-slate-100">
        {rows.map((x, i) => (
          <li key={x.id} className="p-2">
            <StopCard r={x} n={i + 1} time={times[i] ? `${t12(times[i].start)}` : ""} leads={leads} flat busy={busy === `mv:${x.id}`}
              onMove={(to) => onMove(x.id, to)} onUnplan={() => onUnplan(x.id)}
              onUp={i > 0 ? () => onMove(x.id, { date: r.date, lead: r.lead, index: i - 1 }) : undefined}
              onDown={i < rows.length - 1 ? () => onMove(x.id, { date: r.date, lead: r.lead, index: i + 1 }) : undefined} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function StopCard({ r, n, time, leads, flat, busy, note, onMove, onUnplan, onUp, onDown }: {
  r: Row; n?: number; time?: string; leads: Lead[]; flat?: boolean; busy?: boolean; note?: string;
  onMove?: (to: { date: string; lead: string }) => void; onUnplan?: () => void; onUp?: () => void; onDown?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const take = r.lines.filter((l) => l.action === "take"), leave = r.lines.filter((l) => l.action === "leave"), stays = r.lines.filter((l) => l.action === "stays");
  return (
    <div className={flat ? "" : `rounded-xl border bg-white p-3 ${r.done ? "border-emerald-200" : "border-slate-200"}`}>
      <div className="flex items-start gap-2">
        {n != null && <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-black ${r.done ? "bg-emerald-600 text-white" : "bg-[#112E5B] text-white"}`}>{r.done ? <CheckCircle2 size={16} /> : n}</div>}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate font-bold text-slate-900">{r.client}{time ? <span className="ml-1.5 text-xs font-semibold text-slate-500">{time}</span> : null}</div>
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.address)}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 truncate text-sm text-slate-600"><MapPin size={13} className="shrink-0" />{r.address || "No address"}</a>
            </div>
            {r.bin && <span className="shrink-0 rounded-md bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">Bin {r.bin}</span>}
          </div>
          <div className="mt-1 flex flex-wrap gap-1 text-xs">
            {r.c.trees > 0 && <Chip>{r.c.trees} tree{r.c.trees === 1 ? "" : "s"}</Chip>}
            {r.c.wreaths > 0 && <Chip>{r.c.wreaths} wreath{r.c.wreaths === 1 ? "" : "s"}</Chip>}
            <Chip>{take.length} to bring back</Chip>
            {leave.length > 0 && <Chip warn>{leave.length} stay at the house</Chip>}
            {r.c.designMismatch.length > 0 && <Chip warn>Design count differs</Chip>}
            {r.photoCheck === "none" && <Chip muted>No design pictures</Chip>}
            {!r.installDone && <Chip muted>Install not closed in Jobber</Chip>}
            {(r.started || r.done) && <Chip ok>{r.picked}/{r.toPick} lines · <Camera size={11} className="inline" /> {r.photos}</Chip>}
          </div>
          {note && <div className="mt-1 text-xs font-semibold text-amber-800">{note}</div>}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-1.5 pl-0 sm:pl-9">
        <button onClick={() => setOpen((o) => !o)} className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 px-2.5 text-sm font-semibold text-slate-800">Checklist <ChevronDown size={14} className={`transition ${open ? "rotate-180" : ""}`} /></button>
        {r.slot && <Link href={`/jobs/${r.id}`} className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#112E5B] px-2.5 text-sm font-bold text-white"><ClipboardCheck size={14} /> Crew page</Link>}
        {onUp && <IconBtn onClick={onUp} label="Earlier"><ArrowUp size={14} /></IconBtn>}
        {onDown && <IconBtn onClick={onDown} label="Later"><ArrowDown size={14} /></IconBtn>}
        {onMove && leads.length > 0 && !r.done && <button onClick={() => setMoving((m) => !m)} className="inline-flex h-9 items-center rounded-lg border border-slate-300 px-2.5 text-sm font-semibold text-slate-800">{r.slot ? "Move" : "Add to a route"}</button>}
        {onUnplan && !r.done && <IconBtn onClick={onUnplan} label="Take off the route"><X size={14} /></IconBtn>}
        {busy && <Loader2 size={16} className="mt-2 animate-spin text-slate-400" />}
        {r.crmJobId && <Link href={`/crm/jobs/${r.crmJobId}`} className="inline-flex h-9 items-center px-1 text-sm font-semibold text-[#112E5B] underline">Install job #{r.jobNumber}</Link>}
      </div>
      {moving && onMove && <MoveForm leads={leads} at={r.slot} onGo={(to) => { setMoving(false); onMove(to); }} />}
      {open && (
        <div className="mt-2 space-y-3 rounded-lg bg-slate-50 p-2 text-sm sm:ml-9">
          <Lines title={`Take down and bring back (${take.length})`} items={take} />
          {leave.length > 0 && <Lines title={`Customer owns: take down, leave at the house (${leave.length})`} items={leave} tone="amber" />}
          {stays.length > 0 && <Lines title={`Don't touch: stays up (${stays.length})`} items={stays} tone="slate" />}
          {!r.lines.length && <p className="text-slate-500">This job has no line items in Jobber.</p>}
          <p className="text-xs text-slate-500">{r.title}</p>
        </div>
      )}
    </div>
  );
}

function Lines({ title, items, tone }: { title: string; items: Line[]; tone?: "amber" | "slate" }) {
  const [big, setBig] = useState("");
  return (
    <div>
      <div className={`mb-1 flex items-center gap-1 text-xs font-bold uppercase tracking-wide ${tone === "amber" ? "text-amber-700" : tone === "slate" ? "text-slate-400" : "text-slate-500"}`}>{tone && <Undo2 size={12} />}{title}</div>
      <ul className="space-y-1.5">
        {items.map((l) => (
          <li key={l.key} className="flex gap-2">
            <span className="w-9 shrink-0 text-right font-black text-slate-800">{l.qty}×</span>
            <span className="min-w-0 flex-1 text-slate-800">
              {l.name}
              {(l.cat === "tree" || l.cat === "wreath") && l.designCount != null && (
                <span className={`ml-1 rounded px-1 text-[11px] font-bold ${l.designCount === l.qty ? "bg-emerald-100 text-emerald-800" : "bg-amber-100 text-amber-900"}`}>design shows {l.designCount}</span>
              )}
              {l.from === "invoice" && <span className="ml-1 rounded bg-sky-100 px-1 text-[11px] font-bold text-sky-800">added on invoice</span>}
              {l.why && <span className="block text-xs text-amber-800">{l.why}</span>}
            </span>
            {l.images[0] && <img src={l.images[0]} alt="" onClick={() => setBig(l.images[0])} className="h-12 w-16 shrink-0 cursor-pointer rounded border border-slate-200 object-cover" />}
          </li>
        ))}
      </ul>
      {big && <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/90 p-4" onClick={() => setBig("")}><img src={big} alt="" className="max-h-full max-w-full object-contain" /></div>}
    </div>
  );
}

function MoveForm({ leads, at, onGo }: { leads: Lead[]; at: Row["slot"]; onGo: (to: { date: string; lead: string }) => void }) {
  const [date, setDate] = useState(at?.date || todayEt());
  const [lead, setLead] = useState(at?.lead || leads.find((l) => l.on)?.id || "");
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 sm:ml-9">
      <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-9 rounded-lg border border-slate-300 px-2 text-sm" />
      <select value={lead} onChange={(e) => setLead(e.target.value)} className="h-9 rounded-lg border border-slate-300 px-2 text-sm">
        {leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
      <button onClick={() => date && lead && onGo({ date, lead })} className="h-9 rounded-lg bg-[#112E5B] px-3 text-sm font-bold text-white">Put it there</button>
    </div>
  );
}

function PlannerCard({ d, busy, unplanned, onPlan }: { d: Data; busy: boolean; unplanned: number; onPlan: (o: { start: string; days: number; leads: string[]; replan: boolean }) => void }) {
  const tomorrow = new Date(Date.now() + 86400_000).toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  const [start, setStart] = useState(d.plan.start > tomorrow ? d.plan.start : tomorrow);
  const [days, setDays] = useState(21);
  const [on, setOn] = useState<string[]>(d.settings.leads.filter((l) => l.on).map((l) => l.id));
  const [replan, setReplan] = useState(false);
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="font-bold text-slate-900">Plan takedown routes</div>
      <p className="text-sm text-slate-600">Each lead gets a full day of houses close together, in driving order from the start address, up to {d.settings.maxStops} houses. Days already planned stay as they are unless you start over. Houses a crew has started or finished never move.</p>
      <div className="flex flex-wrap gap-2">
        {d.settings.leads.map((l) => (
          <button key={l.id} onClick={() => setOn((x) => (x.includes(l.id) ? x.filter((y) => y !== l.id) : [...x, l.id]))}
            className={`h-10 rounded-full px-4 text-sm font-bold ${on.includes(l.id) ? "bg-[#112E5B] text-white" : "border border-slate-300 bg-white text-slate-500 line-through"}`}>{l.name}</button>
        ))}
      </div>
      <div className="flex flex-wrap items-end gap-3 text-sm">
        <label className="block"><span className="text-xs font-semibold text-slate-500">First day</span><input type="date" value={start} min={tomorrow} onChange={(e) => setStart(e.target.value)} className="mt-1 block h-10 rounded-lg border border-slate-300 px-2" /></label>
        <label className="block"><span className="text-xs font-semibold text-slate-500">Days to fill</span><input type="number" min={1} max={90} value={days} onChange={(e) => setDays(Number(e.target.value) || 1)} className="mt-1 block h-10 w-20 rounded-lg border border-slate-300 px-2" /></label>
        <label className="flex h-10 items-center gap-2"><input type="checkbox" checked={replan} onChange={(e) => setReplan(e.target.checked)} /> Start over (re-plan every house not started)</label>
      </div>
      {!d.settings.startAddress && <p className="text-xs text-amber-800">No start address set (Leads button), so routes start at the first house.</p>}
      <button disabled={busy || !on.length || (!replan && !unplanned)} onClick={() => onPlan({ start, days, leads: on, replan })} className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 font-bold text-white disabled:opacity-50">
        {busy ? <Loader2 size={18} className="animate-spin" /> : <Route size={18} />} {replan ? "Re-plan all routes" : unplanned ? `Plan ${unplanned} house${unplanned === 1 ? "" : "s"}` : "Every house is planned"}
      </button>
    </div>
  );
}

function SetupCard({ s, busy, onSave }: { s: Settings; busy: boolean; onSave: (s: Partial<Settings>) => void }) {
  const [leads, setLeads] = useState(s.leads);
  const [addr, setAddr] = useState(s.startAddress);
  const [max, setMax] = useState(s.maxStops);
  const [start, setStart] = useState(s.dayStart);
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div className="font-bold text-slate-900">Crew leads</div>
      <div className="space-y-2">
        {leads.map((l, i) => (
          <div key={l.id} className="flex items-center gap-2">
            <input value={l.name} onChange={(e) => setLeads(leads.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} className="h-10 flex-1 rounded-lg border border-slate-300 px-2 text-sm" />
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={l.on} onChange={(e) => setLeads(leads.map((x, k) => (k === i ? { ...x, on: e.target.checked } : x)))} /> Working</label>
            <IconBtn label="Remove" onClick={() => setLeads(leads.filter((_, k) => k !== i))}><X size={14} /></IconBtn>
          </div>
        ))}
        <button onClick={() => setLeads([...leads, { id: `lead${Date.now()}`, name: "", crew: `crew${leads.length + 1}`, on: true }])} className="text-sm font-semibold text-[#112E5B] underline">Add a lead</button>
      </div>
      <label className="block text-sm"><span className="text-xs font-semibold text-slate-500">Vans start from (warehouse address)</span><input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Street, city, state" className="mt-1 block h-10 w-full rounded-lg border border-slate-300 px-2" /></label>
      <div className="flex flex-wrap gap-3 text-sm">
        <label className="block"><span className="text-xs font-semibold text-slate-500">Day starts</span><input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="mt-1 block h-10 rounded-lg border border-slate-300 px-2" /></label>
        <label className="block"><span className="text-xs font-semibold text-slate-500">Most houses a day</span><input type="number" min={1} max={30} value={max} onChange={(e) => setMax(Number(e.target.value) || 1)} className="mt-1 block h-10 w-20 rounded-lg border border-slate-300 px-2" /></label>
      </div>
      <button disabled={busy} onClick={() => onSave({ leads, startAddress: addr, maxStops: max, dayStart: start })} className="h-10 rounded-lg bg-[#112E5B] px-4 text-sm font-bold text-white disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
    </div>
  );
}

type TextData = { ghl: boolean; template: string; example: string; people: { id: string; client: string; lead: string; phone: boolean; sent: boolean }[] };
function TextPanel({ date, lead, leadName, onClose }: { date: string; lead?: string; leadName?: string; onClose: () => void }) {
  const [t, setT] = useState<TextData | null>(null);
  const [text, setText] = useState("");
  const [msg, setMsg] = useState("");
  const [sending, setSending] = useState(false);
  const load = useCallback(() => api<TextData>(`/api/takedown/text?date=${date}${lead ? `&lead=${lead}` : ""}`).then((x) => { setT(x); setText((cur) => cur || x.template); }).catch((e) => setMsg(e.message)), [date, lead]);
  useEffect(() => { load(); }, [load]);
  const left = t?.people.filter((p) => !p.sent) ?? [];
  async function send() {
    setSending(true); setMsg("");
    try {
      const r = await api<{ sent: number; failed: { client: string; error: string }[] }>("/api/takedown/text", { method: "POST", json: { date, lead, text, confirm: true } });
      setMsg(`Sent ${r.sent}.${r.failed.length ? ` Not sent: ${r.failed.map((f) => `${f.client} (${f.error})`).join("; ")}` : ""}`);
      await load();
    } catch (e: any) { setMsg(e.message); } finally { setSending(false); }
  }
  return (
    <div className="fixed inset-0 z-[1500] flex items-end justify-center bg-black/40 sm:items-center" onClick={onClose}>
      <div className="max-h-[90vh] w-full max-w-lg space-y-3 overflow-y-auto rounded-t-2xl bg-white p-4 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between"><div className="font-bold text-slate-900">Text {leadName ? `${leadName}'s route` : "everyone"} · {dayName(date)}</div><IconBtn label="Close" onClick={onClose}><X size={16} /></IconBtn></div>
        {!t ? <Loader2 className="animate-spin text-slate-400" /> : (
          <>
            <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} className="w-full rounded-lg border border-slate-300 p-2 text-sm" />
            <p className="text-xs text-slate-500">{"{first}"} becomes each customer&apos;s first name and {"{day}"} the day. Example: “{t.example}”</p>
            <div className="max-h-48 space-y-1 overflow-y-auto rounded-lg bg-slate-50 p-2 text-sm">
              {t.people.map((p) => <div key={p.id} className="flex justify-between gap-2"><span className="truncate">{p.client} <span className="text-xs text-slate-500">· {p.lead}</span></span><span className="shrink-0 text-xs">{p.sent ? "✓ sent" : p.phone ? "" : "no phone"}</span></div>)}
              {!t.people.length && <div className="text-slate-500">Nobody on this day yet.</div>}
            </div>
            {!t.ghl && <p className="text-sm text-red-700">GoHighLevel isn&apos;t connected, so the app can&apos;t send texts.</p>}
            <p className="text-xs text-slate-500">Texts go from your GoHighLevel number (Jobber doesn&apos;t let other apps send texts). Anyone already texted for this day is skipped.</p>
            <button disabled={sending || !t.ghl || !left.length || text.trim().length < 10} onClick={send} className="h-11 w-full rounded-xl bg-emerald-600 font-bold text-white disabled:opacity-50">
              {sending ? "Sending…" : left.length ? `Send to ${left.length} customer${left.length === 1 ? "" : "s"}` : "Everyone's been texted"}
            </button>
          </>
        )}
        {msg && <p className="text-sm text-slate-800">{msg}</p>}
      </div>
    </div>
  );
}

const Chip = ({ children, warn, ok, muted }: { children: React.ReactNode; warn?: boolean; ok?: boolean; muted?: boolean }) => (
  <span className={`rounded-md px-1.5 py-0.5 font-semibold ${warn ? "bg-amber-100 text-amber-900" : ok ? "bg-emerald-100 text-emerald-800" : muted ? "bg-slate-100 text-slate-500" : "bg-slate-100 text-slate-700"}`}>{children}</span>
);
const IconBtn = ({ children, onClick, label }: { children: React.ReactNode; onClick: () => void; label: string }) => (
  <button onClick={onClick} aria-label={label} title={label} className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300 text-slate-700">{children}</button>
);
const Empty = ({ text }: { text: string }) => <div className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">{text}</div>;
void NAVY;
