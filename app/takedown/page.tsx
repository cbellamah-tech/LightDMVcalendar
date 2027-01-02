"use client";

import { timesLabel, type TdTimes } from "@/lib/takedown/times";
import { ownLights } from "@/lib/sops";
import { binClass, binLabel } from "@/lib/takedown/constants";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowDown, ArrowUp, CalendarDays, Camera, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight, ClipboardCheck, Loader2, MapPin, MessageSquare, Route, Settings2, Smartphone, Sparkles, Undo2, Wand2, X } from "lucide-react";
import { api } from "@/components/ui";

/* Takedown, for the office: every holiday install this season becomes a takedown stop with its own checklist
   (each line of the install and invoice: what to bring back, what stays at the house), planned into routes for
   each crew lead. Permanent, bistro and service jobs never show up; "no takedown" jobs sit on their own list. */

type Line = { key: string; name: string; description?: string; qty: number; cat: string; owner: "ours" | "customer"; action: "take" | "leave" | "stays"; from: string; images: string[]; designCount?: number; why?: string };
type Counts = { trees: number; wreaths: number; lines: number; bringBack: number; leaveAtHouse: number; staysUp: number; designMismatch: string[] };
type Row = {
  id: string; jobberJobId?: string; jobNumber?: number; crmJobId?: string; client: string; last: string; address: string; bin?: string; installedOn?: string; installDone: boolean; notInstalled?: boolean; partial?: boolean;
  past: { fileId: string; year: number; sure: boolean; thumb: string; kind: "takedown" | "install"; how?: "bin" | "name" | "gps" }[]; pastCount?: { trees: number; wreaths: number; year: number; differs: boolean }; merged?: { jobNumber?: number; client: string; title: string }[];
  title: string; cls: string; why: string; lines: Line[]; c: Counts; minutes: number; photoCheck: "none" | "some" | "all"; hasPhone: boolean;
  slot: { date: string; lead: string; order: number; start: string } | null; done: boolean; started: boolean; times?: TdTimes; pt?: { lat: number; lng: number } | null; mapIssue?: string | null; photos: number; picked: number; toPick: number;
};
type Lead = { id: string; name: string; crew: string; on: boolean; color?: string; speed?: number; dayRate?: number };
type Settings = { leads: Lead[]; startAddress: string; dayStart: string; dayMinutes: number; maxStops: number; workdays: number[] };
type Day = { date: string; lead: string; stops: { id: string; start: string; end: string; driveMin: number }[]; driveMin: number; minutes: number };
type Data = { rows: Row[]; source: string; noMapPoint?: number; settings: Settings; plan: { at: number; by: string; start: string; days: Day[] }; leaveUp: Row[]; jobsInSeason?: number;
  photoReport?: { total: number; gps: number; notBack: number; byYear: { year: number; files: number; houses: number }[]; unassigned: Unassigned[] } | null; skipped: { id: string; client: string; title: string; why: string; jobNumber?: number; jobberJobId?: string; never?: boolean }[] };
type Unassigned = { fileId: string; title: string; year: number; why: string; at?: number; suggest?: { stopId: string; client: string; conf: "high" | "medium" | "low"; why: string }; checked?: "none" | "error" };
type Tab = "calendar" | "routes" | "requests" | "unplanned" | "leave" | "done" | "skipped";

const NAVY = "#112E5B";
/* Crew colors: each lead's own pick (Leads button), else this palette in lead order. Same list as lib/takedown/plan.ts. */
const PALETTE = ["#2563EB", "#DC2626", "#059669", "#D97706", "#7C3AED", "#DB2777", "#0891B2", "#65A30D", "#475569"];
const colorOf = (leads: Lead[], id: string) => { const i = leads.findIndex((l) => l.id === id); return leads[i]?.color || PALETTE[(i < 0 ? 8 : i) % PALETTE.length]; };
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
  const [tab, setTab] = useState<Tab>("calendar");
  const [onlyDay, setOnlyDay] = useState("");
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
    for (const x of d?.plan.days ?? []) if ((lead === "all" || x.lead === lead) && (!onlyDay || x.date === onlyDay)) m.set(x.date, [...(m.get(x.date) ?? []), x]);
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  }, [d, lead, onlyDay]);

  if (err) return <div className="p-4 text-sm text-red-700">{err} <button className="underline" onClick={load}>Try again</button></div>;
  if (!d) return <div className="flex items-center gap-2 p-6 text-slate-500"><Loader2 className="animate-spin" size={18} /> Building this season's takedowns from Jobber…</div>;

  const all = d.rows;
  const done = all.filter((r) => r.done);
  const unplanned = all.filter((r) => !r.slot && !r.done);
  const planned = all.filter((r) => r.slot && !r.done);
  const mismatch = all.filter((r) => r.c.designMismatch.length).length;
  const noPics = all.filter((r) => r.photoCheck === "none").length;
  const uncounted = all.filter((r) => r.past?.some((p) => p.kind === "takedown") && !r.pastCount).length;
  const pastDiff = all.filter((r) => r.pastCount?.differs).length;

  return (
    <div className={`mx-auto space-y-4 p-3 pb-24 sm:p-6 ${tab === "calendar" ? "max-w-6xl" : "max-w-4xl"}`}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-[#112E5B]">Takedown</h1>
          <p className="text-sm text-slate-600">
            {all.length} houses to take down · {done.length} done · {planned.length} on a route · {unplanned.length} not planned
          </p>
          {(d.leaveUp.length > 0 || mismatch > 0) && <p className="text-xs text-slate-500">{d.leaveUp.length ? `${d.leaveUp.length} not taking down` : ""}{d.leaveUp.length && mismatch ? " · " : ""}{mismatch ? `${mismatch} design checks` : ""}</p>}
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => setPlanner((x) => !x)} className="inline-flex h-11 items-center gap-2 rounded-xl bg-[#112E5B] px-4 text-sm font-bold text-white"><Route size={18} /> Plan routes</button>
          <Link href="/route" className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800"><Smartphone size={18} /> Crew lead view</Link>
          <button onClick={() => setSetup((x) => !x)} aria-label="Crew leads and start address" className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800"><Settings2 size={18} /> Leads</button>
        </div>
      </div>

      {all.length > 0 && <div className="h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-emerald-500" style={{ width: `${Math.round((done.length / all.length) * 100)}%` }} /></div>}

      {setup && <SetupCard s={d.settings} busy={busy === "settings"} onSave={(settings) => act({ action: "settings", settings }, "settings").then(() => setSetup(false))} />}
      {planner && <PlannerCard d={d} busy={busy === "plan"} unplanned={unplanned.length} onPlan={(o) => act({ action: "plan", ...o }, "plan").then(() => { setPlanner(false); setTab("routes"); })} />}

      <CountCard d={d} />
      {d.photoReport && <PhotoReportCard r={d.photoReport} houses={d.rows.length} people={[...d.rows, ...d.leaveUp]} onChanged={load} />}

      {(noPics > 0 || mismatch > 0 || uncounted > 0) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <span>{noPics ? `${noPics} houses have no design pictures yet. ` : ""}{mismatch ? `${mismatch} houses: the design shows a different number of trees or wreaths than the job. ` : ""}{pastDiff ? `${pastDiff} houses: last takedown photo shows different trees or wreaths. ` : ""}{uncounted ? `${uncounted} last takedown photos not counted yet.` : !mismatch && !pastDiff ? "Count the trees and wreaths in each design and last takedown photo to check them against the job." : ""}</span>
          <button onClick={checkDesigns} disabled={!!busy} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-amber-600 px-3 font-bold text-white disabled:opacity-50">{busy === "designs" ? <Loader2 size={15} className="animate-spin" /> : <Sparkles size={15} />} Check designs</button>
        </div>
      )}
      {!!d.noMapPoint && (
        <details className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          <summary className="cursor-pointer font-bold">{d.noMapPoint} house{d.noMapPoint === 1 ? "" : "s"} not found on the map</summary>
          <p className="mt-1 text-xs">Each address is cleaned up and looked up every way it can be written, in the background. For any still here, open it in Google Maps, drop a pin on the house, and paste the share link (or the full address) below.</p>
          <ul className="mt-2 space-y-2 text-xs">{d.rows.filter((r) => !r.pt).map((r) => <MapFix key={r.id} r={r} onDone={load} />)}</ul>
        </details>
      )}
      {toast && <div className="rounded-lg bg-slate-100 p-2 text-sm text-slate-800">{toast}</div>}

      <div className="flex gap-2 overflow-x-auto pb-1">
        {([["calendar", "Calendar"], ["routes", `Routes ${planned.length}`], ["requests", "Requests"], ["unplanned", `Not planned ${unplanned.length}`], ["leave", `Not taking down ${d.leaveUp.length}`], ["done", `Done ${done.length}`], ...(d.skipped.length ? [["skipped", `Never installed ${d.skipped.length}`]] : [])] as [Tab, string][]).map(([k, l]) => (
          <button key={k} onClick={() => { setTab(k); setOnlyDay(""); }} className={`h-10 shrink-0 rounded-full px-4 text-sm font-semibold ${tab === k ? "bg-[#112E5B] text-white" : "border border-slate-300 bg-white text-slate-700"}`}>{l}</button>
        ))}
        {tab === "routes" && (
          <select value={lead} onChange={(e) => setLead(e.target.value)} className="h-10 shrink-0 rounded-full border border-slate-300 bg-white px-3 text-sm font-semibold">
            <option value="all">Every lead</option>{d.settings.leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
          </select>
        )}
      </div>

      {tab === "calendar" && (
        <CalendarView d={d} byId={byId} lead={lead} onLead={setLead} onColors={() => setSetup(true)}
          onOpenDay={(date) => { setOnlyDay(date); setTab("routes"); }} onText={(date) => setTexting({ date })} />
      )}

      {tab === "routes" && onlyDay && (
        <div className="flex items-center justify-between rounded-lg bg-slate-100 px-3 py-2 text-sm"><span>Showing {dayName(onlyDay)} only</span><button onClick={() => setOnlyDay("")} className="font-semibold text-[#112E5B] underline">Show every day</button></div>
      )}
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
                <RouteCard key={r.lead} r={r} lead={leadName(r.lead)} color={colorOf(d.settings.leads, r.lead)} rows={r.stops.map((x) => byId.get(x.id)).filter(Boolean) as Row[]} times={r.stops} home={d.settings.startAddress}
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

      {tab === "requests" && <RequestsTab onChanged={load} />}

      {tab === "skipped" && (
        <div className="space-y-1">
          <p className="pb-1 text-sm text-slate-600">Holiday installs whose install visit was never checked off in Jobber, so there is nothing to take down. If the crew did go, tap what happened and the house goes back on the takedown list.</p>
          {d.skipped.map((x) => (
            <div key={x.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
              <span className="min-w-0 truncate"><b>{x.client}</b> <span className="text-slate-500">· {x.title}</span></span>
              <span className="flex shrink-0 items-center gap-2 text-xs text-slate-500">{x.why}
                {x.never && x.jobberJobId && <>
                  <button disabled={!!busy} onClick={() => act({ action: "installed", jobberJobId: x.jobberJobId, how: "partial" }, `inst:${x.id}`)} className="h-8 rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-800 disabled:opacity-50">Partly installed</button>
                  <button disabled={!!busy} onClick={() => act({ action: "installed", jobberJobId: x.jobberJobId, how: "yes" }, `inst:${x.id}`)} className="h-8 rounded-lg border border-slate-300 bg-white px-2 font-semibold text-slate-800 disabled:opacity-50">We did install it</button>
                </>}
              </span>
            </div>
          ))}
        </div>
      )}

      {texting && <TextPanel date={texting.date} lead={texting.lead} leadName={texting.lead ? leadName(texting.lead) : undefined} onClose={() => setTexting(null)} />}
      <p className="pt-2 text-center text-xs text-slate-400">From {d.source === "crm" ? "the CRM's copy of Jobber" : "the app's copy of Jobber"}{d.plan.at ? ` · routes planned by ${d.plan.by}, ${new Date(d.plan.at).toLocaleString("en-US", { timeZone: "America/New_York", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}</p>
    </div>
  );
}

function RouteCard({ r, lead, color, rows, times, home, leads, busy, onOptimize, onMove, onUnplan, onText }: {
  r: Day; lead: string; color: string; rows: Row[]; times: Day["stops"]; home: string; leads: Lead[]; busy: string;
  onOptimize: () => void; onMove: (id: string, to: { date: string; lead: string; index?: number }) => void; onUnplan: (id: string) => void; onText: () => void;
}) {
  const doneN = rows.filter((x) => x.done).length;
  const link = mapsRoute(home, rows.filter((x) => !x.done).map((x) => x.address));
  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 border-l-[6px] bg-white" style={{ borderLeftColor: color }}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 p-3">
        <div>
          <div className="flex items-center gap-2 text-lg font-black" style={{ color }}><span className="h-3 w-3 rounded-full" style={{ background: color }} />{lead}</div>
          <div className="text-xs text-slate-500">{rows.length} houses · {doneN} done · {Math.round(r.minutes / 60 * 10) / 10} h with {r.driveMin} min driving</div>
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
            <StopCard r={x} n={i + 1} color={color} time={times[i] ? `${t12(times[i].start)}` : ""} leads={leads} flat busy={busy === `mv:${x.id}`}
              onMove={(to) => onMove(x.id, to)} onUnplan={() => onUnplan(x.id)}
              onUp={i > 0 ? () => onMove(x.id, { date: r.date, lead: r.lead, index: i - 1 }) : undefined}
              onDown={i < rows.length - 1 ? () => onMove(x.id, { date: r.date, lead: r.lead, index: i + 1 }) : undefined} />
          </li>
        ))}
      </ol>
    </div>
  );
}

function StopCard({ r, n, color, time, leads, flat, busy, note, onMove, onUnplan, onUp, onDown }: {
  r: Row; n?: number; color?: string; time?: string; leads: Lead[]; flat?: boolean; busy?: boolean; note?: string;
  onMove?: (to: { date: string; lead: string }) => void; onUnplan?: () => void; onUp?: () => void; onDown?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [moving, setMoving] = useState(false);
  const take = r.lines.filter((l) => l.action === "take"), leave = r.lines.filter((l) => l.action === "leave"), stays = r.lines.filter((l) => l.action === "stays");
  return (
    <div className={flat ? "" : `rounded-xl border bg-white p-3 ${r.done ? "border-emerald-200" : "border-slate-200"}`}>
      <div className="flex items-start gap-2">
        {n != null && <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-black text-white ${r.done ? "bg-emerald-600" : "bg-[#112E5B]"}`} style={!r.done && color ? { background: color } : undefined}>{r.done ? <CheckCircle2 size={16} /> : n}</div>}
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="truncate font-bold text-slate-900">{r.client}{time ? <span className="ml-1.5 text-xs font-semibold text-slate-500">{time}</span> : null}</div>
              <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(r.address)}`} target="_blank" rel="noreferrer" className="flex items-center gap-1 truncate text-sm text-slate-600"><MapPin size={13} className="shrink-0" />{r.address || "No address"}</a>
            </div>
            <div className="flex shrink-0 items-start gap-1.5">
              {ownLights(r.title) ? <span className="rounded-md bg-sky-100 px-2 py-0.5 text-xs font-bold text-sky-900">Leave lights</span> : r.bin && <span className={`rounded-md px-2 py-0.5 text-xs font-bold ${binClass(r.bin)}`}>{binLabel(r.bin)}</span>}
              {(() => { const p = r.past?.find((x) => x.kind === "takedown"); return p ? <button onClick={() => setOpen(true)} title={`${p.year} takedown photo`}><img src={p.thumb} alt="" loading="lazy" className="h-11 w-11 rounded-md border border-slate-200 object-cover" /></button> : null; })()}
            </div>
          </div>
          <div className="mt-1 flex flex-wrap gap-1 text-xs">
            {r.partial && <Chip warn>Partly installed</Chip>}
            {r.pastCount?.differs && <Chip warn>Last takedown photo differs</Chip>}
            {r.c.designMismatch.length > 0 && <Chip warn>Design count differs</Chip>}
            {r.photoCheck === "none" && <Chip muted>No design pictures</Chip>}
            {(r.started || r.done) && <Chip ok>{r.picked}/{r.toPick} lines · <Camera size={11} className="inline" /> {r.photos}</Chip>}
            {timesLabel(r.times) && <Chip>{timesLabel(r.times)}</Chip>}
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
          <PastPhotos r={r} />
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

/** How Jobber's install jobs this season add up to the houses on the takedown list, with every job accounted for by name. */
function CountCard({ d }: { d: Data }) {
  const [open, setOpen] = useState(false);
  const merged = d.rows.flatMap((r) => (r.merged ?? []).map((m) => ({ ...m, into: r.client, addr: r.address })));
  const never = d.skipped;
  const total = d.jobsInSeason ?? d.rows.length + merged.length + d.leaveUp.length + d.skipped.length;
  const Row = ({ n, label, names }: { n: number; label: string; names?: string[] }) => (
    <li><b>{n}</b> {label}{names?.length ? <span className="block pl-4 text-xs text-slate-500">{names.join(" · ")}</span> : null}</li>
  );
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between font-semibold text-slate-800">
        How {total} Jobber jobs become {d.rows.length} houses <ChevronDown size={16} className={`transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <ul className="mt-2 space-y-1.5 text-slate-700">
          <Row n={total} label="holiday lighting jobs in Jobber this season (Aug 1 on; service calls, permanent and bistro jobs aren't counted)" />
          <Row n={never.length} label="never installed (install visit not checked off in Jobber)" names={never.map((x) => `${x.client} #${x.jobNumber ?? ""}`)} />
          <Row n={d.leaveUp.length} label="no takedown (job says no takedown, or customer-owned without takedown)" names={d.leaveUp.map((x) => `${x.client} #${x.jobNumber ?? ""}`)} />
          <Row n={merged.length} label="second job at a house already on the list (folded into that house)" names={merged.map((m) => `${m.client} #${m.jobNumber ?? ""} → ${m.into}`)} />
          <li className="border-t border-slate-100 pt-1.5"><b>{d.rows.length}</b> houses to take down</li>
        </ul>
      )}
    </div>
  );
}

function PhotoReportCard({ r, houses, people, onChanged }: { r: NonNullable<Data["photoReport"]>; houses: number; people: Row[]; onChanged: () => void }) {
  const [open, setOpen] = useState(false);
  const [big, setBig] = useState<Unassigned | null>(null);
  const [run, setRun] = useState<{ busy: boolean; msg: string }>({ busy: false, msg: "" });
  const sugg = r.unassigned.filter((u) => u.suggest);
  const groups = [...new Set(r.unassigned.filter((u) => !u.suggest).map((u) => u.why))].map((why) => ({ why, list: r.unassigned.filter((u) => !u.suggest && u.why === why) }));
  const unread = r.unassigned.filter((u) => !u.suggest && !u.checked).length;
  const suggest = async (again = false) => {
    setRun({ busy: true, msg: "Claude is looking at the photos..." });
    let found = 0, read = 0;
    try {
      for (let k = 0; k < 20; k++) {
        const x = await api<{ left: number; read: number; found: number; total: number }>("/api/takedown/photos", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "suggest", again: again && k === 0 }) });
        found += x.found; read += x.read;
        setRun({ busy: true, msg: `Looked at ${read} photos, ${found} suggested. ${x.left} left...` });
        if (!x.left || !x.read) break;
      }
      setRun({ busy: false, msg: `Done: looked at ${read} photos, ${found} suggested. Confirm each one below.` });
      onChanged();
    } catch (e: any) { setRun({ busy: false, msg: e.message }); }
  };
  const chip = (u: Unassigned) => (
    <button key={u.fileId} onClick={() => setBig(u)} className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-xs hover:bg-slate-50 ${u.suggest ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-200 text-slate-700"}`}>
      <Camera size={11} /> {u.suggest ? `Suggested: ${u.suggest.client} (${u.suggest.conf})` : `${u.year || ""} ${u.at ? new Date(u.at).toLocaleDateString("en-US", { month: "short", day: "numeric" }) : ""} · ${u.title}`}
    </button>
  );
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 text-sm">
      <button onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between font-semibold text-slate-800">
        Last years&apos; takedown photos: {r.byYear.filter((y) => y.year).map((y) => `${y.year} ${y.houses}`).join(" · ")} houses <ChevronDown size={16} className={`transition ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="mt-2 space-y-2 text-slate-700">
          <ul className="space-y-1">
            {r.byYear.filter((y) => y.year).map((y) => <li key={y.year}><b>{y.year}</b>: {y.files} photos in Drive, {y.houses} of this season&apos;s {houses} houses have one</li>)}
            <li><b>{r.notBack}</b> photos are of customers who aren&apos;t on this season&apos;s list</li>
            <li className="text-xs text-slate-500">Matched by bin number first, then by last name when there&apos;s no bin, then by where the phone took the picture ({r.gps} photos have a location). A last name two customers share goes to neither. Tap any photo to see it and say whose house it is.</li>
          </ul>
          {!!r.unassigned.length && (
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={() => suggest(!unread)} disabled={run.busy} className="inline-flex h-9 items-center gap-1 rounded-lg bg-[#112E5B] px-3 text-sm font-semibold text-white disabled:opacity-50">{run.busy ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />} {unread ? `Have Claude match ${unread} photos` : "Have Claude try again"}</button>
              {run.msg && <span className="text-xs">{run.msg}</span>}
            </div>
          )}
          {!!sugg.length && (
            <div>
              <div className="text-xs font-bold uppercase tracking-wide text-amber-700">Suggested, tap to confirm ({sugg.length})</div>
              <div className="mt-1 flex flex-wrap gap-1.5">{sugg.sort((a, b) => "hml".indexOf(a.suggest!.conf[0]) - "hml".indexOf(b.suggest!.conf[0])).map(chip)}</div>
            </div>
          )}
          {groups.map((g) => (
            <div key={g.why}>
              <div className="text-xs font-bold uppercase tracking-wide text-slate-500">Not assigned: {g.why} ({g.list.length})</div>
              <div className="mt-1 flex flex-wrap gap-1.5">{g.list.map(chip)}</div>
            </div>
          ))}
        </div>
      )}
      {big && <PhotoPicker u={big} people={people} onClose={() => setBig(null)} onSaved={() => { setBig(null); onChanged(); }} />}
    </div>
  );
}

/** One untitled photo, big, with Claude's suggestion and a search to say whose house it is. */
function PhotoPicker({ u, people, onClose, onSaved }: { u: Unassigned; people: Row[]; onClose: () => void; onSaved: () => void }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return [];
    const seen = new Set<string>();
    return people.filter((p) => `${p.client} ${p.address} ${p.bin ?? ""}`.toLowerCase().includes(t)).filter((p) => { const k = `${p.client}|${p.address}`; if (seen.has(k)) return false; seen.add(k); return true; }).slice(0, 12);
  }, [q, people]);
  const pick = (stopId: string) => {
    setBusy(stopId); setErr("");
    api("/api/takedown/photos", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "pick", fileId: u.fileId, stopId }) })
      .then(onSaved).catch((e) => setErr(e.message)).finally(() => setBusy(""));
  };
  return (
    <div className="fixed inset-0 z-[2000] flex flex-col bg-black/90 p-3 text-white">
      <div className="flex items-center justify-between"><span className="text-sm">{u.title}{u.at ? ` · taken ${new Date(u.at).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })}` : ""}</span><button onClick={onClose} aria-label="Close"><X size={22} /></button></div>
      <div className="flex min-h-0 flex-1 items-center justify-center py-2"><img src={`/api/jobs/drive-img/${encodeURIComponent(u.fileId)}`} alt="" className="max-h-full max-w-full object-contain" /></div>
      <div className="space-y-2 rounded-xl bg-white p-3 text-slate-900">
        {u.suggest && (
          <div className="flex flex-wrap items-center gap-2 rounded-lg bg-amber-50 p-2 text-sm">
            <span><b>Suggested: {u.suggest.client}</b> ({u.suggest.conf}). {u.suggest.why}</span>
            <button onClick={() => pick(u.suggest!.stopId)} disabled={!!busy} className="h-9 rounded-lg bg-emerald-600 px-3 font-semibold text-white disabled:opacity-50">{busy === u.suggest.stopId ? <Loader2 size={14} className="animate-spin" /> : "Confirm"}</button>
          </div>
        )}
        <input autoFocus={!u.suggest} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Whose house? Search name, address or bin" className="h-11 w-full rounded-lg border border-slate-300 px-3 text-base" />
        {!!list.length && (
          <ul className="max-h-48 space-y-1 overflow-y-auto">
            {list.map((p) => (
              <li key={p.id}><button onClick={() => pick(p.id)} disabled={!!busy} className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50">
                <span><b>{p.client}</b> · {p.address}</span>{busy === p.id ? <Loader2 size={14} className="animate-spin" /> : p.bin ? <span className={`rounded px-1.5 text-xs font-bold ${binClass(p.bin)}`}>{binLabel(p.bin)}</span> : null}
              </button></li>
            ))}
          </ul>
        )}
        {err && <div className="text-sm text-red-700">{err}</div>}
      </div>
    </div>
  );
}

function PastPhotos({ r }: { r: Row }) {
  const [big, setBig] = useState("");
  const td = (r.past ?? []).filter((p) => p.kind === "takedown"), inst = (r.past ?? []).filter((p) => p.kind === "install");
  return (
    <div>
      <div className="mb-1 text-xs font-bold uppercase tracking-wide text-slate-500">Last takedown photos in Drive</div>
      {!td.length && <p className="text-xs text-slate-500">None in Drive for this customer.</p>}
      {r.pastCount && <p className={`mb-1 text-xs font-semibold ${r.pastCount.differs ? "text-amber-800" : "text-emerald-700"}`}>{r.pastCount.year || "Last"} photo shows {r.pastCount.trees} tree{r.pastCount.trees === 1 ? "" : "s"} and {r.pastCount.wreaths} wreath{r.pastCount.wreaths === 1 ? "" : "s"}{r.pastCount.differs ? `. This job has ${r.c.trees} and ${r.c.wreaths}.` : ", same as this job."}</p>}
      <div className="flex flex-wrap gap-2">
        {[...td, ...inst].map((p) => (
          <button key={p.fileId} onClick={() => setBig(p.thumb)} className="text-left">
            <img src={p.thumb} alt="" loading="lazy" className="h-20 w-28 rounded border border-slate-200 object-cover" />
            <span className="block text-[11px] text-slate-500">{p.kind === "install" ? "Finished install" : "Takedown"} {p.year || ""}{p.kind === "takedown" ? (p.how === "gps" ? " · taken at this house" : !p.sure ? " · name match" : "") : ""}</span>
          </button>
        ))}
      </div>
      {big && <div className="fixed inset-0 z-[2000] flex items-center justify-center bg-black/90 p-4" onClick={() => setBig("")}><img src={big} alt="" className="max-h-full max-w-full object-contain" /></div>}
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
      <p className="text-sm text-slate-600">Each lead gets their own part of the map for the whole takedown, cut into full days of next-door houses (8 AM to 6 PM: time on site from the job&apos;s price, 5 minutes to pack up, and the drive between houses), in driving order, up to {d.settings.maxStops} houses a day. The crew that installed a house takes it down when it's near their area. Days already planned stay as they are unless you start over. Houses a crew has started or finished never move.</p>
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
      <p className="text-xs text-slate-500">Tap the color square to pick each crew&apos;s color on the calendar and routes. A quicker lead gets a bigger area and fuller days (never more than 10 houses). Houses each crew installed go to that crew when they sit near its area. $/day is the takedown day pay the lead sees on their route.</p>
      <div className="space-y-2">
        {leads.map((l, i) => (
          <div key={l.id} className="flex items-center gap-2">
            <input type="color" aria-label={`${l.name || "Lead"} color`} value={l.color || PALETTE[i % PALETTE.length]} onChange={(e) => setLeads(leads.map((x, k) => (k === i ? { ...x, color: e.target.value } : x)))} className="h-10 w-10 shrink-0 cursor-pointer rounded-lg border border-slate-300 bg-white p-1" />
            <input value={l.name} onChange={(e) => setLeads(leads.map((x, k) => (k === i ? { ...x, name: e.target.value } : x)))} className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-2 text-sm" />
            <select aria-label={`${l.name || "Lead"} speed`} value={String(l.speed || 1)} onChange={(e) => setLeads(leads.map((x, k) => (k === i ? { ...x, speed: Number(e.target.value) } : x)))} className="h-10 rounded-lg border border-slate-300 bg-white px-1 text-sm">
              <option value="1">Normal pace</option><option value="1.1">A bit quicker</option><option value="1.2">Quicker</option><option value="1.3">Fastest</option>
            </select>
            <input type="number" min={0} inputMode="numeric" aria-label={`${l.name || "Lead"} day pay`} placeholder="$/day" value={l.dayRate ?? ""} onChange={(e) => setLeads(leads.map((x, k) => (k === i ? { ...x, dayRate: e.target.value === "" ? undefined : Math.max(0, Number(e.target.value)) } : x)))} className="h-10 w-20 rounded-lg border border-slate-300 px-2 text-sm" />
            <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={l.on} onChange={(e) => setLeads(leads.map((x, k) => (k === i ? { ...x, on: e.target.checked } : x)))} /> Working</label>
            <IconBtn label="Remove" onClick={() => setLeads(leads.filter((_, k) => k !== i))}><X size={14} /></IconBtn>
          </div>
        ))}
        <button onClick={() => setLeads([...leads, { id: `lead${Date.now()}`, name: "", crew: `crew${leads.length + 1}`, on: true, color: PALETTE[leads.length % PALETTE.length] }])} className="text-sm font-semibold text-[#112E5B] underline">Add a lead</button>
      </div>
      <label className="block text-sm"><span className="text-xs font-semibold text-slate-500">Vans start from (warehouse address)</span><input value={addr} onChange={(e) => setAddr(e.target.value)} placeholder="Street, city, state" className="mt-1 block h-10 w-full rounded-lg border border-slate-300 px-2" /></label>
      <div className="flex flex-wrap gap-3 text-sm">
        <label className="block"><span className="text-xs font-semibold text-slate-500">Day starts</span><input type="time" value={start} onChange={(e) => setStart(e.target.value)} className="mt-1 block h-10 rounded-lg border border-slate-300 px-2" /></label>
        <label className="block"><span className="text-xs font-semibold text-slate-500">Most houses a day</span><input type="number" min={1} max={10} value={max} onChange={(e) => setMax(Number(e.target.value) || 1)} className="mt-1 block h-10 w-20 rounded-lg border border-slate-300 px-2" /></label>
      </div>
      <button disabled={busy} onClick={() => onSave({ leads: leads.map((l, i) => ({ ...l, color: l.color || PALETTE[i % PALETTE.length] })), startAddress: addr, maxStops: max, dayStart: start })} className="h-10 rounded-lg bg-[#112E5B] px-4 text-sm font-bold text-white disabled:opacity-50">{busy ? "Saving…" : "Save"}</button>
    </div>
  );
}

const monthOf = (d: string) => d.slice(0, 7);
const shiftMonth = (m: string, n: number) => { const [y, mo] = m.split("-").map(Number); const t = new Date(Date.UTC(y, mo - 1 + n, 1)); return t.toISOString().slice(0, 7); };
const monthTitle = (m: string) => new Date(`${m}-01T12:00:00Z`).toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function CalendarView({ d, byId, lead, onLead, onColors, onOpenDay, onText }: {
  d: Data; byId: Map<string, Row>; lead: string; onLead: (id: string) => void; onColors: () => void; onOpenDay: (date: string) => void; onText: (date: string) => void;
}) {
  const leads = d.settings.leads;
  const now = todayEt();
  const dates = d.plan.days.map((x) => x.date).sort();
  const first = dates.find((x) => x >= now) || dates[dates.length - 1] || now;
  const [month, setMonth] = useState(monthOf(first));
  const [pick, setPick] = useState(dates.includes(now) ? now : first);
  const byDate = useMemo(() => {
    const m = new Map<string, Day[]>();
    for (const x of d.plan.days) if (lead === "all" || x.lead === lead) m.set(x.date, [...(m.get(x.date) ?? []), x]);
    for (const v of m.values()) v.sort((a, b) => leads.findIndex((l) => l.id === a.lead) - leads.findIndex((l) => l.id === b.lead));
    return m;
  }, [d, lead, leads]);
  // Monday-first weeks covering the month.
  const start = new Date(`${month}-01T12:00:00Z`);
  const lead0 = (start.getUTCDay() + 6) % 7;
  const cells: string[] = [];
  for (let i = -lead0; cells.length < 42; i++) { const t = new Date(start); t.setUTCDate(1 + i); cells.push(t.toISOString().slice(0, 10)); }
  while (cells.length > 35 && cells.slice(-7).every((c) => monthOf(c) !== month)) cells.splice(-7);
  const name = (id: string) => leads.find((l) => l.id === id)?.name ?? id;
  const picked = byDate.get(pick) ?? [];
  const monthHouses = [...byDate.entries()].filter(([k]) => monthOf(k) === month).reduce((n, [, v]) => n + v.reduce((t, r) => t + r.stops.length, 0), 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-1.5">
        <button onClick={() => onLead("all")} className={`h-9 rounded-full px-3 text-sm font-semibold ${lead === "all" ? "bg-slate-800 text-white" : "border border-slate-300 bg-white text-slate-700"}`}>Every crew</button>
        {leads.map((l) => {
          const c = colorOf(leads, l.id), on = lead === l.id;
          return (
            <button key={l.id} onClick={() => onLead(on ? "all" : l.id)} className="inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-bold"
              style={on ? { background: c, borderColor: c, color: "#fff" } : { borderColor: c, color: c, background: "#fff" }}>
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: on ? "#fff" : c }} />{l.name}
            </button>
          );
        })}
        <button onClick={onColors} className="h-9 px-2 text-sm font-semibold text-[#112E5B] underline">Change colors</button>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-100 p-2">
          <button onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Last month" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300"><ChevronLeft size={16} /></button>
          <div className="text-center">
            <div className="font-black text-slate-900">{monthTitle(month)}</div>
            <div className="text-xs text-slate-500">{monthHouses} houses on routes</div>
          </div>
          <button onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Next month" className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-300"><ChevronRight size={16} /></button>
        </div>
        <div className="grid grid-cols-7 border-b border-slate-100 text-center text-[11px] font-bold uppercase text-slate-500">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((x) => <div key={x} className="py-1">{x}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {cells.map((c) => {
            const routes = byDate.get(c) ?? [];
            const inMonth = monthOf(c) === month;
            return (
              <button key={c} onClick={() => setPick(c)}
                className={`flex min-h-[64px] min-w-0 flex-col items-stretch justify-start border-b border-r border-slate-100 p-1 text-left sm:min-h-[120px] ${inMonth ? "bg-white" : "bg-slate-50"} ${pick === c ? "ring-2 ring-inset ring-[#112E5B]" : ""}`}>
                <div className={`mb-0.5 text-xs font-bold ${c === now ? "inline-flex h-5 w-5 items-center justify-center rounded-full bg-emerald-600 text-white" : inMonth ? "text-slate-700" : "text-slate-400"}`}>{Number(c.slice(8))}</div>
                <div className="space-y-1">
                  {routes.map((r) => {
                    const col = colorOf(leads, r.lead);
                    const rows = r.stops.map((x) => byId.get(x.id)).filter(Boolean) as Row[];
                    const left = rows.filter((x) => !x.done).length;
                    return (
                      <div key={r.lead} className="overflow-hidden rounded" style={{ background: `${col}14`, borderLeft: `3px solid ${col}` }}>
                        <div className="truncate px-1 text-[11px] font-black" style={{ color: col }}><span className="hidden sm:inline">{name(r.lead)} </span><span className="sm:hidden">{name(r.lead).slice(0, 1)}</span> <span className="font-semibold">{rows.length}{left < rows.length ? ` · ${rows.length - left}✓` : ""}</span></div>
                        <ul className="hidden px-1 pb-0.5 sm:block">
                          {rows.slice(0, 6).map((x) => (
                            <li key={x.id} className={`flex items-center justify-between gap-1 text-[11px] leading-4 ${x.done ? "text-slate-400 line-through" : "text-slate-800"}`}>
                              <span className="truncate">{x.client}</span>{x.bin && <span className="shrink-0 rounded bg-amber-100 px-0.5 text-[10px] font-bold text-amber-900">{x.bin}</span>}
                            </li>
                          ))}
                          {rows.length > 6 && <li className="text-[10px] font-semibold text-slate-500">+{rows.length - 6} more</li>}
                        </ul>
                      </div>
                    );
                  })}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className={`text-base font-black ${pick === now ? "text-emerald-700" : "text-slate-900"}`}>{pick === now ? "Today · " : ""}{dayName(pick)} <span className="text-sm font-normal text-slate-500">· {picked.reduce((n, r) => n + r.stops.length, 0)} houses</span></h2>
          {picked.length > 0 && (
            <div className="flex gap-1.5">
              <button onClick={() => onText(pick)} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800"><MessageSquare size={15} /> Text everyone</button>
              <button onClick={() => onOpenDay(pick)} className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#112E5B] px-3 text-sm font-bold text-white"><CalendarDays size={15} /> Edit this day</button>
            </div>
          )}
        </div>
        {!picked.length && <p className="text-sm text-slate-500">No takedowns this day{lead !== "all" ? ` for ${name(lead)}` : ""}.</p>}
        <div className="grid gap-2 md:grid-cols-2">
          {picked.map((r) => {
            const col = colorOf(leads, r.lead);
            return (
              <div key={r.lead} className="overflow-hidden rounded-xl border border-slate-200" style={{ borderLeft: `6px solid ${col}` }}>
                <div className="flex items-center justify-between px-2 py-1.5" style={{ background: `${col}14` }}>
                  <span className="font-black" style={{ color: col }}>{name(r.lead)}</span>
                  <span className="text-xs text-slate-600">{r.stops.length} houses · {Math.round((r.minutes / 60) * 10) / 10} h</span>
                </div>
                <ol className="divide-y divide-slate-100">
                  {r.stops.map((s, i) => {
                    const x = byId.get(s.id);
                    if (!x) return null;
                    return (
                      <li key={s.id}>
                        <Link href={`/jobs/${x.id}`} className="flex items-center gap-2 px-2 py-1.5 text-sm">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-black text-white" style={{ background: x.done ? "#059669" : col }}>{x.done ? "✓" : i + 1}</span>
                          <span className="w-14 shrink-0 text-xs font-semibold text-slate-500">{t12(s.start)}</span>
                          <span className="min-w-0 flex-1">
                            <span className={`block truncate font-semibold ${x.done ? "text-slate-400 line-through" : "text-slate-900"}`}>{x.client}</span>
                            <span className="block truncate text-xs text-slate-500">{x.address}</span>
                          </span>
                          {ownLights(x.title) ? <span className="shrink-0 rounded-md bg-sky-100 px-1.5 py-0.5 text-xs font-bold text-sky-900">Leave lights</span> : x.bin ? <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-xs font-bold ${binClass(x.bin)}`}>{binLabel(x.bin)}</span> : <span className="shrink-0 text-[11px] text-slate-400">no bin</span>}
                        </Link>
                      </li>
                    );
                  })}
                </ol>
              </div>
            );
          })}
        </div>
      </div>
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

type ReqCheck = { rows: { row: string; request: string; want: string; lead?: string; leadPick?: string; ok: boolean;
  houses: { client: string; lead?: string; date?: string; stop?: number; of?: number; start?: string; ok: boolean; why: string }[] }[];
  planAt: number; leads: { id: string; name: string }[] };

/** Each row of the office's "Takedown Requests" sheet tab, checked against the saved routes. */
function RequestsTab({ onChanged }: { onChanged: () => void }) {
  const [c, setC] = useState<ReqCheck | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<ReqCheck>("/api/takedown/requests").then(setC).catch((e) => setErr(e.message)); }, []);
  const post = (b: object) => { setBusy(true); return api<ReqCheck>("/api/takedown/requests", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) }).then((x) => { setC(x); onChanged(); }).catch((e) => setErr(e.message)).finally(() => setBusy(false)); };
  if (err) return <p className="text-sm text-red-700">{err}</p>;
  if (!c) return <p className="text-sm text-slate-500">Checking every request against the routes…</p>;
  const wrong = c.rows.filter((r) => !r.ok).length;
  const day = (x?: string) => x ? new Date(x + "T12:00:00").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : "";
  const time = (x?: string) => { if (!x) return ""; const h = Number(x.slice(0, 2)); return `${h % 12 || 12}:${x.slice(3, 5)} ${h < 12 ? "AM" : "PM"}`; };
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">From the “Takedown Requests” tab of your sheet. {wrong ? <b className="text-red-700">{wrong} not met.</b> : <b className="text-emerald-700">Every request is met.</b>}</p>
        <button disabled={busy} onClick={() => post({ replan: true })} className="h-10 rounded-lg bg-[#112E5B] px-4 text-sm font-semibold text-white disabled:opacity-50">{busy ? "Planning…" : "Plan again to meet every request"}</button>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Sheet row</th><th className="px-3 py-2">Asked</th><th className="px-3 py-2">Lead</th><th className="px-3 py-2">Day</th><th className="px-3 py-2">Stop</th><th className="px-3 py-2">Start</th><th className="px-3 py-2">Check</th><th className="px-3 py-2">Set lead</th></tr></thead>
          <tbody>
            {c.rows.map((r) => {
              const hs = r.houses.length ? r.houses : [{ client: "", ok: false, why: "No takedown customer matches this name" } as ReqCheck["rows"][number]["houses"][number]];
              return hs.map((h, i) => (
                <tr key={r.row + i} className="border-t border-slate-100 align-top">
                  <td className="px-3 py-2"><b>{r.row}</b>{h.client && h.client.toLowerCase() !== r.row.toLowerCase() && <div className="text-xs text-slate-500">{h.client}</div>}</td>
                  <td className="px-3 py-2">{r.request}{r.want && <div className="text-xs text-slate-500">{r.want}</div>}</td>
                  <td className="px-3 py-2">{h.lead ?? "-"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{day(h.date) || "-"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{h.stop ? `${h.stop} of ${h.of}` : "-"}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{time(h.start) || "-"}</td>
                  <td className={`px-3 py-2 font-semibold ${h.ok ? "text-emerald-700" : "text-red-700"}`}>{h.ok ? "Correct" : "Wrong"}<div className="text-xs font-normal text-slate-500">{h.why}</div></td>
                  <td className="px-3 py-2">{i === 0 && (
                    <select disabled={busy} value={r.leadPick ?? ""} onChange={(e) => post({ row: r.row, lead: e.target.value, replan: true })} className="h-9 rounded-lg border border-slate-300 bg-white px-2 text-sm">
                      <option value="">Any lead</option>
                      {c.leads.map((l) => <option key={l.id} value={l.name}>{l.name}</option>)}
                    </select>)}</td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">Picking a lead here saves it in the app (the sheet isn't changed) and plans again. Houses already started or done stay where they are.</p>
    </div>
  );
}

/** One house the map can't find: what's wrong with its address, a Google Maps search, and a box for the fix. */
function MapFix({ r, onDone }: { r: Row; onDone: () => void }) {
  const [v, setV] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const save = () => {
    setBusy(true); setMsg("");
    api<{ ok: boolean }>("/api/takedown/point", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: r.id, value: v }) })
      .then(() => { setMsg("Saved. Replanning in the background."); setV(""); onDone(); })
      .catch((e) => setMsg(e.message)).finally(() => setBusy(false));
  };
  return (
    <li className="rounded-md bg-white/70 p-2">
      <div><b>{r.client}</b> · {r.address || "no address"}{r.mapIssue && <span className="ml-1 rounded bg-amber-200 px-1 font-semibold">{r.mapIssue}</span>}</div>
      <div className="mt-1 flex flex-wrap items-center gap-1.5">
        <a href={`https://www.google.com/maps/search/${encodeURIComponent(r.address || r.client)}`} target="_blank" rel="noreferrer" className="inline-flex h-8 items-center gap-1 rounded-md border border-amber-400 px-2 font-semibold"><MapPin size={12} /> Google Maps</a>
        <input value={v} onChange={(e) => setV(e.target.value)} placeholder="Paste map link, lat, lng, or address" className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 px-2 text-slate-900" />
        <button onClick={save} disabled={busy || !v.trim()} className="h-8 rounded-md bg-[#112E5B] px-3 font-semibold text-white disabled:opacity-50">{busy ? <Loader2 size={12} className="animate-spin" /> : "Set"}</button>
      </div>
      {msg && <div className="mt-1">{msg}</div>}
    </li>
  );
}
