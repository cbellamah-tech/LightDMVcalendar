"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Star } from "lucide-react";
import { Btn, doAct, fmtDate, Input, NumInput, Pill, run, Select, toast, useBoot } from "@/components/crm/ui";
import { ListHead } from "@/components/crm/jb";

/* Route planner: fills each crew's days with nearby stops, sized by how long each job takes, keeping to the
   days clients asked for, then books it in one tap. Unfinished planned visits roll to the next workday. */

const hhmm = (m: number) => `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ""}`;

export default function RoutePlanner() {
  const { boot, reload } = useBoot();
  const [kind, setKind] = useState("unscheduled");
  const [start, setStart] = useState("");
  const [days, setDays] = useState<number | "">(30);
  const [r, setR] = useState<any>(null);
  const [busy, setBusy] = useState("");
  const [cfg, setCfg] = useState<any>(null);
  const owner = !!boot?.me.owner;
  const p = cfg ?? boot?.settings.planner ?? {};
  const plan = async () => { setBusy("plan"); const x = await run(() => doAct("route.plan", { kind, start: start || undefined, days: Number(days) || 30 })); setBusy(""); if (x) setR(x); };
  const book = async () => { if (!r || !confirm(`Book ${r.plan.days.reduce((n: number, d: any) => n + d.stops.length, 0)} visits on the schedule?`)) return; setBusy("book"); const x: any = await run(() => doAct("route.apply", { plan: r.plan })); setBusy(""); if (x) toast(`${x.booked} visits booked`); };
  const imp = async () => { setBusy("imp"); const x: any = await run(() => doAct("route.importLedger", { year: Number(boot!.today.slice(0, 4)) })); setBusy(""); if (x) toast(`${x.sheet}: ${x.takedownJobs} takedown jobs added, ${x.clientsMade} new clients, ${x.clientsUpdated} updated`); };
  const saveCfg = async () => { if (await run(() => doAct("settings.save", { settings: { planner: p } }), "Planner settings saved")) { setCfg(null); reload(); } };
  const crewName = useMemo(() => new Map((r?.crews ?? []).map((c: any) => [c.id, c.name])), [r]);
  if (!boot) return null;
  const bands: { upTo: number; minutes: number }[] = p.bands?.length ? p.bands : r?.settings.bands ?? [{ upTo: 1400, minutes: 30 }, { upTo: 2500, minutes: 60 }, { upTo: 4000, minutes: 90 }, { upTo: 6000, minutes: 120 }];
  const byDate = new Map<string, any[]>();
  for (const d of r?.plan.days ?? []) byDate.set(d.date, [...(byDate.get(d.date) ?? []), d]);
  return (
    <div>
      <ListHead title="Route Planner" actions={<>{owner && <Btn onClick={imp} disabled={!!busy}>{busy === "imp" ? "Importing…" : `Import paid customers (${boot.today.slice(0, 4)} Ledger)`}</Btn>}<Btn href="/crm/schedule">Back to Schedule</Btn></>} />
      <a href="/takedown" className="mb-4 block rounded-lg border border-[var(--crm-line)] bg-white p-3 text-[14px]"><b>Takedowns are planned on the Takedown page</b>: every holiday install this season, routes for each crew lead, the pick-up checklist and texts. This planner is for other open work.</a>
      <div className="grid gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
        <div className="space-y-4">
          <div className="rounded-lg border border-[var(--crm-line)] bg-white p-4">
            <h2 className="mb-3 text-[20px] font-bold">Plan</h2>
            <div className="space-y-3">
              <label className="block text-[13px] font-semibold">What to plan<Select value={kind} onValue={setKind} options={[{ id: "unscheduled", label: "Every open job with no visit" }]} /></label>
              <label className="block text-[13px] font-semibold">Start<Input type="date" value={start} onValue={setStart} /></label>
              <label className="block text-[13px] font-semibold">Days to fill<NumInput value={days} onValue={(v) => setDays(v === "" ? "" : Number(v))} /></label>
              <Btn kind="primary" className="w-full" onClick={plan} disabled={!!busy}>{busy === "plan" ? "Planning…" : "Plan Routes"}</Btn>
            </div>
          </div>
          <div className="rounded-lg border border-[var(--crm-line)] bg-white p-4">
            <h2 className="mb-1 text-[20px] font-bold">How long work takes</h2>
            <p className="mb-3 text-[13px] text-[var(--crm-muted)]">Time on site by job total, used when a job has no time of its own. The planner learns real times from the crews&apos; clocks as jobs are done.</p>
            <div className="space-y-2">
              {bands.map((b, i) => (
                <div key={i} className="flex items-center gap-2 text-[14px]"><span className="w-14 text-[var(--crm-muted)]">Up to $</span><NumInput className="!w-24" value={b.upTo} onValue={(v) => setCfg({ ...p, bands: bands.map((x, k) => (k === i ? { ...x, upTo: Number(v) || 0 } : x)) })} /><NumInput className="!w-20" value={b.minutes} onValue={(v) => setCfg({ ...p, bands: bands.map((x, k) => (k === i ? { ...x, minutes: Number(v) || 0 } : x)) })} /><span className="text-[var(--crm-muted)]">min</span></div>
              ))}
              <div className="flex items-center gap-2 text-[14px]"><span className="text-[var(--crm-muted)]">Bigger: add</span><NumInput className="!w-20" value={p.perThousandOver ?? 20} onValue={(v) => setCfg({ ...p, perThousandOver: Number(v) || 0 })} /><span className="text-[var(--crm-muted)]">min per $1,000</span></div>
              <div className="grid grid-cols-2 gap-2 pt-2">
                <label className="text-[13px] font-semibold">Day starts<Input value={p.dayStart ?? "08:30"} onValue={(v) => setCfg({ ...p, dayStart: v })} /></label>
                <label className="text-[13px] font-semibold">Hours a day<NumInput value={(p.dayMinutes ?? 540) / 60} onValue={(v) => setCfg({ ...p, dayMinutes: Math.round((Number(v) || 9) * 60) })} /></label>
                <label className="text-[13px] font-semibold">Most stops a day<NumInput value={p.maxStops ?? 10} onValue={(v) => setCfg({ ...p, maxStops: Number(v) || 10 })} /></label>
                <label className="text-[13px] font-semibold">Crews leave from<Input value={p.startAddress ?? ""} onValue={(v) => setCfg({ ...p, startAddress: v })} placeholder="Company address" /></label>
              </div>
              {owner && cfg && <Btn small kind="primary" onClick={saveCfg}>Save</Btn>}
            </div>
          </div>
          <Learned />
        </div>
        <div>
          {!r ? <div className="rounded-lg border border-dashed border-[#CFD3DA] bg-white p-10 text-center text-[14px] text-[var(--crm-muted)]">Pick what to plan and press Plan Routes. Nothing is booked until you press Book.<br />Crews come from Settings &gt; Team &gt; Crews; starred clients go first in their day.</div> : (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--crm-line)] bg-white p-4">
                <div className="flex-1 text-[14px]"><b>{r.plan.days.reduce((n: number, d: any) => n + d.stops.length, 0)} stops</b> over {byDate.size} day{byDate.size === 1 ? "" : "s"} with {r.crews.length} crew{r.crews.length === 1 ? "" : "s"}{r.plan.unplaced.length ? <> · <span className="text-[#D24232]">{r.plan.unplaced.length} didn&apos;t fit</span></> : null}{r.missingPoints ? <> · {r.missingPoints} addresses still being found on the map (plan again in a minute)</> : null}{!r.homeFound ? " · add the address crews leave from" : ""}</div>
                <Btn kind="primary" onClick={book} disabled={!!busy || !r.plan.days.length}>{busy === "book" ? "Booking…" : "Book These Visits"}</Btn>
              </div>
              {[...byDate.entries()].map(([date, crews]) => (
                <div key={date} className="rounded-lg border border-[var(--crm-line)] bg-white">
                  <div className="border-b border-[var(--crm-line)] px-4 py-3 text-[16px] font-bold">{fmtDate(date)}</div>
                  <div className="grid gap-0 divide-y divide-[var(--crm-line)] lg:grid-cols-2 lg:divide-x lg:divide-y-0">
                    {crews.map((d: any) => (
                      <div key={d.crewId} className="p-4">
                        <div className="mb-2 flex items-center justify-between"><b>{crewName.get(d.crewId) as string}</b><span className="text-[12px] text-[var(--crm-muted)]">{d.stops.length} stops · {hhmm(d.minutes)} · {d.driveMin} min driving</span></div>
                        <ol className="space-y-1.5 text-[14px]">
                          {d.stops.map((s: any, i: number) => { const x = r.info[s.id]; return (
                            <li key={s.id} className="flex gap-2"><span className="w-5 shrink-0 text-right font-bold text-[var(--crm-muted)]">{i + 1}</span><span className="min-w-0 flex-1"><Link href={`/crm/jobs/${s.id}`} className="font-semibold hover:underline">{x.starred && <Star size={12} className="mr-1 inline fill-amber-400 text-amber-400" />}{x.bin ? `${x.bin} · ` : ""}{x.clientName}</Link><span className="block truncate text-[12px] text-[var(--crm-muted)]">{s.start}–{s.end} · {x.minutes} min · {x.address}{x.window ? ` · asked: ${x.window}` : ""}</span></span></li>
                          ); })}
                        </ol>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
              {r.plan.unplaced.length > 0 && <div className="rounded-lg border border-[var(--crm-line)] bg-white p-4"><div className="mb-2 font-bold">Didn&apos;t fit</div><ul className="space-y-1 text-[14px]">{r.plan.unplaced.map((u: any) => <li key={u.id}><Link className="crm-link" href={`/crm/jobs/${u.id}`}>{r.info[u.id]?.clientName}</Link> · <span className="text-[var(--crm-muted)]">{u.why}</span> <Pill>{r.info[u.id]?.minutes} min</Pill></li>)}</ul></div>}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/** Real time on site from finished visits (crew checklists arrival to done, and clock-ins). The planner uses a
    band's learned minutes once it has 4 or more visits. */
function Learned() {
  const [t, setT] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const learn = async () => { setBusy(true); const x = await run(() => doAct("onsite.learn", {})); setBusy(false); if (x) setT(x); };
  const rows = (t?.rows ?? []).filter((r: any) => r.n > 0);
  return (
    <div className="rounded-lg border border-[var(--crm-line)] bg-white p-4">
      <h2 className="mb-1 text-[20px] font-bold">Learned time on site</h2>
      <p className="mb-3 text-[13px] text-[var(--crm-muted)]">From finished visits: crew checklists (arrival photo to done) and clock-ins. Once a size has 4 or more visits, the planner uses the real time instead of the number above. Updated every morning.</p>
      {!t ? <Btn small onClick={learn} disabled={busy}>{busy ? "Working…" : "Show learned times"}</Btn> : (
        <div className="space-y-3 text-[14px]">
          <div className="text-[13px] text-[var(--crm-muted)]">{t.samples} finished visits counted.</div>
          {!rows.length ? <div className="text-[var(--crm-muted)]">No finished visits with times yet.</div> : (
            <table className="w-full"><thead><tr className="text-left text-[12px] text-[var(--crm-muted)]"><th>Kind</th><th>Size</th><th className="text-right">Visits</th><th className="text-right">Real</th><th className="text-right">Set</th></tr></thead>
              <tbody>{rows.map((r: any, i: number) => <tr key={i} className="border-t border-[var(--crm-line)]"><td className="py-1 capitalize">{r.kind}</td><td>{r.label}</td><td className="text-right">{r.n}</td><td className={`text-right font-semibold ${r.n >= 4 ? "" : "text-[var(--crm-muted)]"}`}>{r.median} min</td><td className="text-right text-[var(--crm-muted)]">{r.set} min</td></tr>)}</tbody></table>
          )}
          {t.crews?.length > 0 && <div><div className="mb-1 text-[12px] font-bold uppercase text-[var(--crm-muted)]">By crew (1.00 = typical, lower is faster)</div>{t.crews.map((c: any) => <div key={c.crew} className="flex justify-between"><span>{c.crew}</span><span>{c.speed.toFixed(2)} · {c.n} visits</span></div>)}</div>}
        </div>
      )}
    </div>
  );
}
