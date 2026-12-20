"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { ArrowDown, ArrowUp, ChevronLeft, Columns3, Download, X } from "lucide-react";
import { FilterPill, downloadCsv } from "@/components/crm/jb";
import { call, ErrorBox, fmt$, fmtDate, Loading, useBoot } from "@/components/crm/ui";
import { REPORT_SECTIONS, type RChart, type RCol, type ROverview, type RResult } from "@/lib/crm/reportList";

/* One screen draws every report: title and date range, chart cards, the overview card, filter pills,
   "Edit columns", export, and a sortable table with totals. Hidden columns are remembered per report. */

const PAGE = 50;

function ranges(today: string) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const ymd = (yy: number, mm: number, dd: number) => new Date(Date.UTC(yy, mm - 1, dd)).toISOString().slice(0, 10);
  const back = (n: number) => { const d = new Date(today + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  return {
    "Last 30 days": [back(30), today], "This month": [ymd(y, m, 1), ymd(y, m + 1, 0)], "Last month": [ymd(y, m - 1, 1), ymd(y, m, 0)],
    "This year": [ymd(y, 1, 1), ymd(y, 12, 31)], "Last year": [ymd(y - 1, 1, 1), ymd(y - 1, 12, 31)], "Last 12 months": [back(365), today], "All time": ["2000-01-01", ymd(y + 5, 12, 31)],
  } as Record<string, [string, string]>;
}

const cell = (c: RCol, v: any) => {
  if (v == null || v === "") return "";
  if (c.type === "money") return fmt$(Number(v));
  if (c.type === "date") return fmtDate(String(v), true);
  if (c.type === "pct") return `${Number(v)}%`;
  if (c.type === "hours") return `${Number(v).toFixed(2)}`;
  return String(v);
};

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const { boot } = useBoot();
  const def = REPORT_SECTIONS.flatMap((s) => s.reports).find((r) => r.id === id);
  const R = useMemo(() => ranges(boot!.today), [boot]);
  const [preset, setPreset] = useState("Last 30 days");
  const [from, setFrom] = useState(R["Last 30 days"][0]);
  const [to, setTo] = useState(R["Last 30 days"][1]);
  const [basis, setBasis] = useState("accrual");
  const [data, setData] = useState<RResult | null>(null);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState<{ key: string; dir: 1 | -1 } | null>(null);
  const [page, setPage] = useState(0);
  const [hidden, setHidden] = useState<Record<string, boolean> | null>(null);
  const [drawer, setDrawer] = useState(false);

  useEffect(() => {
    setError("");
    const q = new URLSearchParams({ name: id, from, to, basis });
    call<RResult>(`/api/crm/report?${q}`).then((d) => { setData(d); setPage(0); }).catch((e) => setError(e.message));
  }, [id, from, to, basis]);
  useEffect(() => {
    if (!data) return;
    let saved: Record<string, boolean> | null = null;
    try { saved = JSON.parse(localStorage.getItem(`crm:report-cols:${id}`) || "null"); } catch {}
    setHidden(saved ?? Object.fromEntries(data.columns.map((c) => [c.key, !!c.hidden])));
  }, [data, id]);
  const setHide = (h: Record<string, boolean>) => { setHidden(h); try { localStorage.setItem(`crm:report-cols:${id}`, JSON.stringify(h)); } catch {} };

  if (!def) return <ErrorBox error="That report doesn't exist." />;
  const cols = data && hidden ? data.columns.filter((c) => !hidden[c.key]) : [];
  const rows = (data?.rows ?? []).filter((r) => Object.entries(filters).every(([k, v]) => !v || String(r[k] ?? "") === v));
  const sorted = sort ? [...rows].sort((a, b) => { const x = a[sort.key], y = b[sort.key]; return (typeof x === "number" && typeof y === "number" ? x - y : String(x ?? "").localeCompare(String(y ?? ""))) * sort.dir; }) : rows;
  const shown = sorted.slice(page * PAGE, page * PAGE + PAGE);
  const pages = Math.max(1, Math.ceil(sorted.length / PAGE));
  const hasTotals = cols.some((c) => c.total);
  const total = (c: RCol) => Math.round(rows.reduce((a, r) => a + (Number(r[c.key]) || 0), 0) * 100) / 100;
  const exportCsv = () => data && downloadCsv(`${id}-${from}-${to}.csv`, [cols.map((c) => c.label), ...sorted.map((r) => cols.map((c) => (c.type === "money" || c.type === "num" || c.type === "hours" || c.type === "pct" ? r[c.key] : r[c.key] ?? ""))) ]);

  return (
    <div>
      <Link href="/crm/reports" className="mb-2 inline-flex items-center gap-1 text-[14px] font-semibold text-[#1D4380] hover:underline"><ChevronLeft size={15} /> Back to Reports</Link>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-[28px] font-black leading-[1.08] sm:text-[36px]">{data?.title || def.title}</h1>
          {data && !data.noDates && <div className="mt-1 text-[14px] text-[var(--crm-muted)]">{data.dateLabel || "Within"} {fmtDate(from, true)} – {fmtDate(to, true)}</div>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => setDrawer(true)} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#CFD3DA] bg-white px-4 text-[14px] font-semibold text-[#1D4380] hover:bg-[#EEECE7]"><Columns3 size={15} /> Edit columns</button>
          <button onClick={exportCsv} className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[#112E5B] px-4 text-[14px] font-semibold text-white hover:bg-[#0B1F3D]"><Download size={15} /> Export</button>
        </div>
      </div>
      <ErrorBox error={error} />
      {!data && !error && <Loading />}
      {data && (
        <>
          {data.charts && data.charts.length > 0 && <div className="mb-5 grid gap-3 lg:grid-cols-2">{data.charts.map((c, i) => <ChartCard key={i} c={c} />)}</div>}
          {data.overview && <OverviewCard o={data.overview} />}
          {data.note && <div className="mb-3 text-[14px] text-[var(--crm-muted)]">{data.note}</div>}
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {!data.noDates && (
              <FilterPill label={data.dateLabel || "Dates"} value={preset} onChange={(v) => { setPreset(v); if (R[v]) { setFrom(R[v][0]); setTo(R[v][1]); } }}
                options={[...Object.keys(R), "Custom"].map((k) => ({ id: k, label: k }))} />
            )}
            {!data.noDates && preset === "Custom" && (
              <span className="flex items-center gap-1.5 text-[14px]">
                <input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} className="h-10 rounded-lg border border-[#CFD3DA] px-3" />
                <span className="text-[var(--crm-muted)]">to</span>
                <input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} className="h-10 rounded-lg border border-[#CFD3DA] px-3" />
              </span>
            )}
            {data.options?.basis && (
              <div className="inline-flex h-10 overflow-hidden rounded-full border border-[var(--crm-line)] text-[14px]">
                {["accrual", "cash"].map((b) => <button key={b} onClick={() => setBasis(b)} className={`px-4 ${basis === b ? "bg-[#DCDAD5] text-[var(--crm-ink)]" : "bg-white text-[var(--crm-ink)]"}`}>{b === "accrual" ? "Accrual" : "Cash"}</button>)}
              </div>
            )}
            {(data.filters ?? []).map((f) => {
              const vals = [...new Set((data.rows ?? []).map((r) => String(r[f.key] ?? "")).filter(Boolean))].sort();
              return <FilterPill key={f.key} label={f.label} value={filters[f.key] || ""} onChange={(v) => { setFilters({ ...filters, [f.key]: v }); setPage(0); }} options={[{ id: "", label: "All" }, ...vals.map((v) => ({ id: v, label: v, count: data.rows.filter((r) => String(r[f.key] ?? "") === v).length }))]} />;
            })}
          </div>
          <div className="mb-2 text-[14px] text-[var(--crm-muted)]">{sorted.length} {sorted.length === 1 ? "result" : "results"}</div>
          <div className="overflow-x-auto rounded-lg border border-[var(--crm-line)] bg-white">
            <table className="w-full min-w-max text-[14px]">
              <thead>
                <tr className="border-b border-[var(--crm-line)] bg-[#F7F7F4] text-left">
                  {cols.map((c) => {
                    const num = ["money", "num", "pct", "hours"].includes(c.type || "");
                    const on = sort?.key === c.key;
                    return (
                      <th key={c.key} className={`whitespace-nowrap px-3 py-2.5 text-[13px] font-bold text-[var(--crm-text)] ${num ? "text-right" : ""}`}>
                        <button onClick={() => setSort(on ? (sort!.dir === 1 ? { key: c.key, dir: -1 } : null) : { key: c.key, dir: 1 })} className="inline-flex items-center gap-1 hover:text-[var(--crm-ink)]">
                          {c.label}{on && (sort!.dir === 1 ? <ArrowUp size={13} /> : <ArrowDown size={13} />)}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody>
                {shown.length === 0 && <tr><td colSpan={cols.length || 1} className="px-3 py-10 text-center text-[var(--crm-muted)]">No results for this range.</td></tr>}
                {shown.map((r, i) => (
                  <tr key={i} className="border-b border-slate-100 last:border-0 hover:bg-[#EEECE7]">
                    {cols.map((c) => {
                      const num = ["money", "num", "pct", "hours"].includes(c.type || "");
                      const v = cell(c, r[c.key]);
                      return <td key={c.key} className={`whitespace-nowrap px-3 py-2.5 ${num ? "text-right tabular-nums" : ""} ${c.type === "money" && Number(r[c.key]) < 0 ? "text-rose-700" : ""}`}>{c.link && r[c.link] ? <Link href={r[c.link]} className="font-semibold text-[#1D4380] hover:underline">{v || "—"}</Link> : v}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
              {hasTotals && rows.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-[var(--crm-line)] bg-[#F7F7F4] font-bold">
                    {cols.map((c, i) => <td key={c.key} className={`whitespace-nowrap px-3 py-2.5 ${c.total ? "text-right tabular-nums" : ""}`}>{c.total ? cell(c, total(c)) : i === 0 ? "Totals" : ""}</td>)}
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
          {pages > 1 && (
            <div className="mt-3 flex items-center justify-end gap-2 text-[14px]">
              <button disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded-lg border border-[#CFD3DA] bg-white px-3 py-1.5 font-semibold disabled:opacity-40">Previous</button>
              <span className="text-[var(--crm-muted)]">Page {page + 1} of {pages}</span>
              <button disabled={page >= pages - 1} onClick={() => setPage(page + 1)} className="rounded-lg border border-[#CFD3DA] bg-white px-3 py-1.5 font-semibold disabled:opacity-40">Next</button>
            </div>
          )}
        </>
      )}
      {drawer && data && hidden && (
        <div className="fixed inset-0 z-50 flex justify-end bg-black/30" onClick={() => setDrawer(false)}>
          <div className="flex h-full w-full max-w-sm flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Edit columns">
            <div className="flex items-center justify-between border-b border-[var(--crm-line)] px-5 py-4"><h2 className="text-[18px] font-extrabold">Edit columns</h2><button aria-label="Close" onClick={() => setDrawer(false)}><X size={20} /></button></div>
            <div className="flex items-center justify-between px-5 py-2.5 text-[14px] text-[var(--crm-muted)]">
              <span>Hidden ({Object.values(hidden).filter(Boolean).length})</span>
              <button className="font-bold text-[#1D4380] hover:underline" onClick={() => setHide(Object.fromEntries(data.columns.map((c) => [c.key, false])))}>Show all</button>
            </div>
            <div className="flex-1 overflow-y-auto px-5 pb-5">
              {data.columns.map((c) => (
                <label key={c.key} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 py-2.5 text-[14px]">
                  <input type="checkbox" className="h-4 w-4 accent-[#112E5B]" checked={!hidden[c.key]} onChange={(e) => setHide({ ...hidden, [c.key]: !e.target.checked })} />{c.label}
                </label>
              ))}
            </div>
            <div className="border-t border-[var(--crm-line)] px-5 py-3"><button onClick={() => setHide(Object.fromEntries(data.columns.map((c) => [c.key, !!c.hidden])))} className="text-[14px] font-bold text-[#1D4380] hover:underline">Reset to default</button></div>
          </div>
        </div>
      )}
    </div>
  );
}

function OverviewCard({ o }: { o: ROverview }) {
  const all = o.buckets.reduce((a, b) => a + b.amount, 0) || 1;
  return (
    <div className="mb-5 rounded-lg border border-[var(--crm-line)] bg-white p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h2 className="text-[17px] font-extrabold">Overview</h2>{o.link && <Link href={o.link.href} className="text-[14px] font-bold text-[#1D4380] hover:underline">{o.link.label}</Link>}</div>
      <div className="mb-4 flex h-3 overflow-hidden rounded-full bg-slate-100">{o.buckets.map((b) => b.amount > 0 && <div key={b.label} style={{ width: `${(b.amount / all) * 100}%`, background: b.color }} />)}</div>
      <ul className="divide-y divide-slate-100">
        {o.buckets.map((b) => (
          <li key={b.label} className="flex items-center gap-3 py-2 text-[14px]">
            <span className="inline-flex min-w-[28px] justify-center rounded-full px-2 py-0.5 text-[12px] font-bold text-white" style={{ background: b.color }}>{b.count}</span>
            <span className="flex-1 text-[var(--crm-text)]">{b.label}</span><span className="font-bold tabular-nums">{fmt$(b.amount)}</span>
          </li>
        ))}
        <li className="flex items-center gap-3 py-2 text-[15px] font-extrabold">
          <span className="inline-flex min-w-[28px] justify-center rounded-full bg-[#112E5B] px-2 py-0.5 text-[12px] text-white">{o.total.count}</span>
          <span className="flex-1">{o.total.label}</span><span className="tabular-nums">{fmt$(o.total.amount)}</span>
        </li>
      </ul>
    </div>
  );
}

function ChartCard({ c }: { c: RChart }) {
  const W = 520, H = 170, P = 26;
  const n = c.x.length;
  const max = Math.max(c.fmt === "pct" ? 100 : c.fmt === "money" ? 100 : 4, ...c.series.flatMap((s) => s.values));
  const f = (v: number) => (c.fmt === "pct" ? `${Math.round(v)}%` : c.fmt === "money" ? fmt$(v, false) : String(Math.round(v)));
  const X = (i: number) => P + (n <= 1 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (n - 1));
  const Y = (v: number) => H - P - (v / max) * (H - 2 * P);
  const step = Math.max(1, Math.ceil(n / 8));
  return (
    <div className="rounded-lg border border-[var(--crm-line)] bg-white p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <div>{c.title && <div className="text-[15px] font-extrabold">{c.title}</div>}{c.value && <div className="crm-display text-[26px] font-extrabold text-[var(--crm-ink)]">{c.value}</div>}</div>
        <div className="flex flex-wrap gap-4">
          {c.series.map((s) => {
            const [a, b] = (s.total || "").split("|");
            return <div key={s.label} className="text-[13px]"><div className="flex items-center gap-1.5 text-[var(--crm-muted)]"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: s.color }} />{s.label}</div>{a && <div className="text-[17px] font-extrabold">{a}{b && <span className="ml-1 text-[13px] font-semibold text-[var(--crm-muted)]">({b})</span>}</div>}</div>;
          })}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-2 w-full" role="img" aria-label={c.title || c.series.map((s) => s.label).join(" and ")}>
        {[0, 0.5, 1].map((t) => <g key={t}><line x1={P} x2={W - P} y1={Y(max * t)} y2={Y(max * t)} stroke="#E5E7EB" /><text x={2} y={Y(max * t) + 4} fontSize="10" fill="#94A3B8">{f(max * t)}</text></g>)}
        {c.kind === "line"
          ? c.series.map((s) => <g key={s.label}><polyline fill="none" stroke={s.color} strokeWidth="2.5" points={s.values.map((v, i) => `${X(i)},${Y(v)}`).join(" ")} />{s.values.map((v, i) => <circle key={i} cx={X(i)} cy={Y(v)} r="3" fill={s.color}><title>{`${c.x[i]}: ${f(v)}`}</title></circle>)}</g>)
          : c.x.map((_, i) => {
              const bw = Math.max(4, ((W - 2 * P) / Math.max(n, 1)) * 0.7 / c.series.length);
              const x0 = P + ((i + 0.15) * (W - 2 * P)) / Math.max(n, 1);
              return <g key={i}>{c.series.map((s, k) => <rect key={s.label} x={x0 + k * bw} y={Y(s.values[i])} width={bw - 1} height={H - P - Y(s.values[i])} fill={s.color} rx="2"><title>{`${c.x[i]} ${s.label}: ${f(s.values[i])}`}</title></rect>)}</g>;
            })}
        {c.x.map((l, i) => i % step === 0 && <text key={i} x={c.kind === "line" ? X(i) : P + ((i + 0.5) * (W - 2 * P)) / Math.max(n, 1)} y={H - 6} fontSize="10" fill="#64748B" textAnchor="middle">{l.length > 12 ? l.slice(0, 11) + "…" : l}</text>)}
      </svg>
    </div>
  );
}
