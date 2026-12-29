"use client";

import { useEffect, useState } from "react";
import { Btn, Field, Input, Modal, NumInput, run, saveRec, Select, useBoot } from "./ui";

export function TimeDialog({ open, onClose, jobId, onSaved }: { open: boolean; onClose: () => void; jobId?: string; onSaved: () => void }) {
  const { boot } = useBoot();
  const [t, setT] = useState<any>({});
  useEffect(() => { if (open) setT({ date: boot?.today, memberId: boot?.me.memberId || boot?.members[0]?.id, h: 1, m: 0, jobId }); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Modal open={open} onClose={onClose} title="Add time" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={async () => { const r = await run(() => saveRec("time", { memberId: t.memberId, jobId: t.jobId, date: t.date, minutes: (Number(t.h) || 0) * 60 + (Number(t.m) || 0), notes: t.notes }), "Time added"); if (r) { onSaved(); onClose(); } }}>Save</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Who"><Select value={t.memberId} onValue={(v) => setT({ ...t, memberId: v })} options={(boot?.members ?? []).map((m) => ({ id: m.id, label: m.name }))} /></Field>
        <Field label="Date"><Input type="date" value={t.date ?? ""} onValue={(v) => setT({ ...t, date: v })} /></Field>
        <Field label="Hours"><NumInput step="1" value={t.h} onValue={(v) => setT({ ...t, h: v })} /></Field>
        <Field label="Minutes"><NumInput step="1" value={t.m} onValue={(v) => setT({ ...t, m: v })} /></Field>
        <Field label="Notes" className="sm:col-span-2"><Input value={t.notes ?? ""} onValue={(v) => setT({ ...t, notes: v })} /></Field>
      </div>
    </Modal>
  );
}
