"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { FileText, X } from "lucide-react";
import { Btn, delRec, fmt$, fmtWhen, run, view } from "./ui";

/** The quote templates drawer (Quotes > More Actions > Templates, and "Use a template" on a new quote). */
export function TemplatesDrawer({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick?: (id: string) => void }) {
  const [rows, setRows] = useState<any[] | null>(null);
  const load = () => view<any[]>("templates").then(setRows).catch(() => setRows([]));
  useEffect(() => { if (open) load(); }, [open]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="absolute inset-0 bg-slate-900/30" onClick={onClose} />
      <aside role="dialog" aria-modal="true" aria-label="Quote templates" className="absolute inset-y-0 right-0 flex w-full max-w-md flex-col bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--crm-line)] px-5 py-4">
          <div><h2 className="text-[20px] font-extrabold">Quote templates</h2><div className="text-[13px] text-[var(--crm-muted)]">{rows ? `${rows.length} created` : ""}</div></div>
          <button aria-label="Close" onClick={onClose} className="rounded-lg p-1.5 text-[var(--crm-muted)] hover:bg-[#EEECE7]"><X size={20} /></button>
        </div>
        <div className="flex-1 overflow-y-auto">
          {!rows ? <div className="p-5 text-[var(--crm-muted)]">Loading…</div> : !rows.length ? (
            <div className="p-8 text-center text-[14px] text-[var(--crm-text)]"><FileText className="mx-auto mb-2 text-[var(--crm-muted)]" />Save your usual packages, wording and deposit once and start every quote from them.</div>
          ) : (
            <ul className="divide-y divide-[var(--crm-line)]">
              {rows.map((t) => (
                <li key={t.id} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <Link href={`/crm/quotes/templates/${t.id}`} className="block truncate text-[15px] font-bold text-[var(--crm-ink)] hover:underline">{t.name}</Link>
                    <div className="truncate text-[12px] text-[var(--crm-muted)]">{t.items.length} line item{t.items.length === 1 ? "" : "s"} · {fmt$(t.total, false)} · changed {fmtWhen(t.updatedAt || t.createdAt)}</div>
                  </div>
                  {onPick ? <Btn small kind="primary" onClick={() => { onPick(t.id); onClose(); }}>Use</Btn> : <Btn small href={`/crm/quotes/new?template=${t.id}`}>New quote</Btn>}
                  {!onPick && <button className="text-[13px] font-semibold text-rose-600" onClick={async () => { if (confirm(`Delete the template "${t.name}"?`)) { await run(() => delRec("templates", t.id), "Template deleted"); load(); } }}>Delete</button>}
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="border-t border-[var(--crm-line)] p-4"><Btn kind="primary" href="/crm/quotes/templates/new" className="w-full">Create Template</Btn></div>
      </aside>
    </div>
  );
}
