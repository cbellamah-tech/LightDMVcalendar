"use client";

import type { RequestForm } from "@/lib/crm/types";
import { Input, inputCls, Textarea, Toggle } from "./ui";

/** A request form's own sections and questions, filled in by a client online or by the office on New Request. */
export function FormFields({ form, value, onChange, heading = true }: { form: RequestForm; value: Record<string, any>; onChange: (v: Record<string, any>) => void; heading?: boolean }) {
  const set = (id: string, v: any) => onChange({ ...value, [id]: v });
  return (
    <div className="space-y-5">
      {form.sections.map((sec) => (
        <div key={sec.id} className="space-y-3">
          {heading && sec.title && <div className="text-[16px] font-bold leading-[21px] text-[var(--crm-ink)]">{sec.title}</div>}
          {sec.questions.map((q) => {
            const v = value[q.id];
            const label = <div className="mb-1 text-[14px] font-semibold text-[var(--crm-ink)]">{q.label}{q.required && <span className="text-[#D24232]"> *</span>}</div>;
            switch (q.type) {
              case "paragraph": return <label key={q.id} className="block">{label}<Textarea rows={3} value={v ?? ""} onValue={(x) => set(q.id, x)} aria-label={q.label} /></label>;
              case "number": return <label key={q.id} className="block">{label}<Input type="number" inputMode="decimal" value={v ?? ""} onValue={(x) => set(q.id, x)} aria-label={q.label} /></label>;
              case "date": return <label key={q.id} className="block">{label}<input type="date" className={inputCls} value={v ?? ""} onChange={(e) => set(q.id, e.target.value)} aria-label={q.label} /></label>;
              case "dropdown": return <label key={q.id} className="block">{label}<select className={inputCls} value={v ?? ""} onChange={(e) => set(q.id, e.target.value)} aria-label={q.label}><option value="">Choose an option</option>{(q.options ?? []).map((o) => <option key={o}>{o}</option>)}</select></label>;
              case "choice": return <fieldset key={q.id}>{label}<div className="flex flex-wrap gap-x-5 gap-y-2">{(q.options ?? []).map((o) => <label key={o} className="inline-flex items-center gap-2 text-[14px]"><input type="radio" name={q.id} checked={v === o} onChange={() => set(q.id, o)} />{o}</label>)}</div></fieldset>;
              case "checkboxes": { const arr: string[] = Array.isArray(v) ? v : []; return <fieldset key={q.id}>{label}<div className="flex flex-wrap gap-x-5 gap-y-2">{(q.options ?? []).map((o) => <Toggle key={o} checked={arr.includes(o)} onChange={(on) => set(q.id, on ? [...arr, o] : arr.filter((x) => x !== o))} label={o} />)}</div></fieldset>; }
              default: return <label key={q.id} className="block">{label}<Input value={v ?? ""} onValue={(x) => set(q.id, x)} aria-label={q.label} /></label>;
            }
          })}
        </div>
      ))}
    </div>
  );
}

/** Saved answers, grouped by section, the way a request shows them. */
export function AnswersView({ answers }: { answers: { section?: string; q: string; a: string }[] }) {
  const groups: [string, typeof answers][] = [];
  for (const x of answers) { const g = groups.find((y) => y[0] === (x.section || "")); if (g) g[1].push(x); else groups.push([x.section || "", [x]]); }
  return (
    <div className="space-y-4">
      {groups.map(([title, xs]) => (
        <div key={title}>
          {title && <h3 className="mb-2 text-[16px] font-bold leading-[21px] text-[var(--crm-ink)]">{title}</h3>}
          <dl className="space-y-3 text-[14px] leading-[18px]">{xs.map((x, i) => <div key={i}><dt className="text-[var(--crm-muted)]">{x.q}</dt><dd className="mt-1 whitespace-pre-line text-[var(--crm-text)]">{x.a}</dd></div>)}</dl>
        </div>
      ))}
    </div>
  );
}
