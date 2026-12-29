"use client";

import { useMemo, useState } from "react";
import { Avatar, Btn, Card, delRec, fmtDate, hours, Loading, PageHead, Pill, run, saveRec, Select, Table, useBoot, useView, doAct, fmt$ } from "@/components/crm/ui";
import { TimeDialog } from "@/components/crm/TimeDialog";

const addDays = (ymd: string, n: number) => { const d = new Date(ymd + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export default function Timesheets() {
  const { boot } = useBoot();
  const [week, setWeek] = useState(() => { const t = boot!.today; const d = new Date(t + "T12:00:00Z"); return addDays(t, -d.getUTCDay()); });
  const [who, setWho] = useState("");
  const [open, setOpen] = useState(false);
  const { data, reload } = useView<any[]>("time", { from: week, to: addDays(week, 6) });
  const days = [...Array(7)].map((_, i) => addDays(week, i));
  const members = boot!.members.filter((m) => m.active && (!who || m.id === who));
  const grid = useMemo(() => members.map((m) => ({ m, per: days.map((d) => (data ?? []).filter((x) => x.memberId === m.id && x.date === d).reduce((a, x) => a + x.minutes, 0)) })), [data, members, days]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!data) return <Loading />;
  const rows = data.filter((x) => !who || x.memberId === who);
  return (
    <div>
      <PageHead title="Timesheets" sub="Clock in from My work, or add time here or on a job. Labor cost feeds job costing." actions={<>{(boot!.me.owner || (boot!.me.perms?.books ?? 0) >= 1) && <Btn href="/crm/timesheets/pay">Crew Pay</Btn>}<Btn href="/crm/work">My time clock</Btn><Btn kind="primary" onClick={() => setOpen(true)}>Add time</Btn></>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Btn small onClick={() => setWeek(addDays(week, -7))}>←</Btn>
        <div className="text-[15px] font-bold">Week of {fmtDate(week, true)}</div>
        <Btn small onClick={() => setWeek(addDays(week, 7))}>→</Btn>
        <div className="ml-auto w-56"><Select value={who} onValue={setWho} options={boot!.members.map((m) => ({ id: m.id, label: m.name }))} placeholder="Everyone" /></div>
      </div>
      <Card pad={false} className="mb-5">
        <div className="overflow-x-auto">
          <table className="w-full text-[14px]">
            <thead><tr className="border-b border-slate-200 text-[12px] uppercase text-[var(--crm-muted)]"><th className="px-3 py-2 text-left">Person</th>{days.map((d) => <th key={d} className="px-3 py-2 text-right">{new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", day: "numeric" })}</th>)}<th className="px-3 py-2 text-right">Total</th><th className="px-3 py-2 text-right">Cost</th></tr></thead>
            <tbody>
              {grid.map(({ m, per }) => { const tot = per.reduce((a, b) => a + b, 0); return (
                <tr key={m.id} className="border-b border-slate-100">
                  <td className="px-3 py-2"><span className="flex items-center gap-2"><Avatar m={m} />{m.name}</span></td>
                  {per.map((p, i) => <td key={i} className={`px-3 py-2 text-right tabular-nums ${p ? "" : "text-slate-300"}`}>{p ? hours(p) : "–"}</td>)}
                  <td className="px-3 py-2 text-right font-bold tabular-nums">{hours(tot)}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-[var(--crm-muted)]">{m.costRate ? fmt$((tot / 60) * m.costRate) : ""}</td>
                </tr>); })}
            </tbody>
          </table>
        </div>
      </Card>
      <Card title="Entries" pad={false}>
        <Table rows={rows} empty="No time this week." columns={[
          { key: "date", label: "Date", render: (x) => fmtDate(x.date) },
          { key: "memberId", label: "Who", render: (x) => boot!.members.find((m) => m.id === x.memberId)?.name },
          { key: "job", label: "Job", render: (x) => (x.jobId ? <a className="crm-accent-text hover:underline" href={`/crm/jobs/${x.jobId}`}>#{x.jobNum} {x.jobTitle}</a> : <span className="text-[var(--crm-muted)]">General</span>) },
          { key: "span", label: "Clock", hideSm: true, render: (x) => (x.start ? `${new Date(x.start).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}–${x.end ? new Date(x.end).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "now"}` : "Entered") },
          { key: "minutes", label: "Time", align: "right", render: (x) => (x.start && !x.end ? <Pill tone="green">Clocked in</Pill> : hours(x.minutes)) },
          { key: "approved", label: "", render: (x) => (x.approved ? <Pill tone="green">Approved</Pill> : <Btn small kind="ghost" onClick={async () => { await run(() => saveRec("time", { ...x, jobNum: undefined, jobTitle: undefined, approved: true })); reload(); }}>Approve</Btn>) },
          { key: "x", label: "", render: (x) => <span className="flex gap-1">{x.start && !x.end && <Btn small onClick={async () => { await run(() => doAct("time.clockOut", { id: x.id }), "Clocked out"); reload(); }}>Clock out</Btn>}<Btn small kind="ghost" onClick={async () => { if (confirm("Delete this entry?")) { await run(() => delRec("time", x.id)); reload(); } }}>Delete</Btn></span> },
        ]} />
      </Card>
      <TimeDialog open={open} onClose={() => setOpen(false)} onSaved={reload} />
    </div>
  );
}
