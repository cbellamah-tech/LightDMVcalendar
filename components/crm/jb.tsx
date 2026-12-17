"use client";

import Link from "next/link";
import { ReactNode, useEffect, useRef, useState } from "react";
import { ChevronDown, CreditCard, FileText, Inbox, MoreHorizontal, Pencil, Plus, Receipt, Users, Wrench } from "lucide-react";
import { Btn, doAct, DOT, fmt$, fmtWhen, Pill, run } from "./ui";
import { NotebookPen } from "lucide-react";
import { menuIcon } from "./menuIcon";
import { lineTotal } from "@/lib/crm/money";

/* The record look shared by every page: each kind of record has its own color (requests orange, quotes maroon,
   jobs green, invoices blue), a colored top edge on its page, a big title, the client on the left and the
   record's facts on the right; then sections, and a narrow column of extras on the right. */

export const KIND = {
  client: { label: "Client", color: "#1D4380", soft: "#E6ECF6", icon: Users },
  request: { label: "Request", color: "#C25E0A", soft: "#FCEBDC", icon: Inbox },
  quote: { label: "Quote", color: "#9F2849", soft: "#F7E3E9", icon: FileText },
  job: { label: "Job", color: "#2E7D46", soft: "#E1F1E6", icon: Wrench },
  invoice: { label: "Invoice", color: "#1F5FAD", soft: "#E1ECF8", icon: Receipt },
  payment: { label: "Payment", color: "#112E5B", soft: "#E6ECF6", icon: CreditCard },
} as const;
export type Kind = keyof typeof KIND;

export function KindIcon({ kind, size = 34, plain }: { kind: Kind; size?: number; plain?: boolean }) {
  const K = KIND[kind];
  const Icon = K.icon;
  if (plain) return <Icon size={size} className="shrink-0" style={{ color: K.color }} />;
  return <span className="inline-flex shrink-0 items-center justify-center rounded-lg" style={{ width: size, height: size, background: K.soft, color: K.color }}><Icon size={size * 0.52} /></span>;
}

/** The page's title row on list pages: big title, the main button, and "More Actions". */
export function ListHead({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-3">
      <h1 className="text-[28px] font-black leading-[1.08] sm:text-[36px]">{title}</h1>
      <div className="flex flex-wrap items-center gap-2">{actions}</div>
    </div>
  );
}

/** "Overview" card listing statuses with colored dots, next to a few figure cards. */
export function Overview({ statuses, cards }: { statuses: { label: string; tone: string; count: number; amount?: string; href?: string; onClick?: () => void }[]; cards?: ReactNode }) {
  return (
    <div className="crm-ov mb-8 grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,340px)_repeat(3,minmax(0,446px))]">
      <div className="min-h-[152px] rounded-lg border border-[var(--crm-line)] bg-white p-4">
        <div className="mb-2.5 text-[16px] font-bold leading-[21px] text-[var(--crm-ink)]">Overview</div>
        <ul className="space-y-1">
          {statuses.map((s) => (
            <li key={s.label}>
              <button onClick={s.onClick} className="flex w-full items-center gap-2 text-left text-[12px] leading-[14px] text-[var(--crm-text)] hover:underline">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: DOT[s.tone] || s.tone }} />
                <span className="flex-1">{s.label} ({s.count})</span>{s.amount != null && <span className="tabular-nums">{s.amount}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
      {cards}
    </div>
  );
}

/** A figure card: title, sub-label, big number and an optional trend or note. */
export function FigureCard({ title, sub, value, note, href }: { title: string; sub?: string; value: ReactNode; note?: ReactNode; href?: string }) {
  const body = (
    <div className="crm-fig h-full min-h-[125px] rounded-lg border border-[var(--crm-line)] bg-white px-4 pb-4 pt-[21px] transition hover:border-[#B8BFC3]">
      <div className="text-[16px] font-bold leading-[21px] text-[var(--crm-ink)]">{title}</div>
      {sub && <div className="crm-fig-sub mt-2 text-[12px] leading-[14px] text-[var(--crm-muted)]">{sub}</div>}
      <div className="crm-fig-row mt-4 flex flex-wrap items-center gap-2"><span className="crm-fig-v text-[24px] font-bold leading-[27px] text-[var(--crm-ink)]">{value}</span>{note && <span className="text-[12px] text-[var(--crm-muted)]">{note}</span>}</div>
    </div>
  );
  return href ? <Link href={href} className="block">{body}</Link> : body;
}

export function Trend({ pct }: { pct: number | null }) {
  if (pct == null || !isFinite(pct)) return null;
  const up = pct >= 0;
  return <span className={`ml-2 inline-flex h-6 items-center rounded-2xl px-2.5 text-[12px] font-normal leading-3 ${up ? "bg-[#E7F0E5] text-[#1A430F]" : "bg-[#FAECEA] text-[#7A0C00]"}`}>{up ? "↑" : "↓"} {Math.abs(Math.round(pct))}%</span>;
}

/** "Status | All ▾" filter pill with a dropdown. */
export function FilterPill({ label, value, options, onChange }: { label: string; value: string; options: { id: string; label: string; count?: number }[]; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const cur = options.find((o) => o.id === value);
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} aria-label={cur ? `${label} | ${cur.label}` : label} className={`inline-flex h-10 items-center gap-2 whitespace-nowrap rounded-[20px] border border-[var(--crm-line)] px-4 text-[14px] leading-[18px] text-[var(--crm-ink)] ${cur && !/^all\s/i.test(cur.label) ? "bg-[#DCDAD5] hover:bg-[#BBB9B4]" : "bg-white hover:bg-[#EEECE7]"} transition-colors duration-200`}>
        <span className="font-medium">{label}</span>{cur && !/^all\s/i.test(cur.label) ? <><span className="h-4 w-px bg-[var(--crm-ink)]/40" /><span>{cur.label}</span></> : <Plus size={16} />}
      </button>
      {open && (
        <div className="absolute left-0 z-40 mt-1 max-h-80 min-w-[210px] overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          {options.map((o) => (
            <button key={o.id} onClick={() => { onChange(o.id); setOpen(false); }} className={`flex w-full items-center justify-between gap-4 px-3.5 py-2 text-left text-[14px] hover:bg-[#EEECE7] ${o.id === value ? "font-bold text-[#0B1F3D]" : "text-[var(--crm-text)]"}`}>
              <span>{o.label}</span>{o.count != null && <span className="text-[12px] text-[var(--crm-muted)]">{o.count}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** "All quotes (12 results)" heading over a list, with filters on the left and search on the right. */
export function ListBar({ title, count, filters, search }: { title: string; count: number; filters?: ReactNode; search?: ReactNode }) {
  return (
    <div className="mb-7">
      <div className="mb-[18px] flex items-baseline gap-2"><h2 className="text-[20px] font-bold leading-6">{title}</h2><span className="text-[14px] leading-[18px] text-[var(--crm-muted)]">({count} {count === 1 ? "result" : "results"})</span></div>
      <div className="flex flex-wrap items-center justify-between gap-2"><div className="flex flex-wrap items-center gap-2">{filters}</div>{search && <div className="w-full sm:w-[224px]">{search}</div>}</div>
    </div>
  );
}

/** The top of a record page: colored top edge, icon and status, big title, client on the left, facts on the right. */
export function RecordTop({ kind, status, title, left, facts, children, extra, onEdit }: { kind: Kind; status?: ReactNode; title: ReactNode; left?: ReactNode; facts?: [ReactNode, ReactNode][]; children?: ReactNode; extra?: ReactNode; onEdit?: () => void }) {
  return (
    <section className="crm-rectop -mx-4 border-b border-[var(--crm-line)] bg-white px-4 pb-8 sm:-mx-6 sm:px-6">
      {/* Jobber marks the record type with a colored line along the top edge of the page. */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[3px] lg:rounded-t-lg" style={{ background: KIND[kind].color }} aria-hidden />
      <div className="mb-[17px] flex min-h-10 flex-wrap items-center gap-x-4 gap-y-2"><KindIcon kind={kind} size={24} plain /><div className="flex flex-wrap items-center gap-2">{status}</div>{extra && <div className="ml-auto flex flex-wrap items-center gap-2 print:hidden">{extra}</div>}</div>
      <div className="flex items-start gap-3">
        <h1 className="min-w-0 flex-1 text-[28px] font-black leading-[1.08] sm:text-[36px]">{title}</h1>
        {onEdit && <button onClick={onEdit} title="Edit" aria-label="Edit" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[var(--crm-text)] hover:bg-[#EEECE7] print:hidden"><Pencil size={18} /></button>}
      </div>
      {(left || facts) && (
        <div className="mt-4 grid gap-2 md:grid-cols-2">
          <div className="min-w-0">{left}</div>
          {facts && <Facts rows={facts} />}
        </div>
      )}
      {children}
    </section>
  );
}

export function Facts({ rows }: { rows: [ReactNode, ReactNode][] }) {
  const shown = rows.filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false);
  return (
    <dl className="self-start divide-y divide-[var(--crm-line)] text-[14px] leading-[17px]">
      {shown.map(([k, v], i) => (
        <div key={i} className="grid grid-cols-[minmax(120px,35%)_1fr] gap-2 py-[15px]"><dt className="text-[var(--crm-muted)]">{k}</dt><dd className="min-w-0 text-[var(--crm-text)]">{v}</dd></div>
      ))}
    </dl>
  );
}

/** Client name, address and contact under a record's title. */
export function ClientBlock({ client, address, title = "Property address" }: { client: { id: string; name: string; phone?: string; email?: string } | null; address?: string; title?: string }) {
  if (!client) return null;
  return (
    <div className="rounded-lg border border-[var(--crm-line)] p-6 text-[14px] leading-[18px]">
      <Link href={`/crm/clients/${client.id}`} className="text-[16px] font-bold leading-[21px] text-[var(--crm-ink)] hover:underline">{client.name}</Link>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        {address && <div><div className="mb-1 text-[var(--crm-muted)]">{title}</div><a className="text-[var(--crm-text)] hover:underline" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`}>{address}</a></div>}
        {(client.phone || client.email) && (
          <div><div className="mb-1 text-[var(--crm-muted)]">Contact details</div>
            {client.phone && <a className="block text-[#1D4380] underline" href={`tel:${client.phone}`}>{client.phone}</a>}
            {client.email && <a className="block break-all text-[#1D4380] underline" href={`mailto:${client.email}`}>{client.email}</a>}
          </div>
        )}
      </div>
    </div>
  );
}

/** A titled section on a record page. */
export function Section({ title, actions, children, className = "", pad = true, id }: { title: ReactNode; actions?: ReactNode; children: ReactNode; className?: string; pad?: boolean; id?: string }) {
  return (
    <section id={id} className={`crm-sec rounded-lg border border-[var(--crm-line)] bg-white ${className}`}>
      <div className="crm-sec-h flex min-h-[72px] flex-wrap items-center justify-between gap-2 p-4"><h2 className="text-[20px] font-bold leading-6">{title}</h2><div className="flex items-center gap-2">{actions}</div></div>
      <div className={pad ? "crm-sec-b px-4 pb-4" : ""}>{children}</div>
    </section>
  );
}

/** Dashed empty state with an icon, like "Leave an internal note for yourself or a team member". */
export function Dashed({ icon, text, action, onClick }: { icon?: ReactNode; text: ReactNode; action?: ReactNode; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={`flex flex-col items-center gap-2 rounded-lg border border-dashed border-[#CFD3DA] px-4 py-7 text-center text-[14px] text-[var(--crm-text)] ${onClick ? "cursor-pointer hover:bg-[#EEECE7]" : ""}`}>
      {icon && <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#F2F2EE] text-[var(--crm-text)]">{icon}</span>}
      <div>{text}</div>
      {action}
    </div>
  );
}

/** "··· More" button with a menu. */
export function MoreBtn({ items, icon, label = "More" }: { icon?: boolean; label?: string; items: ({ label: string; onClick?: () => any; href?: string; danger?: boolean; icon?: ReactNode; divider?: boolean } | null | false | undefined)[] }) {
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
      <button onClick={() => setOpen((o) => !o)} aria-label="More actions" className={icon ? "rounded-md p-1.5 text-[var(--crm-muted)] hover:bg-[#EEECE7]" : `inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--crm-line)] bg-white px-4 text-[14px] font-semibold text-[var(--crm-accent)] hover:bg-[#EEECE7] ${open ? "bg-[#F7F6F3]" : ""}`}><MoreHorizontal size={18} />{!icon && ` ${label}`}</button>
      {open && (
        <div className="absolute right-0 z-40 mt-1 max-h-[70vh] min-w-[200px] overflow-y-auto rounded-lg border border-[var(--crm-line)] bg-white p-2 shadow-[0_1px_4px_rgba(0,0,0,.1),0_4px_12px_rgba(0,0,0,.1)]">
          {(items.filter(Boolean) as any[]).map((it, i) => it.divider ? (
            <div key={i}><div className="-mx-2 my-2 border-t border-[var(--crm-line)]" />{it.label && <div className="px-2 pb-1 pt-0.5 text-[14px] font-bold text-[var(--crm-muted)]">{it.label}</div>}</div>
          ) : it.href ? (
            <Link key={i} href={it.href} onClick={() => setOpen(false)} className="flex min-h-10 items-center gap-2 whitespace-nowrap rounded p-2 text-[14px] font-semibold text-[var(--crm-text)] hover:bg-[#EEECE7]">{it.icon ?? menuIcon(it.label, it.danger)}{it.label}</Link>
          ) : (
            <button key={i} onClick={async () => { setOpen(false); await it.onClick?.(); }} className="flex min-h-10 w-full items-center gap-2 whitespace-nowrap rounded p-2 text-left text-[14px] font-semibold text-[var(--crm-text)] hover:bg-[#EEECE7]">{it.icon ?? menuIcon(it.label, it.danger)}{it.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Square 40px outline button with an icon, like Jobber's card actions. */
export const IconBtn = ({ label, onClick, href, children }: { label: string; onClick?: () => void; href?: string; children: ReactNode }) => {
  const cls = "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[var(--crm-line)] bg-white text-[var(--crm-accent)] hover:bg-[#EEECE7]";
  return href ? <Link href={href} title={label} aria-label={label} className={cls}>{children}</Link> : <button type="button" onClick={onClick} title={label} aria-label={label} className={cls}>{children}</button>;
};

/** A plain tag chip, like Jobber's client tags. */
export const Tag = ({ children }: { children: ReactNode }) => <span className="inline-flex h-6 items-center whitespace-nowrap rounded-2xl bg-[#EEF1F2] px-2.5 text-[12px] leading-3 text-[var(--crm-ink)]">{children}</span>;

/** Read-only line items as the office sees them: name and description, quantity, unit price, total. */
export function LinesView({ items, showCost, serviceDates, footer }: { items: any[]; showCost?: boolean; serviceDates?: boolean; footer?: ReactNode }) {
  if (!items.length) return <div className="px-6 pb-6 text-[14px] text-[var(--crm-muted)]">No line items.</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-[14px]">
        <thead><tr className="border-b border-[var(--crm-line)] text-left text-[14px] leading-[21px] text-[var(--crm-text)]">
          <th className="px-6 pb-2 pt-0 font-bold">Line Item</th>
          {serviceDates && <th className="px-2 pb-2 pt-0 font-bold">Service Date</th>}
          <th className="w-[196px] px-2 pb-2 pt-0 text-right font-bold">Quantity</th>
          {showCost && <th className="w-[196px] px-2 pb-2 pt-0 text-right font-bold">Unit Cost</th>}
          <th className="w-[196px] px-2 pb-2 pt-0 text-right font-bold">Unit Price</th>
          <th className="w-[196px] pb-2 pl-2 pr-6 pt-0 text-right font-bold">Total</th>
        </tr></thead>
        <tbody>
          {items.map((l) => {
            const off = l.optional && !l.selected;
            return (
              <tr key={l.id} className="border-b border-[var(--crm-line)] last:border-0">
                <td className="px-6 py-6 align-top leading-[18px]">
                  <div className="flex gap-3">
                    {l.imageUrl && <img src={l.imageUrl} alt="" className="h-14 w-14 shrink-0 rounded-lg bg-[#DCDAD5] object-cover" />}
                    <div className="min-w-0">
                      <div className={`font-bold ${off ? "text-[var(--crm-muted)]" : "text-[var(--crm-ink)]"}`}>{l.name}{l.optional && <span className="ml-2 align-middle"><Pill tone={l.selected ? "green" : "gray"}>{l.selected ? "Optional, selected" : "Optional"}</Pill></span>}</div>
                      {l.description && <div className="mt-4 whitespace-pre-line text-[14px] leading-[18px] text-[var(--crm-text)]">{l.description}</div>}
                    </div>
                  </div>
                </td>
                {serviceDates && <td className="px-2 py-6 align-top text-[var(--crm-text)]">{l.serviceDate || ""}</td>}
                <td className="px-2 py-6 text-right align-top tabular-nums">{l.qty}</td>
                {showCost && <td className="px-2 py-6 text-right align-top tabular-nums text-[var(--crm-muted)]">{l.unitCost != null ? fmt$(l.unitCost) : ""}</td>}
                <td className="px-2 py-6 text-right align-top tabular-nums">{fmt$(l.unitPrice)}</td>
                <td className={`py-6 pl-2 pr-6 text-right align-top tabular-nums ${off ? "text-[var(--crm-muted)] line-through" : ""}`}>{fmt$(lineTotal(l))}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {footer}
    </div>
  );
}

/** Totals down the right: rows, the bold total, and shaded balance rows. */
export function TotalsView({ rows }: { rows: ([ReactNode, ReactNode, ("bold" | "shade" | "muted")?] | null | false)[] }) {
  return (
    <div className="border-t border-[var(--crm-line)] px-5 py-3">
      <div className="ml-auto max-w-sm text-[14px]">
        {(rows.filter(Boolean) as [ReactNode, ReactNode, string?][]).map(([k, v, s], i) => (
          <div key={i} className={`flex justify-between gap-4 border-b border-[var(--crm-line)] py-2 last:border-0 ${s === "bold" ? "text-[16px] font-extrabold text-[var(--crm-ink)]" : s === "shade" ? "-mx-3 rounded-md border-0 bg-[#F2F2EE] px-3 font-bold" : s === "muted" ? "text-[var(--crm-muted)]" : ""}`}><span>{k}</span><span className="tabular-nums">{v}</span></div>
        ))}
      </div>
    </div>
  );
}

/** A full-page form with a colored top edge and Cancel / Save fixed at the bottom. */
export function FormPage({ kind, title, children, footer, top }: { kind: Kind; title: ReactNode; children: ReactNode; footer: ReactNode; top?: ReactNode }) {
  return (
    <div className="pb-24">
      <section className="rounded-lg border border-[var(--crm-line)] bg-white" style={{ borderTop: `5px solid ${KIND[kind].color}` }}>
        <div className="p-5 sm:p-6">
          <div className="mb-4 flex items-center gap-3"><KindIcon kind={kind} size={30} /><h1 className="text-[22px] font-extrabold">{title}</h1>{top && <div className="ml-auto">{top}</div>}</div>
          {children}
        </div>
      </section>
      <div className="fixed inset-x-0 bottom-0 z-20 border-t border-[var(--crm-line)] bg-white/95 backdrop-blur lg:left-[var(--crm-side,240px)]">
        <div className="mx-auto flex max-w-[1360px] flex-wrap items-center justify-end gap-2 px-4 py-3 sm:px-6 lg:px-9">{footer}</div>
      </div>
    </div>
  );
}

/** A labelled input box where the label sits inside the top of the box. */
export function Float({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return <label className={`crm-float block ${className}`}><span>{label}</span>{children}</label>;
}

/** Small bold heading inside a form. */
export const SubHead = ({ children }: { children: ReactNode }) => <div className="mb-2 mt-5 text-[15px] font-extrabold text-[var(--crm-ink)] first:mt-0">{children}</div>;

/* ---------- List helpers ---------- */

export const DATE_OPTS = [
  { id: "all", label: "All" }, { id: "30", label: "Last 30 days" }, { id: "month", label: "This month" }, { id: "lastmonth", label: "Last month" },
  { id: "year", label: "This year" }, { id: "lastyear", label: "Last year" },
];
/** Does a yyyy-mm-dd fall in the chosen date range? */
export function inDate(f: string, ymd: string | undefined, today: string) {
  if (f === "all") return true;
  if (!ymd) return false;
  const d = ymd.slice(0, 10);
  const y = today.slice(0, 4);
  if (f === "30") { const t = new Date(today + "T12:00:00Z"); t.setUTCDate(t.getUTCDate() - 30); return d >= t.toISOString().slice(0, 10) && d <= today; }
  if (f === "month") return d.slice(0, 7) === today.slice(0, 7);
  if (f === "lastmonth") { const t = new Date(today.slice(0, 8) + "01T12:00:00Z"); t.setUTCDate(0); return d.slice(0, 7) === t.toISOString().slice(0, 7); }
  if (f === "year") return d.slice(0, 4) === y;
  if (f === "lastyear") return d.slice(0, 4) === String(Number(y) - 1);
  return true;
}

/** Download rows as a CSV file. */
export function downloadCsv(name: string, rows: (string | number | undefined | null)[][]) {
  const esc = (v: unknown) => { const s = v == null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Internal notes on a record (only the team sees them), like the Notes box in the right column. */
export function NotesPanel({ items, clientId, refCol, refId, onAdded, title = "Notes" }: { items: { id: string; at: string; who?: string; text: string; kind: string }[]; clientId?: string; refCol?: string; refId?: string; onAdded?: () => void; title?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const notes = items.filter((a) => a.kind === "note");
  const save = async () => {
    if (!text.trim()) return;
    await run(() => doAct("client.note", { text, clientId, ref: refId ? { col: refCol, id: refId } : undefined }), "Note added");
    setText(""); setOpen(false); onAdded?.();
  };
  return (
    <Section title={title} actions={notes.length > 0 && !open ? <Btn small onClick={() => setOpen(true)}>Add note</Btn> : undefined}>
      {open ? (
        <div className="space-y-2">
          <textarea autoFocus rows={3} value={text} onChange={(e) => setText(e.target.value)} placeholder="Note for yourself or the team" className="w-full rounded-lg border border-[#CFD3DA] px-3 py-2 text-[14px]" />
          <div className="flex justify-end gap-2"><Btn small onClick={() => { setOpen(false); setText(""); }}>Cancel</Btn><Btn small kind="primary" onClick={save}>Save</Btn></div>
        </div>
      ) : !notes.length ? <Dashed icon={<NotebookPen size={18} />} text="Leave an internal note for yourself or a team member" onClick={() => setOpen(true)} /> : null}
      {notes.length > 0 && (
        <ul className="mt-3 space-y-3">
          {notes.map((n) => <li key={n.id} className="rounded-lg bg-[#FFF8E6] px-3 py-2 text-[14px]"><div className="whitespace-pre-line text-[var(--crm-ink)]">{n.text}</div><div className="mt-1 text-[12px] text-[var(--crm-muted)]">{n.who ? `${n.who} · ` : ""}{fmtWhen(n.at)}</div></li>)}
        </ul>
      )}
    </Section>
  );
}

/** What happened to a record, newest first. */
export function HistoryPanel({ items }: { items: { id: string; at: string; who?: string; text: string; kind: string }[] }) {
  const rows = items.filter((a) => a.kind !== "note");
  if (!rows.length) return null;
  return (
    <Section title="History">
      <ul className="space-y-2.5">
        {rows.slice(0, 25).map((a) => <li key={a.id} className="text-[14px]"><div className="text-[var(--crm-ink)]">{a.text}</div><div className="text-[12px] text-[var(--crm-muted)]">{fmtWhen(a.at)}{a.who ? ` · ${a.who}` : ""}</div></li>)}
      </ul>
    </Section>
  );
}

/** A switch row, like the Client hub payments toggles. */
export function Switch({ label, checked, onChange, sub }: { label: ReactNode; checked: boolean; onChange: (v: boolean) => void; sub?: ReactNode }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 py-1.5 text-[14px]">
      <span><span className="font-semibold text-[var(--crm-ink)]">{label}</span>{sub && <span className="block text-[12px] text-[var(--crm-muted)]">{sub}</span>}</span>
      <span className={`relative h-6 w-11 shrink-0 rounded-full transition ${checked ? "bg-[var(--crm-accent)]" : "bg-slate-300"}`}>
        <input type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
        <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition ${checked ? "left-[22px]" : "left-0.5"}`} />
      </span>
    </label>
  );
}

export const METHOD_LABEL: Record<string, string> = {
  card: "Credit/debit card", ach: "Bank payment (ACH)", bank: "Bank transfer", cash: "Cash", check: "Check", online: "Online", zelle: "Zelle", venmo: "Venmo", cashapp: "Cash App", paypal: "PayPal", other: "Other",
};

/* ---------- Custom fields (Settings > Custom fields) ---------- */

type CF = { id: string; entity: string; label: string; type?: string; options?: string[]; archived?: boolean };
/** One input for a custom field, by its value type: text, long text, number, yes/no, or a list. */
export function CustomFieldInput({ f, value, onChange }: { f: CF; value: string | undefined; onChange: (v: string) => void }) {
  const cls = "w-full rounded-lg border border-[#CFD3DA] bg-white px-3 py-2 text-[14px]";
  if (f.type === "area") return <textarea aria-label={f.label} className={cls} rows={3} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
  if (f.type === "number") return <input aria-label={f.label} type="number" className={cls} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
  if (f.type === "bool") return <label className="flex items-center gap-2 py-1.5 text-[14px]"><input type="checkbox" className="h-4 w-4 accent-[#112E5B]" checked={value === "yes"} onChange={(e) => onChange(e.target.checked ? "yes" : "")} />{f.label}</label>;
  if (f.type === "select") return <select aria-label={f.label} className={cls} value={value ?? ""} onChange={(e) => onChange(e.target.value)}><option value="">Choose</option>{(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}</select>;
  return <input aria-label={f.label} className={cls} value={value ?? ""} onChange={(e) => onChange(e.target.value)} />;
}
/** The live custom fields for a kind of record. */
export const liveFields = (fields: CF[] | undefined, entity: string) => (fields ?? []).filter((f) => f.entity === entity && !f.archived && f.label);
/** How a custom field value reads on a record page. */
export const customText = (f: CF, v?: string) => (f.type === "bool" ? (v === "yes" ? "Yes" : "No") : v || "");

/** Jobber's default list order: by status (in the given order), newest first within each status. */
export function statusSort<T>(order: string[], key: (x: T) => string, date: (x: T) => string | undefined) {
  return (x: T) => { const i = order.indexOf(key(x)); return (i < 0 ? order.length : i) * 1e13 + (4e12 - (Date.parse(date(x) || "") || 0)); };
}
