"use client";

import { useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Btn, Field, Input, Textarea, Toggle } from "./ui";
import { FormFields } from "./FormFields";

/* The public "request work" form: put the link on a website or social profile. New requests land under Requests. */
export default function BookForm() {
  const [info, setInfo] = useState<any>(null);
  const [f, setF] = useState<any>({ times: [], source: "" });
  const [err, setErr] = useState("");
  const [sent, setSent] = useState<any>(null);
  const [ans, setAns] = useState<Record<string, any>>({});
  const [busy, setBusy] = useState(false);
  const embed = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("embed");
  useEffect(() => { const fid = new URLSearchParams(window.location.search).get("form"); fetch(`/api/book${fid ? `?form=${encodeURIComponent(fid)}` : ""}`).then((r) => r.json()).then(setInfo).catch(() => {}); }, []);
  if (!info) return <div className="p-10 text-center text-[var(--crm-muted)]">Loading…</div>;
  const set = (p: any) => setF((x: any) => ({ ...x, ...p }));
  const submit = async () => {
    setBusy(true); setErr("");
    try {
      const res = await fetch("/api/book", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...f, formId: info.form?.id, answers: ans, ref: new URLSearchParams(window.location.search).get("ref") || undefined }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      if (j.confirmUrl && !embed && /^https?:\/\//.test(j.confirmUrl)) { window.location.href = j.confirmUrl; return; }
      setSent(j);
    } catch (e: any) { setErr(e.message); } finally { setBusy(false); }
  };
  return (
    <div className={`crm-root min-h-screen ${embed ? "bg-white" : "bg-[#F5F6F8]"} px-4 py-8`} style={{ ["--crm-accent" as any]: info.company.color }}>
      <div className="mx-auto max-w-xl">
        {!embed && (
          <div className="mb-5 flex items-center gap-3">
            {info.company.logoUrl ? <img src={info.company.logoUrl} alt="" className="h-12 w-12 rounded-lg object-contain" /> : <span className="crm-accent-bg flex h-12 w-12 items-center justify-center rounded-lg text-xl font-extrabold text-white">{info.company.name.slice(0, 1)}</span>}
            <div><div className="text-[20px] font-extrabold text-[var(--crm-ink)]">{info.company.name}</div><div className="text-[13px] text-[var(--crm-muted)]">{info.company.phone}</div></div>
          </div>
        )}
        <div className="rounded-2xl border border-slate-200 bg-white p-6">
          {!info.open ? <p className="text-[var(--crm-text)]">Online requests are closed right now. Please call us{info.company.phone ? ` at ${info.company.phone}` : ""}.</p> : sent ? (
            <div className="py-6 text-center"><CheckCircle2 className="mx-auto text-emerald-600" size={40} /><div className="mt-3 text-[18px] font-bold">{sent.confirmTitle || "Thanks! We got your request."}</div><p className="mt-1 whitespace-pre-line text-[var(--crm-text)]">{sent.confirmBody || "We'll reach out shortly."}</p></div>
          ) : (
            <div className="space-y-4">
              <h1 className="text-[20px] font-extrabold text-[var(--crm-ink)]">{info.form?.name && info.form.name !== "Request form" ? info.form.name : "Request a quote or service"}</h1>
              <div className="text-[16px] font-bold text-[var(--crm-ink)]">Contact details</div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="First name"><Input value={f.firstName ?? ""} onValue={(v) => set({ firstName: v })} autoComplete="given-name" /></Field>
                <Field label="Last name"><Input value={f.lastName ?? ""} onValue={(v) => set({ lastName: v })} autoComplete="family-name" /></Field>
                <Field label="Email"><Input type="email" value={f.email ?? ""} onValue={(v) => set({ email: v })} autoComplete="email" /></Field>
                <Field label="Phone"><Input type="tel" value={f.phone ?? ""} onValue={(v) => set({ phone: v })} autoComplete="tel" /></Field>
              </div>
              {info.form?.askAddress !== false && <><div className="text-[16px] font-bold text-[var(--crm-ink)]">Address</div><div className="grid gap-3 sm:grid-cols-2">
                <Field label="Street address" className="sm:col-span-2"><Input value={f.street1 ?? ""} onValue={(v) => set({ street1: v })} autoComplete="street-address" /></Field>
                <Field label="City"><Input value={f.city ?? ""} onValue={(v) => set({ city: v })} /></Field>
                <div className="grid grid-cols-2 gap-2"><Field label="State"><Input value={f.state ?? ""} onValue={(v) => set({ state: v })} /></Field><Field label="ZIP"><Input value={f.zip ?? ""} onValue={(v) => set({ zip: v })} /></Field></div>
              </div></>}
              {info.form ? <FormFields form={info.form} value={ans} onChange={setAns} /> : <>
              <Field label="What do you need?"><Input value={f.service ?? ""} onValue={(v) => set({ service: v })} /></Field>
              <Field label="Details"><Textarea rows={4} value={f.details ?? ""} onValue={(v) => set({ details: v })} /></Field></>}
              {info.form?.askAvailability !== false && <><Field label="A day that works for a visit"><Input type="date" value={f.preferredDate ?? ""} onValue={(v) => set({ preferredDate: v })} /></Field>
              <div className="flex flex-wrap gap-4">{["morning", "afternoon", "evening"].map((t) => <Toggle key={t} checked={f.times.includes(t)} onChange={(v) => set({ times: v ? [...f.times, t] : f.times.filter((x: string) => x !== t) })} label={t[0].toUpperCase() + t.slice(1)} />)}</div></>}
              {info.form?.askSource !== false && <Field label="How did you hear about us?"><select className="w-full rounded-lg border border-slate-300 px-3 py-2 text-[14px]" value={f.source} onChange={(e) => set({ source: e.target.value })}><option value="">Choose</option>{info.sources.map((s: string) => <option key={s}>{s}</option>)}</select></Field>}
              <input className="hidden" tabIndex={-1} autoComplete="off" value={f.website ?? ""} onChange={(e) => set({ website: e.target.value })} aria-hidden />
              {err && <div className="rounded-lg bg-rose-50 p-2 text-[14px] text-rose-700">{err}</div>}
              <Btn kind="primary" className="w-full" disabled={busy} onClick={submit}>Send request</Btn>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
