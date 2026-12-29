"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronUp, Loader2, Search, X } from "lucide-react";
import type { Account, Item, Member, Settings, Vendor } from "@/lib/crm/types";

/* The CRM's building blocks: one look for every page (cards, tables, pills, forms, dialogs) so a new page is
   mostly wiring. The accent color is the business's own (Settings > Company). */

export async function call<T = any>(url: string, init?: { method?: string; json?: unknown }): Promise<T> {
  const res = await fetch(url, {
    method: init?.method || (init?.json !== undefined ? "POST" : "GET"),
    headers: init?.json !== undefined ? { "content-type": "application/json" } : undefined,
    body: init?.json !== undefined ? JSON.stringify(init.json) : undefined,
    cache: "no-store",
  });
  if (res.status === 401 && typeof window !== "undefined") window.location.href = `/login?next=${encodeURIComponent(window.location.pathname)}`;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}
export const view = <T = any,>(name: string, q: Record<string, string | undefined> = {}) =>
  call<T>(`/api/crm/view/${name}?${new URLSearchParams(Object.entries(q).filter(([, v]) => v != null) as [string, string][])}`);
export const doAct = <T = any,>(action: string, body: Record<string, unknown> = {}) => call<T>("/api/crm/act", { json: { action, ...body } });
export const saveRec = <T = any,>(col: string, rec: unknown) => call<T>("/api/crm/rec", { json: { col, rec } });
export const delRec = (col: string, id: string) => call(`/api/crm/rec?col=${col}&id=${encodeURIComponent(id)}`, { method: "DELETE" });

/* ---------- Boot data shared by every page ---------- */

export type Boot = {
  me: { name: string; owner: boolean; office: boolean; memberId?: string; perms?: Record<string, any> };
  settings: Settings; today: string; members: Member[]; items: Item[]; accounts: Account[]; vendors: Vendor[];
  badges: { requests?: number; review?: number };
  /** The automatic Jobber refresh (office only). */
  jobber?: { state: { phase: string; startedAt?: string; finishedAt?: string; error?: string; note?: string; fetched?: Record<string, number>; counts?: Record<string, number> } | null; sample: boolean; running: boolean } | null;
};
const BootCtx = createContext<{ boot: Boot | null; reload: () => Promise<void> }>({ boot: null, reload: async () => {} });
export function BootProvider({ children }: { children: ReactNode }) {
  const [boot, setBoot] = useState<Boot | null>(null);
  const reload = useCallback(async () => { const b = await call<Boot>("/api/crm/boot"); setFormats(b.settings.regional); setBoot(b); }, []);
  useEffect(() => { reload().catch(() => {}); }, [reload]);
  return <BootCtx.Provider value={{ boot, reload }}>{children}</BootCtx.Provider>;
}
export const useBoot = () => useContext(BootCtx);

/** Load a view, with a reload function and an error. */
export function useView<T = any>(name: string | null, q: Record<string, string | undefined> = {}) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const key = name ? `${name}?${JSON.stringify(q)}` : "";
  const reload = useCallback(async () => {
    if (!name) return;
    try { setData(await view<T>(name, q)); setError(""); } catch (e: any) { setError(e.message); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, reload, setData };
}

/* ---------- Formatting ---------- */

export const fmt$ = (n: number | undefined | null, cents = true) => {
  const v = Number(n) || 0;
  return `${v < 0 ? "-" : ""}$${Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: cents ? 2 : 0, maximumFractionDigits: cents ? 2 : 0 })}`;
};
/* Settings > Company > Regional settings: how dates and times read everywhere in the office screens. */
let FMT: { dateFormat?: string; timeFormat?: string; weekStart?: number } = {};
export function setFormats(r?: { dateFormat?: string; timeFormat?: string; weekStart?: number }) { FMT = r ?? {}; }
export const weekStartDay = () => (FMT.weekStart === 1 ? 1 : 0);
export const fmtDate = (ymd?: string | null, year = false) => {
  if (!ymd) return "";
  const [y, mo, da] = ymd.slice(0, 10).split("-");
  if (FMT.dateFormat === "mdy") return `${mo}/${da}/${y}`;
  if (FMT.dateFormat === "dmy") return `${da}/${mo}/${y}`;
  if (FMT.dateFormat === "ymd") return ymd.slice(0, 10);
  const d = new Date(ymd.slice(0, 10) + "T12:00:00Z");
  return d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", ...(year || ymd.slice(0, 4) !== String(new Date().getFullYear()) ? { year: "numeric" } : {}) });
};
export const fmtWhen = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", hour12: FMT.timeFormat !== "24" }) : "");
export const fmtTime = (hm?: string) => {
  if (!hm) return "";
  if (FMT.timeFormat === "24") return hm.slice(0, 5);
  const [h, m] = hm.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""}${h >= 12 ? "pm" : "am"}`;
};
export const timeRange = (a?: string, b?: string) => (a ? `${fmtTime(a)}${b ? `–${fmtTime(b)}` : ""}` : "Anytime");
export const hours = (min: number) => `${Math.floor(min / 60)}h ${String(Math.round(min % 60)).padStart(2, "0")}m`;

/* ---------- Pieces ---------- */

// Jobber's status colors: [background, text, dot].
const TONES: Record<string, [string, string, string]> = {
  gray: ["#EEF1F2", "#032B3A", "#8E9EA5"],
  blue: ["#E2F1FD", "#225C8C", "#3E92D6"],
  amber: ["#F5F0D1", "#645916", "#C9B22F"],
  green: ["#E7F0E5", "#1A430F", "#4C9A2A"],
  red: ["#FAECEA", "#7A0C00", "#D24232"],
  purple: ["#EEE9F9", "#3F2A7A", "#8662D6"],
  teal: ["#E1F3F1", "#0F4F47", "#2A9C8C"],
};
export const DOT: Record<string, string> = Object.fromEntries(Object.entries(TONES).map(([k, v]) => [k, v[2]]));
/** Status pill: tinted, with a colored dot, like every status in the app. */
export function Pill({ tone = "gray", children }: { tone?: string; children: ReactNode }) {
  const [bg, fg, dot] = TONES[tone] ?? TONES.gray;
  return <span className="inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-[12px] leading-3" style={{ background: bg, color: fg }}><span className="h-2 w-2 rounded-full" style={{ background: dot }} />{children}</span>;
}
export const StatusPill = ({ v }: { v?: { label: string; tone: string } }) => (v ? <Pill tone={v.tone}>{v.label}</Pill> : null);

export function Card({ title, actions, children, className = "", pad = true }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean }) {
  return (
    <section className={`crm-card rounded-lg border border-[var(--crm-line)] bg-white ${className}`}>
      {(title || actions) && (
        <div className="flex items-center justify-between gap-3 px-4 pb-1 pt-4 sm:px-6 sm:pt-6">
          <h2 className="min-w-0 text-[20px] font-bold leading-6">{title}</h2>
          <div className="flex items-center gap-2">{actions}</div>
        </div>
      )}
      <div className={pad ? "px-4 pb-4 pt-3 sm:px-6 sm:pb-6" : "pt-2"}>{children}</div>
    </section>
  );
}

export function PageHead({ title, sub, actions, back }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-5">
      {back && <Link href={back.href} className="mb-2 inline-flex items-center gap-1 text-[14px] font-semibold text-[var(--crm-muted)] hover:text-[var(--crm-ink)]">← Back to {back.label}</Link>}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[28px] font-black leading-[1.08] sm:text-[36px]">{title}</h1>
          {sub && <div className="mt-1 text-[14px] text-[var(--crm-muted)]">{sub}</div>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2 print:hidden">{actions}</div>}
      </div>
    </div>
  );
}

type BtnProps = { children: ReactNode; onClick?: () => any; href?: string; kind?: "primary" | "secondary" | "ghost" | "danger"; small?: boolean; disabled?: boolean; type?: "button" | "submit"; title?: string; className?: string };
export function Btn({ children, onClick, href, kind = "secondary", small, disabled, type = "button", title, className = "" }: BtnProps) {
  const [busy, setBusy] = useState(false);
  const cls = `inline-flex items-center justify-center gap-1.5 rounded-lg font-semibold transition-colors duration-200 ease-out whitespace-nowrap disabled:opacity-50 ${small ? "h-8 px-3 text-[13px]" : "h-10 px-4 text-[14px]"} ${
    kind === "primary" ? "crm-accent-bg text-white hover:[background:color-mix(in_srgb,var(--crm-accent)_72%,black)]" :
    kind === "danger" ? "bg-rose-600 text-white hover:bg-rose-700" :
    kind === "ghost" ? "text-[var(--crm-accent)] hover:bg-[#EEECE7]" :
    "border border-[var(--crm-line)] bg-white text-[var(--crm-accent)] hover:border-[color-mix(in_srgb,var(--crm-accent)_72%,black)] hover:bg-[#EEECE7] hover:text-[color-mix(in_srgb,var(--crm-accent)_72%,black)]"} ${className}`;
  if (href) return /^(sms|mailto|tel|https?):/.test(href) ? <a href={href} className={cls} title={title} onClick={() => { onClick?.(); }}>{children}</a> : <Link href={href} className={cls} title={title} onClick={() => { onClick?.(); }}>{children}</Link>;
  return (
    <button type={type} title={title} className={cls} disabled={disabled || busy} onClick={onClick ? async () => { setBusy(true); try { await onClick(); } finally { setBusy(false); } } : undefined}>
      {busy && <Loader2 size={14} className="animate-spin" />}{children}
    </button>
  );
}

export function Stat({ label, value, sub, href, tone }: { label: string; value: ReactNode; sub?: ReactNode; href?: string; tone?: "red" | "green" | "amber" }) {
  const body = (
    <div className={`h-full rounded-lg border border-[var(--crm-line)] bg-white p-4 ${href ? "transition-colors hover:bg-[#F9F8F6]" : ""}`}>
      <div className="text-[14px] font-bold text-[var(--crm-text)]">{label}</div>
      <div className={`crm-display mt-1 text-[24px] font-extrabold ${tone === "red" ? "text-rose-600" : tone === "green" ? "text-emerald-600" : tone === "amber" ? "text-amber-600" : "text-[var(--crm-ink)]"}`}>{value}</div>
      {sub && <div className="mt-0.5 text-[12px] text-[var(--crm-muted)]">{sub}</div>}
    </div>
  );
  return href ? <Link href={href} className="block">{body}</Link> : body;
}

export function Empty({ title, text, action }: { title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-white px-6 py-10 text-center">
      <div className="text-[15px] font-bold text-[var(--crm-text)]">{title}</div>
      {text && <div className="mx-auto mt-1 max-w-md text-[14px] text-[var(--crm-muted)]">{text}</div>}
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

export const Loading = () => <div className="flex items-center gap-2 p-8 text-[var(--crm-muted)]"><Loader2 className="animate-spin" size={18} /> Loading…</div>;
export const ErrorBox = ({ error }: { error: string }) => (error ? <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[14px] text-rose-700">{error}</div> : null);

/* ---------- Table ---------- */

export type Column<T> = { key: string; label: string; render?: (r: T) => ReactNode; sort?: (r: T) => string | number; align?: "right" | "left"; className?: string; hideSm?: boolean };
export function Table<T extends { id?: string }>({ rows, columns, href, onRow, empty = "Nothing here yet.", initialSort, footer, selectable, headBold }: {
  headBold?: boolean; rows: T[]; columns: Column<T>[]; href?: (r: T) => string; onRow?: (r: T) => void; empty?: string; initialSort?: { key: string; dir: 1 | -1 }; footer?: ReactNode;
  selectable?: { selected: Set<string>; onChange: (s: Set<string>) => void };
}) {
  const [sort, setSort] = useState(initialSort);
  const [limit, setLimit] = useState(100);
  const router = useRouter();
  const sorted = useMemo(() => {
    if (!sort) return rows;
    const col = columns.find((c) => c.key === sort.key);
    const get = col?.sort ?? ((r: any) => r[sort.key]);
    return [...rows].sort((a, b) => { const x = get(a) ?? "", y = get(b) ?? ""; return (x < y ? -1 : x > y ? 1 : 0) * sort.dir; });
  }, [rows, sort, columns]);
  if (!rows.length) return <div className="px-4 py-10 text-center text-[14px] text-[var(--crm-muted)]">{empty}</div>;
  const sel = selectable;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[14px]">
        <thead>
          <tr className="border-b border-[var(--crm-line)] text-left text-[14px] text-[var(--crm-text)]">
            {sel && <th className="w-8 px-3 py-2"><input type="checkbox" checked={sel.selected.size === rows.length} onChange={(e) => sel.onChange(new Set(e.target.checked ? rows.map((r) => r.id!) : []))} /></th>}
            {columns.map((c) => (
              <th key={c.key} className={`whitespace-nowrap ${headBold ? "px-4" : "px-2"} ${headBold ? "py-3 font-bold leading-6" : "pb-[13px] pt-0 font-normal leading-[18px]"} ${c.align === "right" ? "text-right" : ""} ${c.hideSm ? "hidden md:table-cell" : ""}`}>
                <button className="inline-flex items-center gap-0.5 hover:text-[var(--crm-ink)]" onClick={() => setSort((s) => ({ key: c.key, dir: s?.key === c.key ? (-s.dir as 1 | -1) : 1 }))}>
                  {c.label}{sort?.key === c.key && (sort.dir === 1 ? <ChevronUp size={12} /> : <ChevronDown size={12} />)}
                </button>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {sorted.slice(0, limit).map((r, i) => {
            const link = href?.(r);
            return (
              <tr key={r.id ?? i} className={`border-b border-[var(--crm-line)] last:border-0 ${link || onRow ? "cursor-pointer hover:bg-[#EEECE7]" : ""}`}
                onClick={(e) => { if ((e.target as HTMLElement).closest("a,button,input,select,label")) return; if (onRow) onRow(r); else if (link) { if (e.metaKey || e.ctrlKey) window.open(link, "_blank"); else router.push(link); } }}>
                {sel && <td className="px-3 py-4"><input type="checkbox" checked={sel.selected.has(r.id!)} onChange={(e) => { const s = new Set(sel.selected); e.target.checked ? s.add(r.id!) : s.delete(r.id!); sel.onChange(s); }} /></td>}
                {columns.map((c) => (
                  <td key={c.key} className={`${headBold ? "px-4" : "px-2"} py-4 align-top ${c.align === "right" ? "text-right tabular-nums" : ""} ${c.hideSm ? "hidden md:table-cell" : ""} ${c.className ?? ""}`}>
                    {c.render ? c.render(r) : String((r as any)[c.key] ?? "")}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
        {footer}
      </table>
      {sorted.length > limit && <div className="p-3 text-center"><Btn small onClick={() => setLimit((l) => l + 200)}>Show more ({sorted.length - limit} left)</Btn></div>}
    </div>
  );
}

/** Filter chips across the top of a list page. */
export function Chips({ options, value, onChange }: { options: { id: string; label: string; count?: number }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((o) => (
        <button key={o.id} onClick={() => onChange(o.id)} className={`rounded-full border px-3 py-1 text-[13px] font-semibold transition ${value === o.id ? "crm-accent-border crm-accent-soft crm-accent-text" : "border-slate-200 bg-white text-[var(--crm-text)] hover:border-[#B8BFC3]"}`}>
          {o.label}{o.count != null && <span className="ml-1 opacity-60">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder = "Search" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="relative block">
      <Search size={20} strokeWidth={1.75} className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--crm-text)]" />
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-[50px] w-full rounded-lg border border-[var(--crm-line)] bg-white pl-[41px] pr-4 text-[14px] text-[var(--crm-ink)] placeholder:text-[var(--crm-muted)]" />
    </label>
  );
}

/* ---------- Forms ---------- */

export const inputCls = "w-full rounded-lg border border-[#CFD3DA] bg-white px-4 py-[13px] text-[14px] leading-5 disabled:bg-slate-50";
export function Field({ label, children, hint, className = "" }: { label: string; children: ReactNode; hint?: ReactNode; className?: string }) {
  return (
    <label className={`crm-field block ${className}`}>
      <span className="crm-field-l mb-1 block text-[12px] font-semibold text-[var(--crm-text)]">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[12px] text-[var(--crm-muted)]">{hint}</span>}
    </label>
  );
}
export function Input(p: React.InputHTMLAttributes<HTMLInputElement> & { onValue?: (v: string) => void }) {
  const { onValue, className, ...rest } = p;
  return <input {...rest} className={`${inputCls} ${className ?? ""}`} onChange={(e) => { rest.onChange?.(e); onValue?.(e.target.value); }} />;
}
export function NumInput({ value, onValue, step = "0.01", className = "", placeholder }: { value: number | undefined | ""; onValue: (n: number | "") => void; step?: string; className?: string; placeholder?: string }) {
  return <input type="number" inputMode="decimal" step={step} value={value ?? ""} placeholder={placeholder} onChange={(e) => onValue(e.target.value === "" ? "" : Number(e.target.value))} className={`${inputCls} text-right tabular-nums ${className}`} />;
}
export function Textarea(p: React.TextareaHTMLAttributes<HTMLTextAreaElement> & { onValue?: (v: string) => void }) {
  const { onValue, className, ...rest } = p;
  return <textarea rows={3} {...rest} className={`${inputCls} ${className ?? ""}`} onChange={(e) => { rest.onChange?.(e); onValue?.(e.target.value); }} />;
}
export function Select({ value, onValue, options, className = "", placeholder }: { value: string | undefined; onValue: (v: string) => void; options: { id: string; label: string; group?: string }[]; className?: string; placeholder?: string }) {
  const groups = [...new Set(options.map((o) => o.group || ""))];
  return (
    <select value={value ?? ""} onChange={(e) => onValue(e.target.value)} className={`${inputCls} ${className}`}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {groups.map((g) => g ? (
        <optgroup key={g} label={g}>{options.filter((o) => o.group === g).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}</optgroup>
      ) : options.filter((o) => !o.group).map((o) => <option key={o.id} value={o.id}>{o.label}</option>))}
    </select>
  );
}
export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode }) {
  return (
    <label className="inline-flex cursor-pointer items-center gap-2 text-[14px] text-[var(--crm-text)]">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4" />{label}
    </label>
  );
}

/* ---------- Dialogs ---------- */

export function Modal({ open, onClose, title, children, footer, wide }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={`flex max-h-[92vh] w-full flex-col rounded-t-2xl bg-white shadow-2xl sm:rounded-2xl ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}>
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-3.5">
          <h3 className="text-[16px] font-bold text-[var(--crm-ink)]">{title}</h3>
          <button aria-label="Close" onClick={onClose} className="rounded-lg p-1.5 text-[var(--crm-muted)] hover:bg-[#EEECE7]"><X size={18} /></button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 px-5 py-3">{footer}</div>}
      </div>
    </div>
  );
}

/** Small toast at the bottom of the screen. */
let toastFn: ((m: string, bad?: boolean) => void) | null = null;
export const toast = (m: string, bad = false) => toastFn?.(m, bad);
export function Toaster() {
  const [msg, setMsg] = useState<{ m: string; bad: boolean } | null>(null);
  const timer = useRef<any>(null);
  useEffect(() => {
    toastFn = (m, bad = false) => { setMsg({ m, bad }); clearTimeout(timer.current); timer.current = setTimeout(() => setMsg(null), bad ? 6000 : 3000); };
    return () => { toastFn = null; };
  }, []);
  if (!msg) return null;
  return <div className={`fixed bottom-5 left-1/2 z-[60] -translate-x-1/2 rounded-xl px-4 py-2.5 text-[14px] font-semibold text-white shadow-xl print:hidden ${msg.bad ? "bg-rose-600" : "bg-slate-900"}`}>{msg.m}</div>;
}

/** Run an action, toast the result, and report errors without a crash. */
export async function run<T>(fn: () => Promise<T>, ok?: string): Promise<T | undefined> {
  try { const r = await fn(); if (ok) toast(ok); return r; } catch (e: any) { toast(e.message || "Something went wrong", true); return undefined; }
}

export function Menu({ label, items, align = "right", primary }: { primary?: boolean; label: ReactNode; items: ({ label: string; onClick?: () => any; href?: string; danger?: boolean; icon?: ReactNode; divider?: boolean } | null | false)[]; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  return (
    <div className="relative" ref={ref}>
      <Btn kind={primary ? "primary" : undefined} onClick={() => setOpen((o) => !o)}>{label}{!primary && <ChevronDown size={14} />}</Btn>
      {open && (
        <div className={`absolute z-40 mt-1 max-h-[70vh] min-w-[200px] overflow-y-auto rounded-lg border border-[var(--crm-line)] bg-white p-2 shadow-[0_1px_4px_rgba(0,0,0,.1),0_4px_12px_rgba(0,0,0,.1)] ${align === "right" ? "right-0" : "left-0"}`}>
          {items.filter(Boolean).map((it: any, i: number) => it.divider ? <div key={i}><div className="-mx-2 my-2 border-t border-[var(--crm-line)]" />{it.label && <div className="px-2 pb-1 pt-0.5 text-[14px] font-bold text-[var(--crm-muted)]">{it.label}</div>}</div> : it.href ? (
            <Link key={i} href={it.href} onClick={() => setOpen(false)} className="flex min-h-10 items-center gap-2 whitespace-nowrap rounded p-2 text-[14px] font-semibold text-[var(--crm-text)] hover:bg-[#EEECE7]">{it.icon}{it.label}</Link>
          ) : (
            <button key={i} onClick={async () => { setOpen(false); await it.onClick?.(); }} className={`flex min-h-10 w-full items-center gap-2 whitespace-nowrap rounded p-2 text-left text-[14px] font-semibold hover:bg-[#EEECE7] ${it.danger ? "text-[#D24232]" : "text-[var(--crm-text)]"}`}>{it.icon}{it.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

export function Tabs({ tabs, value, onChange }: { tabs: { id: string; label: string; count?: number }[]; value: string; onChange: (v: string) => void }) {
  return (
    <div className="mb-4 flex gap-6 overflow-x-auto border-b border-[var(--crm-line)]">
      {tabs.map((t) => (
        <button key={t.id} onClick={() => onChange(t.id)} className={`-mb-px h-10 whitespace-nowrap rounded-t-lg border-b-[3px] px-2 py-1 text-[16px] font-semibold leading-6 ${value === t.id ? "crm-accent-border text-[var(--crm-ink)]" : "border-transparent text-[var(--crm-muted)] hover:bg-[#EEECE7] hover:text-[var(--crm-ink)]"}`}>
          {t.label}{t.count != null && <span className="ml-1 text-[12px] opacity-60">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function KV({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="divide-y divide-[var(--crm-line)] text-[14px]">
      {rows.filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v], i) => (
        <div key={i} className="flex justify-between gap-4 py-2.5"><dt className="text-[var(--crm-text)]">{k}</dt><dd className="text-right font-semibold text-[var(--crm-ink)]">{v}</dd></div>
      ))}
    </dl>
  );
}

export const accountOptions = (accounts: Account[], filter?: (a: Account) => boolean) => {
  const G: Record<string, string> = { asset: "Assets", liability: "Liabilities", equity: "Equity", income: "Income", expense: "Expenses" };
  return accounts.filter((a) => a.active !== false && (!filter || filter(a))).sort((a, b) => (a.code || "").localeCompare(b.code || "")).map((a) => ({ id: a.id, label: `${a.code ? a.code + " · " : ""}${a.name}`, group: G[a.type] }));
};
export const memberName = (members: Member[], id: string) => members.find((m) => m.id === id)?.name ?? "Someone";
export function Avatar({ m, size = 24 }: { m?: Pick<Member, "name" | "color">; size?: number }) {
  if (!m) return null;
  const ini = m.name.split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase();
  return <span title={m.name} className="inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white" style={{ width: size, height: size, background: m.color, fontSize: size * 0.42 }}>{ini}</span>;
}
