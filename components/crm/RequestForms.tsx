"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from "lucide-react";
import type { Checklist, FormQuestion, FormQuestionType, RequestForm, Settings } from "@/lib/crm/types";
import { Btn, Card, Input, Modal, Pill, Textarea, toast, Toggle } from "./ui";
import { FormFields } from "./FormFields";

/* Settings > Requests and bookings: request forms (Jobber's "Customize Form") and assessment checklists. */

const uid = (p: string) => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const TYPES: { id: FormQuestionType; label: string }[] = [
  { id: "text", label: "Short answer" }, { id: "paragraph", label: "Paragraph" }, { id: "dropdown", label: "Dropdown" },
  { id: "choice", label: "Multiple choice" }, { id: "checkboxes", label: "Checkboxes" }, { id: "number", label: "Number" }, { id: "date", label: "Date" },
];
const needsOptions = (t: FormQuestionType) => t === "dropdown" || t === "choice" || t === "checkboxes";
const blankForm = (): RequestForm => ({ id: uid("rf_"), name: "Untitled Form", askAddress: true, askAvailability: true, askSource: true, sections: [{ id: uid("sc_"), title: "Service details", questions: [{ id: uid("q_"), label: "What do you need?", type: "text", required: true }] }], confirmTitle: "Request received", confirmBody: "Thanks! We got your request and will be in touch shortly." });
const move = <T,>(xs: T[], i: number, d: number) => { const j = i + d; if (j < 0 || j >= xs.length) return xs; const c = [...xs]; [c[i], c[j]] = [c[j], c[i]]; return c; };

export function RequestFormsCard({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const forms = s.requestForms ?? [];
  const [edit, setEdit] = useState<RequestForm | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const save = (f: RequestForm) => {
    const exists = forms.some((x) => x.id === f.id);
    set({ requestForms: exists ? forms.map((x) => (x.id === f.id ? f : x)) : [...forms, f], requestFormDefault: s.requestFormDefault || f.id });
    setEdit(null);
  };
  return (
    <Card title="Forms" actions={<Btn small onClick={() => setEdit(blankForm())}><Plus size={16} />Add New Form</Btn>}>
      {!forms.length ? <p className="text-[14px] text-[var(--crm-muted)]">No forms yet. Add one to choose the questions clients answer when they request work.</p> : (
        <ul className="divide-y divide-[var(--crm-line)]">
          {forms.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center gap-3 py-3 text-[14px]">
              <button className="min-w-0 flex-1 text-left font-bold text-[var(--crm-ink)] hover:underline" onClick={() => setEdit(structuredClone(f))}>{f.name}</button>
              {s.requestFormDefault === f.id ? <Pill tone="green">Request default</Pill> : <Btn small onClick={() => set({ requestFormDefault: f.id })}>Make default</Btn>}
              <Btn small onClick={async () => { await navigator.clipboard.writeText(`${origin}/book?form=${f.id}`).catch(() => {}); toast("Link copied"); }}><Copy size={14} />Copy link</Btn>
              <Btn small onClick={() => setEdit(structuredClone(f))}>Edit</Btn>
              <Btn small onClick={() => set({ requestForms: [...forms, { ...structuredClone(f), id: uid("rf_"), name: `${f.name} (copy)` }] })}>Duplicate</Btn>
              {forms.length > 1 && <button aria-label={`Delete ${f.name}`} className="rounded-lg p-2 text-[#D24232] hover:bg-[#FAECEA]" onClick={() => { if (confirm(`Delete the form "${f.name}"? Requests already filled in keep their answers.`)) set({ requestForms: forms.filter((x) => x.id !== f.id), requestFormDefault: s.requestFormDefault === f.id ? forms.find((x) => x.id !== f.id)?.id : s.requestFormDefault }); }}><Trash2 size={16} /></button>}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-3 text-[13px] text-[var(--crm-muted)]">The default form is the one on your online request link and on New Request. Remember to press Save at the bottom of the page.</p>
      {edit && <FormEditor form={edit} onCancel={() => setEdit(null)} onSave={save} />}
    </Card>
  );
}

function FormEditor({ form, onCancel, onSave }: { form: RequestForm; onCancel: () => void; onSave: (f: RequestForm) => void }) {
  const [f, setF] = useState<RequestForm>(form);
  const [preview, setPreview] = useState(false);
  const [ans, setAns] = useState<Record<string, any>>({});
  const set = (p: Partial<RequestForm>) => setF((x) => ({ ...x, ...p }));
  const setSec = (i: number, p: any) => set({ sections: f.sections.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const setQ = (i: number, j: number, p: Partial<FormQuestion>) => setSec(i, { questions: f.sections[i].questions.map((q, k) => (k === j ? { ...q, ...p } : q)) });
  const ok = () => {
    for (const sec of f.sections) for (const q of sec.questions) {
      if (!q.label.trim()) { toast("Every question needs a label."); return; }
      if (needsOptions(q.type) && !(q.options ?? []).filter(Boolean).length) { toast(`Add choices for "${q.label}".`); return; }
    }
    onSave({ ...f, name: f.name.trim() || "Untitled Form", sections: f.sections.map((sec) => ({ ...sec, questions: sec.questions.map((q) => ({ ...q, label: q.label.trim(), options: needsOptions(q.type) ? (q.options ?? []).map((o) => o.trim()).filter(Boolean) : undefined })) })) });
  };
  return (
    <Modal open onClose={onCancel} title={form.name ? `Edit form: ${form.name}` : "New form"} wide footer={<><Btn onClick={() => setPreview((p) => !p)}>{preview ? "Back to editing" : "Preview"}</Btn><Btn onClick={onCancel}>Cancel</Btn><Btn kind="primary" onClick={ok}>Done</Btn></>}>
      {preview ? <div className="max-w-xl"><FormFields form={f} value={ans} onChange={setAns} /></div> : (
        <div className="space-y-5 text-[14px]">
          <label className="block"><div className="mb-1 font-semibold">Form name</div><Input value={f.name} onValue={(v) => set({ name: v })} aria-label="Form name" /></label>
          <div className="rounded-lg border border-[var(--crm-line)] p-4">
            <div className="mb-1 font-bold text-[var(--crm-ink)]">Contact details</div>
            <p className="text-[var(--crm-muted)]">First and last name, email and phone are always asked.</p>
            <div className="mt-3 flex flex-wrap gap-5">
              <Toggle checked={f.askAddress !== false} onChange={(v) => set({ askAddress: v })} label="Ask for the address" />
              <Toggle checked={f.askAvailability !== false} onChange={(v) => set({ askAvailability: v })} label="Ask for a day and time" />
              <Toggle checked={f.askSource !== false} onChange={(v) => set({ askSource: v })} label="Ask how they heard about you" />
            </div>
          </div>
          {f.sections.map((sec, i) => (
            <div key={sec.id} className="rounded-lg border border-[var(--crm-line)] p-4">
              <div className="mb-3 flex items-center gap-2">
                <Input value={sec.title} onValue={(v) => setSec(i, { title: v })} aria-label="Section title" placeholder="Section title" className="font-bold" />
                <button aria-label="Move section up" className="rounded p-2 hover:bg-[#EEECE7]" onClick={() => set({ sections: move(f.sections, i, -1) })}><ArrowUp size={16} /></button>
                <button aria-label="Move section down" className="rounded p-2 hover:bg-[#EEECE7]" onClick={() => set({ sections: move(f.sections, i, 1) })}><ArrowDown size={16} /></button>
                <button aria-label="Delete section" className="rounded p-2 text-[#D24232] hover:bg-[#FAECEA]" onClick={() => set({ sections: f.sections.filter((_, k) => k !== i) })}><Trash2 size={16} /></button>
              </div>
              <div className="space-y-3">
                {sec.questions.map((q, j) => (
                  <div key={q.id} className="rounded-lg bg-[#F9F8F6] p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Input value={q.label} onValue={(v) => setQ(i, j, { label: v })} aria-label="Question" placeholder="Question" className="min-w-[200px] flex-1" />
                      <select aria-label="Answer type" className="h-12 rounded-lg border border-[#CFD3DA] bg-white px-3" value={q.type} onChange={(e) => setQ(i, j, { type: e.target.value as FormQuestionType })}>{TYPES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
                      <Toggle checked={!!q.required} onChange={(v) => setQ(i, j, { required: v })} label="Required" />
                      <button aria-label="Move question up" className="rounded p-2 hover:bg-[#EEECE7]" onClick={() => setSec(i, { questions: move(sec.questions, j, -1) })}><ArrowUp size={16} /></button>
                      <button aria-label="Move question down" className="rounded p-2 hover:bg-[#EEECE7]" onClick={() => setSec(i, { questions: move(sec.questions, j, 1) })}><ArrowDown size={16} /></button>
                      <button aria-label="Delete question" className="rounded p-2 text-[#D24232] hover:bg-[#FAECEA]" onClick={() => setSec(i, { questions: sec.questions.filter((_, k) => k !== j) })}><Trash2 size={16} /></button>
                    </div>
                    {needsOptions(q.type) && <Textarea className="mt-2" rows={3} placeholder="One choice per line" aria-label="Choices" value={(q.options ?? []).join("\n")} onValue={(v) => setQ(i, j, { options: v.split("\n") })} />}
                  </div>
                ))}
              </div>
              <Btn small className="mt-3" onClick={() => setSec(i, { questions: [...sec.questions, { id: uid("q_"), label: "", type: "text" }] })}><Plus size={14} />Add Question</Btn>
            </div>
          ))}
          <Btn onClick={() => set({ sections: [...f.sections, { id: uid("sc_"), title: "", questions: [{ id: uid("q_"), label: "", type: "text" }] }] })}><Plus size={16} />Add Section</Btn>
          <div className="rounded-lg border border-[var(--crm-line)] p-4">
            <div className="mb-1 font-bold text-[var(--crm-ink)]">Confirmation message</div>
            <p className="mb-3 text-[var(--crm-muted)]">Shown after the form is sent, or send people to your own page instead.</p>
            <div className="space-y-3">
              <Input value={f.confirmTitle ?? ""} onValue={(v) => set({ confirmTitle: v })} placeholder="Message title" aria-label="Message title" />
              <Textarea rows={2} value={f.confirmBody ?? ""} onValue={(v) => set({ confirmBody: v })} placeholder="Message description" aria-label="Message description" />
              <Input value={f.confirmUrl ?? ""} onValue={(v) => set({ confirmUrl: v })} placeholder="Link to a confirmation webpage (optional, https://...)" aria-label="Confirmation page link" />
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

export function ChecklistsCard({ s, set }: { s: Settings; set: (p: Partial<Settings>) => void }) {
  const lists = s.checklists ?? [];
  const [edit, setEdit] = useState<Checklist | null>(null);
  const [text, setText] = useState("");
  const open = (c: Checklist) => { setEdit(c); setText(c.items.join("\n")); };
  const save = () => {
    if (!edit) return;
    const c = { ...edit, name: edit.name.trim() || "Checklist", items: text.split("\n").map((x) => x.trim()).filter(Boolean) };
    if (!c.items.length) { toast("Add at least one item."); return; }
    set({ checklists: lists.some((x) => x.id === c.id) ? lists.map((x) => (x.id === c.id ? c : x)) : [...lists, c] });
    setEdit(null);
  };
  return (
    <Card title="Checklists" actions={<Btn small onClick={() => open({ id: uid("ck_"), name: "", items: [] })}><Plus size={16} />New Checklist</Btn>}>
      <p className="mb-2 text-[14px] text-[var(--crm-text)]">Attach custom-built checklists to on-site assessments so that nothing gets missed.</p>
      {lists.length > 0 && <ul className="divide-y divide-[var(--crm-line)]">{lists.map((c) => (
        <li key={c.id} className="flex items-center gap-3 py-3 text-[14px]">
          <button className="min-w-0 flex-1 text-left font-bold text-[var(--crm-ink)] hover:underline" onClick={() => open(c)}>{c.name}</button>
          <span className="text-[var(--crm-muted)]">{c.items.length} items</span>
          <Btn small onClick={() => open(c)}>Edit</Btn>
          <button aria-label={`Delete ${c.name}`} className="rounded-lg p-2 text-[#D24232] hover:bg-[#FAECEA]" onClick={() => { if (confirm(`Delete the checklist "${c.name}"?`)) set({ checklists: lists.filter((x) => x.id !== c.id) }); }}><Trash2 size={16} /></button>
        </li>
      ))}</ul>}
      <Modal open={!!edit} onClose={() => setEdit(null)} title="Checklist" footer={<><Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn kind="primary" onClick={save}>Done</Btn></>}>
        {edit && <div className="space-y-3 text-[14px]">
          <label className="block"><div className="mb-1 font-semibold">Name</div><Input value={edit.name} onValue={(v) => setEdit({ ...edit, name: v })} aria-label="Checklist name" placeholder="Roofline walk-around" /></label>
          <label className="block"><div className="mb-1 font-semibold">Items, one per line</div><Textarea rows={8} value={text} onValue={setText} aria-label="Checklist items" placeholder={"Measure the roofline\nCheck outlets and timers\nPhoto of the front of the house"} /></label>
        </div>}
      </Modal>
    </Card>
  );
}
