"use client";

import { timesLabel, type TdTimes } from "@/lib/takedown/times";
import { ownLights } from "@/lib/sops";
import { binClass, binLabel } from "@/lib/takedown/constants";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, ChevronLeft, ChevronRight, Clock, List, Loader2, Map as MapIcon, MapPin, Navigation, Package, Route as RouteIcon, Wand2 } from "lucide-react";
import { api, NAVY } from "@/components/ui";

const SignMap = dynamic(() => import("@/components/SignMap"), { ssr: false });

/* The crew lead's day, laid out the way a field app's schedule is: a week strip, the day's visits in driving order
   (time, customer, address, status), a map, and one tap into each visit's checklist. The office picks a lead at the
   top to see exactly what that lead sees. */

type P = { lat: number; lng: number };
type Stop = {
  id: string; client: string; address: string; bin: string | null; start: string; end: string; driveMin: number; title: string;
  pieces: number; partial: boolean; status: "todo" | "started" | "done"; pt: P | null; photo: string | null; ask?: string | null; times?: TdTimes;
};
type Day = { date: string; home: P | null; startAddress: string; days: { date: string; n: number }[]; driveMin: number; minutes: number; stops: Stop[] };
type Lead = { id: string; name: string; color?: string; on?: boolean; dayRate?: number };
type Login = { userId: string; name: string; pin: string | null; hasPin: boolean };
type Resp = { lead: Lead | null; leads: Lead[]; office: boolean; day: Day | null; logins?: Login[] | null; all?: boolean; crews?: { lead: Lead; day: Day }[] };

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const etToday = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
const addDays = (d: string, n: number) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const dowOf = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const longDay = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" });
const ampm = (hm: string) => { if (!hm) return ""; const [h, m] = hm.split(":").map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`; };
const mins = (a: string, b: string) => { const f = (x: string) => { const [h, m] = x.split(":").map(Number); return h * 60 + m; }; return a && b ? f(b) - f(a) : 0; };
const hrs = (m: number) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`);
const mapsTo = (addr: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(addr)}&travelmode=driving`;

export default function RoutePage() {
  const [date, setDate] = useState("");
  const [leadId, setLeadId] = useState("");
  const [d, setD] = useState<Resp | null>(null);
  const [view, setView] = useState<"list" | "map">("list");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [me, setMe] = useState<P | null>(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    setDate(q.get("date") || etToday());
    setLeadId(q.get("lead") || "");
  }, []);
  const load = useCallback(() => {
    if (!date) return;
    api<Resp>(`/api/route?date=${date}${leadId ? `&lead=${encodeURIComponent(leadId)}` : ""}`).then((r) => { setD(r); setErr(""); }).catch((e) => setErr(e.message));
  }, [date, leadId]);
  useEffect(() => { load(); const t = setInterval(load, 60_000); return () => clearInterval(t); }, [load]);
  useEffect(() => {
    if (!navigator.geolocation) return;
    const w = navigator.geolocation.watchPosition((p) => setMe({ lat: p.coords.latitude, lng: p.coords.longitude }), () => {}, { enableHighAccuracy: false, maximumAge: 60_000 });
    return () => navigator.geolocation.clearWatch(w);
  }, []);

  const day = d?.day;
  const stops = day?.stops ?? [];
  const left = stops.filter((s) => s.status !== "done");
  const next = stops.find((s) => s.status === "started") ?? stops.find((s) => s.status === "todo");
  const workDays = useMemo(() => {
    const m = new Map<string, number>();
    for (const dd of d?.all ? (d.crews ?? []).map((c) => c.day) : day ? [day] : []) for (const x of dd.days ?? []) m.set(x.date, (m.get(x.date) ?? 0) + x.n);
    return m;
  }, [d, day]);
  const weekStart = date ? addDays(date, -((dowOf(date) + 6) % 7)) : "";
  const week = weekStart ? Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)) : [];
  const color = d?.lead?.color || NAVY;

  async function reorder() {
    setBusy("order"); setErr("");
    const go = async (p: P | null) => {
      try { const r = await api<{ day: Day }>("/api/route", { method: "POST", json: { action: "reorder", date, lead: d?.lead?.id, ...(p ?? {}) } }); setD((x) => (x ? { ...x, day: r.day } : x)); }
      catch (e: any) { setErr(e.message); } finally { setBusy(""); }
    };
    if (!navigator.geolocation) return go(me);
    navigator.geolocation.getCurrentPosition((p) => go({ lat: p.coords.latitude, lng: p.coords.longitude }), () => go(me), { enableHighAccuracy: true, timeout: 8000 });
  }
  // Google Maps takes the destination plus up to 9 stops on the way, from wherever the phone is.
  const navigateAll = () => {
    const rest = left.filter((s) => s.address);
    if (!rest.length) return;
    const dest = rest[Math.min(rest.length, 10) - 1];
    const way = rest.slice(0, Math.min(rest.length, 10) - 1).map((s) => s.address).join("|");
    window.open(`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(dest.address)}${way ? `&waypoints=${encodeURIComponent(way)}` : ""}&travelmode=driving`, "_blank");
  };

  if (!d) return <div className="flex gap-2 p-6 text-slate-500">{err || <><Loader2 className="animate-spin" /> Loading your route...</>}</div>;

  return (
    <div className="mx-auto max-w-xl pb-24">
      {/* Header */}
      <div className="sticky top-0 z-10 border-b border-slate-200 bg-white">
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <div className="min-w-0">
            <h1 className="text-[22px] font-extrabold leading-tight" style={{ color: NAVY }}>Schedule</h1>
            <div className="text-sm text-slate-500">{date ? longDay(date) : ""}</div>
          </div>
          {d.office && d.leads.length > 0 ? (
            <label className="text-right text-xs text-slate-500">Viewing as
              <select value={d.all ? "all" : d.lead?.id ?? ""} onChange={(e) => { setLeadId(e.target.value); localStorage.setItem("route-lead", e.target.value); }}
                className="mt-0.5 block h-10 rounded-lg border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-800">
                <option value="all">View all</option>
                {d.leads.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
            </label>
          ) : d.lead ? <span className="rounded-full px-3 py-1 text-sm font-bold text-white" style={{ background: color }}>{d.lead.name}</span> : null}
        </div>
        {/* Week strip */}
        <div className="flex items-center gap-1 px-2 pb-2 pt-3">
          <button aria-label="Last week" onClick={() => setDate(addDays(date, -7))} className="flex h-10 w-8 items-center justify-center text-slate-500"><ChevronLeft size={18} /></button>
          {week.map((w) => {
            const sel = w === date, n = workDays.get(w), isToday = w === etToday();
            return (
              <button key={w} onClick={() => setDate(w)} className={`flex h-14 flex-1 flex-col items-center justify-center rounded-xl text-xs ${sel ? "text-white" : "text-slate-700"}`} style={sel ? { background: NAVY } : undefined}>
                <span className={sel ? "text-white/80" : "text-slate-500"}>{DOW[dowOf(w)]}</span>
                <span className={`text-base font-bold ${isToday && !sel ? "underline underline-offset-2" : ""}`}>{Number(w.slice(8))}</span>
                <span className={`mt-0.5 h-1.5 w-1.5 rounded-full ${n ? (sel ? "bg-white" : "") : "bg-transparent"}`} style={n && !sel ? { background: color } : undefined} />
              </button>
            );
          })}
          <button aria-label="Next week" onClick={() => setDate(addDays(date, 7))} className="flex h-10 w-8 items-center justify-center text-slate-500"><ChevronRight size={18} /></button>
        </div>
      </div>

      {d.logins && d.logins.length > 0 && <LeadLogins logins={d.logins} set={(l) => setD((x) => (x ? { ...x, logins: l } : x))} />}

      {d.all && <AllCrews crews={d.crews ?? []} date={date} view={view} setView={setView} me={me} pick={(id) => { setLeadId(id); localStorage.setItem("route-lead", id); }} goDate={setDate} />}

      {!d.lead && !d.all && <p className="m-4 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">You&apos;re not set up as a crew lead yet. Ask the office to add you under Takedown routes, Leads.</p>}

      {d.lead && day && (
        <div className="space-y-3 p-4">
          {/* Day summary */}
          {stops.length > 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex items-center justify-between text-sm">
                <span className="font-bold text-slate-900">{stops.length} visit{stops.length === 1 ? "" : "s"}</span>
                <span className="text-slate-500">{stops.length - left.length} of {stops.length} done</span>
              </div>
              <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${((stops.length - left.length) / stops.length) * 100}%` }} /></div>
              <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
                <span className="flex items-center gap-1"><Clock size={12} /> {ampm(stops[0].start)} to {ampm(stops[stops.length - 1].end)}</span>
                <span className="flex items-center gap-1"><RouteIcon size={12} /> {hrs(day.driveMin)} driving</span>
                {day.startAddress && <span className="flex items-center gap-1"><MapPin size={12} /> Starts at the shop</span>}
                {d.lead.dayRate ? <span className="font-bold text-emerald-700">Day pay ${d.lead.dayRate}</span> : null}
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button onClick={navigateAll} disabled={!left.length} className="flex h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-bold text-white disabled:opacity-50" style={{ background: NAVY }}><Navigation size={16} /> Start driving</button>
                <button onClick={reorder} disabled={!!busy || left.length < 2} className="flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-300 text-sm font-bold text-slate-800 disabled:opacity-50">
                  {busy === "order" ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />} Best order
                </button>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
              No visits {date === etToday() ? "today" : "this day"}.
              {(() => { const nx = (day.days ?? []).find((x) => x.date > date); return nx ? <button onClick={() => setDate(nx.date)} className="mt-2 block w-full font-semibold text-[#112E5B] underline">Next work day: {longDay(nx.date)}</button> : null; })()}
            </div>
          )}
          {err && <p className="text-sm text-red-600">{err}</p>}

          {stops.length > 0 && (
            <div className="flex rounded-lg bg-slate-100 p-1 text-sm font-semibold">
              {([["list", "List", List], ["map", "Map", MapIcon]] as const).map(([k, l, I]) => (
                <button key={k} onClick={() => setView(k)} className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md ${view === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}><I size={15} /> {l}</button>
              ))}
            </div>
          )}

          {view === "map" && stops.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-slate-200">
              <SignMap height={420} fitKey={`${date}|${d.lead.id}|${stops.length}`} me={me}
                points={[
                  ...(day.home ? [{ id: "home", lat: day.home.lat, lng: day.home.lng, color: "#475569", label: "Shop", num: "S" }] : []),
                  ...stops.filter((s) => s.pt).map((s, i) => ({ id: s.id, lat: s.pt!.lat, lng: s.pt!.lng, color: s.status === "done" ? "#10B981" : s.status === "started" ? "#2563EB" : color, label: s.client, num: String(stops.indexOf(s) + 1 || i + 1), popup: `${s.client}<br>${s.address}` })),
                ]}
                line={[...(day.home ? [[day.home.lat, day.home.lng] as [number, number]] : []), ...stops.filter((s) => s.pt).map((s) => [s.pt!.lat, s.pt!.lng] as [number, number])]}
                onPick={(id) => { if (id !== "home") window.location.href = `/jobs/${id}`; }} />
            </div>
          )}

          {view === "list" && (
            <div className="space-y-2">
              {stops.map((s, i) => <VisitCard key={s.id} s={s} n={i + 1} next={next?.id === s.id} color={color} />)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* Owners only: the crew leads' sign-ins. Each lead signs in with their name and this PIN and sees only their own
   jobs and route. New PINs show until an owner taps "Hide PINs". */
function LeadLogins({ logins, set }: { logins: Login[]; set: (l: Login[]) => void }) {
  const [open, setOpen] = useState(() => logins.some((l) => l.pin));
  const [busy, setBusy] = useState("");
  const act = async (json: Record<string, string>) => {
    setBusy(json.userId || json.action);
    try { const r = await api<{ logins: Login[] }>("/api/route", { method: "POST", json }); set(r.logins); } finally { setBusy(""); }
  };
  const shown = logins.some((l) => l.pin);
  return (
    <div className="mx-4 mt-4 rounded-xl border border-slate-200 bg-white">
      <button onClick={() => setOpen(!open)} className="flex w-full items-center justify-between px-3 py-2.5 text-left text-sm">
        <span className="font-bold text-slate-900">Crew lead logins</span>
        <span className="text-xs text-slate-500">{logins.length} leads {open ? "▲" : "▼"}</span>
      </button>
      {open && (
        <div className="border-t border-slate-100 px-3 pb-3">
          <p className="py-2 text-xs text-slate-500">Each lead goes to <b>light-dm-vcalendar.vercel.app</b>, taps their name and types the PIN. They only see their own jobs and route.</p>
          <div className="divide-y divide-slate-100">
            {logins.map((l) => (
              <div key={l.userId} className="flex items-center justify-between gap-2 py-2">
                <span className="text-sm font-semibold text-slate-900">{l.name}</span>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-base font-bold tracking-widest text-slate-900">{l.pin ?? (l.hasPin ? "PIN set" : "")}</span>
                  <button onClick={() => act({ action: "newPin", userId: l.userId })} disabled={!!busy} className="h-8 rounded-lg border border-slate-300 px-2 text-xs font-semibold text-slate-700 disabled:opacity-50">
                    {busy === l.userId ? "..." : "New PIN"}
                  </button>
                </span>
              </div>
            ))}
          </div>
          {shown && <button onClick={() => act({ action: "hidePins" })} disabled={!!busy} className="mt-2 h-9 w-full rounded-lg border border-slate-300 text-xs font-semibold text-slate-700">Hide PINs (they keep working)</button>}
        </div>
      )}
    </div>
  );
}

/* Owners' "View all": every crew's day on one screen, one colored section per lead, and one map with all of them. */
function AllCrews({ crews, date, view, setView, me, pick, goDate }: {
  crews: { lead: Lead; day: Day }[]; date: string; view: "list" | "map"; setView: (v: "list" | "map") => void; me: P | null; pick: (id: string) => void; goDate: (d: string) => void;
}) {
  const working = crews.filter((c) => c.day.stops.length);
  const all = working.flatMap((c) => c.day.stops);
  const done = all.filter((s) => s.status === "done").length;
  if (!working.length) {
    const nx = crews.flatMap((c) => c.day.days.map((x) => x.date)).filter((x) => x > date).sort()[0];
    return (
      <div className="m-4 rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">
        No crews out {date === etToday() ? "today" : "this day"}.
        {nx && <button onClick={() => goDate(nx)} className="mt-2 block w-full font-semibold text-[#112E5B] underline">Next work day: {longDay(nx)}</button>}
      </div>
    );
  }
  const home = working.find((c) => c.day.home)?.day.home ?? null;
  return (
    <div className="space-y-3 p-4">
      <div className="rounded-xl border border-slate-200 bg-white p-3">
        <div className="flex items-center justify-between text-sm">
          <span className="font-bold text-slate-900">{working.length} crew{working.length === 1 ? "" : "s"} · {all.length} visits</span>
          <span className="text-slate-500">{done} of {all.length} done</span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-500" style={{ width: `${all.length ? (done / all.length) * 100 : 0}%` }} /></div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {working.map(({ lead, day }) => {
            const left = day.stops.filter((s) => s.status !== "done").length;
            return (
              <button key={lead.id} onClick={() => pick(lead.id)} className="rounded-lg border border-slate-200 p-2 text-left">
                <div className="flex items-center gap-1.5 text-sm font-bold text-slate-900"><span className="h-2.5 w-2.5 rounded-full" style={{ background: lead.color || NAVY }} /> {lead.name}</div>
                <div className="text-xs text-slate-500">{day.stops.length - left}/{day.stops.length} done · until {ampm(day.stops[day.stops.length - 1].end)}</div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex rounded-lg bg-slate-100 p-1 text-sm font-semibold">
        {([["list", "List", List], ["map", "Map", MapIcon]] as const).map(([k, l, I]) => (
          <button key={k} onClick={() => setView(k)} className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-md ${view === k ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"}`}><I size={15} /> {l}</button>
        ))}
      </div>

      {view === "map" && (
        <div className="overflow-hidden rounded-xl border border-slate-200">
          <SignMap height={480} fitKey={`all|${date}|${all.length}`} me={me}
            points={[
              ...(home ? [{ id: "home", lat: home.lat, lng: home.lng, color: "#475569", label: "Shop", num: "S" }] : []),
              ...working.flatMap(({ lead, day }) => day.stops.map((s, i) => ({ s, i, lead }))).filter((x) => x.s.pt).map(({ s, i, lead }) => ({
                id: s.id, lat: s.pt!.lat, lng: s.pt!.lng, color: s.status === "done" ? "#10B981" : lead.color || NAVY, label: `${lead.name}: ${s.client}`, num: String(i + 1),
                popup: `${lead.name} #${i + 1}<br>${s.client}<br>${s.address}`,
              })),
            ]}
            onPick={(id) => { if (id !== "home") window.location.href = `/jobs/${id}`; }} />
        </div>
      )}

      {view === "list" && working.map(({ lead, day }) => {
        const next = day.stops.find((s) => s.status === "started") ?? day.stops.find((s) => s.status === "todo");
        return (
          <div key={lead.id} className="space-y-2">
            <button onClick={() => pick(lead.id)} className="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-white" style={{ background: lead.color || NAVY }}>
              <span className="font-bold">{lead.name}</span>
              <span className="text-xs text-white/85">{day.stops.length} visits{lead.dayRate ? ` · $${lead.dayRate}/day` : ""} · {ampm(day.stops[0].start)} to {ampm(day.stops[day.stops.length - 1].end)} · {hrs(day.driveMin)} driving</span>
            </button>
            {day.stops.map((s, i) => <VisitCard key={s.id} s={s} n={i + 1} next={next?.id === s.id} color={lead.color || NAVY} />)}
          </div>
        );
      })}
    </div>
  );
}

function VisitCard({ s, n, next, color }: { s: Stop; n: number; next: boolean; color: string }) {
  const bar = s.status === "done" ? "#10B981" : s.status === "started" ? "#2563EB" : next ? color : "#CBD5E1";
  return (
    <div className={`relative overflow-hidden rounded-xl border bg-white ${next ? "border-slate-300 shadow-sm" : "border-slate-200"}`}>
      <div className="absolute inset-y-0 left-0 w-1.5" style={{ background: bar }} />
      <Link href={`/jobs/${s.id}`} className="flex gap-3 p-3 pl-4">
        <div className="w-[70px] shrink-0">
          <div className={`whitespace-nowrap text-sm font-bold ${s.status === "done" ? "text-slate-400" : "text-slate-900"}`}>{ampm(s.start)}</div>
          <div className="text-xs text-slate-500">{hrs(Math.max(0, mins(s.start, s.end)))}</div>
          <div className="mt-1.5 flex h-6 w-6 items-center justify-center rounded-full text-xs font-black text-white" style={{ background: bar === "#CBD5E1" ? "#94A3B8" : bar }}>
            {s.status === "done" ? <CheckCircle2 size={14} /> : n}
          </div>
        </div>
        <div className="min-w-0 flex-1">
          {next && <div className="mb-0.5 text-[11px] font-bold uppercase tracking-wide" style={{ color }}>{s.status === "started" ? "In progress" : "Next up"}</div>}
          <div className={`truncate text-[15px] font-bold ${s.status === "done" ? "text-slate-400 line-through" : "text-slate-900"}`}>{s.client}</div>
          <div className="truncate text-sm text-slate-600">{s.address || "No address"}</div>
          <div className="mt-1 flex flex-wrap items-center gap-1 text-xs">
            <span className="rounded bg-slate-100 px-1.5 py-0.5 font-semibold text-slate-700">Takedown</span>
            {ownLights(s.title) ? <span className="rounded px-1.5 py-0.5 font-bold bg-sky-100 text-sky-900">Leave lights</span> : s.bin && <span className={`flex items-center gap-0.5 rounded px-1.5 py-0.5 font-bold ${binClass(s.bin)}`}><Package size={11} /> {binLabel(s.bin)}</span>}
            {s.ask && <span className="rounded bg-violet-50 px-1.5 py-0.5 font-semibold text-violet-800">{s.ask}</span>}
            {s.partial && <span className="rounded bg-amber-50 px-1.5 py-0.5 font-semibold text-amber-800">Partly installed</span>}
            {s.status === "done" && <span className="rounded bg-emerald-50 px-1.5 py-0.5 font-semibold text-emerald-700">Completed</span>}
            {s.status === "started" && <span className="rounded bg-blue-50 px-1.5 py-0.5 font-semibold text-blue-700">In progress</span>}
          </div>
          {timesLabel(s.times) && <div className="mt-1 text-xs font-semibold text-slate-600">{timesLabel(s.times)}</div>}
        </div>
        {s.photo && <img src={s.photo} alt="" loading="lazy" className="h-16 w-16 shrink-0 rounded-lg border border-slate-200 object-cover" />}
      </Link>
      {s.status !== "done" && s.address && (
        <div className="flex border-t border-slate-100 text-sm font-semibold">
          {s.driveMin > 0 && <span className="flex flex-1 items-center gap-1 px-4 py-2 text-xs font-medium text-slate-500"><RouteIcon size={12} /> {hrs(s.driveMin)} drive</span>}
          <a href={mapsTo(s.address)} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 px-4 py-2 text-[#112E5B]"><Navigation size={14} /> Directions</a>
        </div>
      )}
    </div>
  );
}
