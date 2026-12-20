"use client";

import { useState } from "react";
import { Copy, Mail, MessageSquare, X } from "lucide-react";
import { Btn, delRec, doAct, Modal, toast } from "./ui";
import type { Draft } from "./editors";

/* Jobber's list bulk actions: tick rows, then archive, delete, mark or send them together. Each op runs the
   same call the record page uses, one record at a time, so the rules (and the activity feed) are the same. */

export type BulkOp = { label: string; danger?: boolean; confirm?: string; run: (id: string) => Promise<any>; sends?: boolean };

export function BulkBar({ selected, onClear, ops, onDone, noun }: { selected: Set<string>; onClear: () => void; ops: BulkOp[]; onDone: () => void; noun: string }) {
  const [busy, setBusy] = useState("");
  const [drafts, setDrafts] = useState<{ id: string; draft: Draft }[] | null>(null);
  if (!selected.size) return null;
  const go = async (op: BulkOp) => {
    if (op.confirm && !confirm(op.confirm.replace("{n}", String(selected.size)))) return;
    setBusy(op.label);
    let ok = 0, bad = 0, firstErr = "";
    const got: { id: string; draft: Draft }[] = [];
    for (const id of selected) {
      try { const r = await op.run(id); ok++; if (op.sends && r?.draft) got.push({ id, draft: r.draft }); }
      catch (e: any) { bad++; firstErr ||= e.message; }
    }
    setBusy("");
    toast(bad ? `${ok} done, ${bad} skipped: ${firstErr}` : `${ok} ${noun}${ok === 1 ? "" : "s"} updated`, !!bad);
    if (got.length) setDrafts(got);
    onClear(); onDone();
  };
  return (
    <>
      <div className="sticky top-[60px] z-20 mb-2 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--crm-line)] bg-white px-3 py-2 shadow-sm">
        <b className="mr-1 text-[14px]">{selected.size} selected</b>
        {ops.map((o) => <Btn key={o.label} small kind={o.danger ? "danger" : "secondary"} disabled={!!busy} onClick={() => go(o)}>{busy === o.label ? "Working…" : o.label}</Btn>)}
        <button aria-label="Clear selection" className="ml-auto rounded p-1 hover:bg-[#EEECE7]" onClick={onClear}><X size={16} /></button>
      </div>
      {drafts && <BulkSend drafts={drafts} onClose={() => setDrafts(null)} />}
    </>
  );
}

function BulkSend({ drafts, onClose }: { drafts: { id: string; draft: Draft }[]; onClose: () => void }) {
  const copy = async (t: string) => { await navigator.clipboard.writeText(t).catch(() => {}); toast("Copied"); };
  return (
    <Modal open onClose={onClose} wide title={`Send ${drafts.length} to clients`} footer={<Btn kind="primary" onClick={onClose}>Done</Btn>}>
      <p className="mb-3 text-[13px] text-[var(--crm-muted)]">Each client has their own link. Tap Text or Email to open it in your own app, so it comes from you.</p>
      <div className="divide-y divide-[var(--crm-line)]">
        {drafts.map(({ id, draft: d }) => (
          <div key={id} className="flex flex-wrap items-center gap-2 py-2.5 text-[14px]">
            <div className="min-w-0 flex-1"><div className="truncate font-semibold">{d.subject}</div><div className="truncate text-[12px] text-[var(--crm-muted)]">{d.to || d.phone || "No email or phone"} · {d.link}</div></div>
            {d.phone && <a className="inline-flex items-center gap-1 rounded-lg border border-[#B8BFC3] px-2.5 py-1.5 text-[13px] font-semibold hover:bg-[#EEECE7]" href={`sms:${d.phone.replace(/[^\d+]/g, "")}?&body=${encodeURIComponent(d.sms || `${d.subject}: ${d.link}`)}`}><MessageSquare size={14} /> Text</a>}
            {d.to && <a className="inline-flex items-center gap-1 rounded-lg border border-[#B8BFC3] px-2.5 py-1.5 text-[13px] font-semibold hover:bg-[#EEECE7]" href={`mailto:${encodeURIComponent(d.to)}?subject=${encodeURIComponent(d.subject)}&body=${encodeURIComponent(d.body)}`}><Mail size={14} /> Email</a>}
            <button className="inline-flex items-center gap-1 rounded-lg border border-[#B8BFC3] px-2.5 py-1.5 text-[13px] font-semibold hover:bg-[#EEECE7]" onClick={() => copy(d.link)}><Copy size={14} /> Link</button>
          </div>
        ))}
      </div>
    </Modal>
  );
}

