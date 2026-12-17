"use client";

import { FormFields } from "./FormFields";
import { useEffect, useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { DocPreview } from "./editors";
import { Btn, Field, fmt$, fmtDate, fmtTime, Input, Modal, NumInput, Pill, StatusPill, Textarea, Toggle, Toaster, toast } from "./ui";
import { totals as calc } from "@/lib/crm/money";

/* The client's own page: quotes to approve, invoices to pay, visits coming up, and a way to ask for more work. */

async function hub<T = any>(token: string, body?: any): Promise<T> {
  const res = await fetch(`/api/hub/${token}`, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error || "Something went wrong");
  return j;
}

export default function HubClient({ token, focus }: { token: string; focus: string }) {
  const [d, setD] = useState<any>(null);
  const [err, setErr] = useState("");
  const [tab, setTab] = useState<"home" | "quote" | "invoice" | "request">("home");
  const [sel, setSel] = useState<string>("");
  const load = () => hub(token).then(setD).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
    const [kind, id] = focus.split("/");
    if ((kind === "quote" || kind === "invoice") && id) { setTab(kind); setSel(id); hub(token, { action: "viewed", kind, id }).catch(() => {}); }
    const paid = new URLSearchParams(window.location.search).get("paid");
    if (paid) hub(token, { action: "confirm", session: paid }).then(() => { toast("Payment received. Thank you!"); load(); window.history.replaceState(null, "", window.location.pathname); }).catch((e) => toast(e.message, true));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (err) return <div className="mx-auto max-w-md p-10 text-center text-[var(--crm-text)]">{err}</div>;
  if (!d) return <div className="p-10 text-center text-[var(--crm-muted)]">Loading…</div>;
  const open = (kind: "quote" | "invoice", id: string) => { setTab(kind); setSel(id); hub(token, { action: "viewed", kind, id }).catch(() => {}); window.scrollTo(0, 0); };
  const accent = d.company.color || "#0F766E";
  const due = d.invoices.filter((i: any) => ["awaiting", "past_due"].includes(i.view.key));
  const pending = d.quotes.filter((q: any) => ["sent", "changes"].includes(q.status));
  return (
    <div className="crm-root min-h-screen bg-[#F5F6F8]" style={{ ["--crm-accent" as any]: accent }}>
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-4xl items-center gap-3 px-4 py-4">
          {d.company.logoUrl ? <img src={d.company.logoUrl} alt="" className="h-10 w-10 rounded-lg object-contain" /> : <span className="crm-accent-bg flex h-10 w-10 items-center justify-center rounded-lg text-lg font-extrabold text-white">{d.company.name.slice(0, 1)}</span>}
          <div className="min-w-0 flex-1"><div className="truncate text-[17px] font-extrabold text-[var(--crm-ink)]">{d.company.name}</div><div className="text-[12px] text-[var(--crm-muted)]">{[d.company.phone, d.company.email].filter(Boolean).join(" · ")}</div></div>
          <div className="text-right text-[13px] text-[var(--crm-text)]">Hi {d.client.firstName || d.client.name}</div>
        </div>
        <nav className="mx-auto flex max-w-4xl gap-1 overflow-x-auto px-4">
          {[["home", "Overview"], ...(d.hub.showLists !== false || tab === "quote" ? [["quote", d.hub.showLists !== false ? `Quotes (${d.quotes.length})` : "Quote"]] : []), ...(d.hub.showLists !== false || tab === "invoice" ? [["invoice", d.hub.showLists !== false ? `Invoices (${d.invoices.length})` : "Invoice"]] : []), ...(d.hub.requestWork ? [["request", "Request work"]] : [])].map(([k, l]) => (
            <button key={k} onClick={() => { if (k === tab && d.hub.showLists === false) return; setTab(k as any); setSel(""); }} className={`-mb-px whitespace-nowrap border-b-2 px-3 py-2.5 text-[14px] font-semibold ${tab === k ? "crm-accent-border crm-accent-text" : "border-transparent text-[var(--crm-muted)]"}`}>{l}</button>
          ))}
        </nav>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-6">
        {tab === "home" && (
          <div className="space-y-5">
            {(pending.length > 0 || due.length > 0) && (
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-2 text-[15px] font-bold text-[var(--crm-ink)]">Waiting on you</div>
                <ul className="space-y-2">
                  {pending.map((q: any) => <li key={q.id} className="flex items-center justify-between gap-3"><span className="text-[14px]">Quote #{q.num} · {q.title} · {fmt$(q.totals.total)}</span><Btn small kind="primary" onClick={() => open("quote", q.id)}>Review</Btn></li>)}
                  {due.map((i: any) => <li key={i.id} className="flex items-center justify-between gap-3"><span className="text-[14px]">Invoice #{i.num} · {fmt$(i.totals.balance)} due {fmtDate(i.dueDate, true)}</span><Btn small kind="primary" onClick={() => open("invoice", i.id)}>View and pay</Btn></li>)}
                </ul>
              </div>
            )}
            <div className="grid gap-5 sm:grid-cols-2">
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-2 text-[15px] font-bold text-[var(--crm-ink)]">Coming up</div>
                {!d.visits.length ? <div className="text-[14px] text-[var(--crm-muted)]">Nothing scheduled right now.</div> : <ul className="space-y-1.5 text-[14px]">{d.visits.map((v: any) => <li key={v.id}><b>{fmtDate(v.date, true)}</b>{v.when ? ` · ${v.when}` : ""} · {v.title}</li>)}</ul>}
              </div>
              <div className="rounded-xl border border-slate-200 bg-white p-4">
                <div className="mb-2 text-[15px] font-bold text-[var(--crm-ink)]">Your account</div>
                <div className="text-[14px] text-[var(--crm-text)]">{d.client.name}<br />{d.client.address}<br />{d.client.email}<br />{d.client.phone}</div>
                <div className="mt-2 text-[14px]">Balance: <b>{fmt$(d.balance)}</b></div>
              </div>
              {d.hours && (
                <div className="rounded-xl border border-slate-200 bg-white p-4">
                  <div className="mb-2 text-[15px] font-bold text-[var(--crm-ink)]">Business hours</div>
                  <ul className="space-y-0.5 text-[14px] text-[var(--crm-text)]">{["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map((day, k) => { const h = d.hours[String(k)]; return <li key={day} className="flex justify-between gap-4"><span>{day}</span><span>{h ? `${fmtTime(h.open)} – ${fmtTime(h.close)}` : "Closed"}</span></li>; })}</ul>
                </div>
              )}
            </div>
            {d.done.length > 0 && <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="mb-2 text-[15px] font-bold text-[var(--crm-ink)]">Work completed</div><ul className="space-y-1 text-[14px] text-[var(--crm-text)]">{d.done.map((v: any) => <li key={v.id}>{fmtDate(v.date, true)} · {v.title}</li>)}</ul></div>}
          </div>
        )}
        {tab === "quote" && (sel || d.hub.showLists === false ? <QuoteView d={d} q={d.quotes.find((x: any) => x.id === sel)} token={token} reload={load} back={() => setSel("")} /> : <DocList rows={d.quotes} kind="quote" onOpen={(id) => open("quote", id)} />)}
        {tab === "invoice" && (sel || d.hub.showLists === false ? <InvoiceView d={d} i={d.invoices.find((x: any) => x.id === sel)} token={token} back={() => setSel("")} /> : <DocList rows={d.invoices} kind="invoice" onOpen={(id) => open("invoice", id)} />)}
        {tab === "request" && <RequestForm d={d} token={token} done={() => { setTab("home"); load(); }} />}
      </main>
      <footer className="pb-8 text-center text-[12px] text-[var(--crm-muted)]">{d.company.name}{d.company.website ? ` · ${d.company.website}` : ""}</footer>
      <Toaster />
    </div>
  );
}

function DocList({ rows, kind, onOpen }: { rows: any[]; kind: "quote" | "invoice"; onOpen: (id: string) => void }) {
  if (!rows.length) return <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-[var(--crm-muted)]">No {kind}s yet.</div>;
  return (
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
      {rows.map((r) => (
        <li key={r.id}><button onClick={() => onOpen(r.id)} className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#EEECE7]">
          <span><span className="block text-[14px] font-semibold text-[var(--crm-ink)]">{kind === "quote" ? "Quote" : "Invoice"} #{r.num} · {r.title || r.subject}</span><span className="text-[12px] text-[var(--crm-muted)]">{fmtDate((r.issueDate || r.sentAt || "").slice(0, 10), true)}</span></span>
          <span className="flex items-center gap-3"><StatusPill v={r.view} /><b className="tabular-nums">{fmt$(kind === "quote" ? r.totals.total : r.totals.balance || r.totals.total)}</b></span>
        </button></li>
      ))}
    </ul>
  );
}

function QuoteView({ d, q, token, reload, back }: { d: any; q: any; token: string; reload: () => void; back: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set((q?.items ?? []).filter((l: any) => l.optional && l.selected).map((l: any) => l.id)));
  const [sign, setSign] = useState(false);
  const [name, setName] = useState("");
  const [changes, setChanges] = useState(false);
  const [note, setNote] = useState("");
  const live = useMemo(() => q && ({ ...q, items: q.items.map((l: any) => (l.optional ? { ...l, selected: picked.has(l.id) } : l)) }), [q, picked]);
  if (!q) return <div className="text-[var(--crm-muted)]">That quote isn&apos;t available.</div>;
  const t = calc(live, { taxRates: d.taxRates });
  const canAct = ["sent", "changes"].includes(q.status) && q.view.key !== "expired";
  const optional = q.items.filter((l: any) => l.optional);
  return (
    <div>
      {d.hub.showLists !== false && <button onClick={back} className="mb-3 text-[13px] font-semibold text-[var(--crm-muted)]">← All quotes</button>}
      {q.status === "approved" || q.status === "converted" ? (
        <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-[14px] text-emerald-800"><CheckCircle2 size={18} />Approved {fmtDate(q.approvedAt?.slice(0, 10), true)}{q.approvedBy ? ` by ${q.approvedBy}` : ""}. Thank you!</div>
      ) : q.status === "changes" ? <div className="mb-4 rounded-xl border border-violet-200 bg-violet-50 p-4 text-[14px] text-violet-900">You asked for changes. We&apos;ll send an updated quote.</div> : null}
      {canAct && optional.length > 0 && (
        <div className="mb-4 rounded-xl border border-violet-200 bg-white p-4">
          <div className="mb-2 text-[15px] font-bold">Add any extras you&apos;d like</div>
          <div className="space-y-2">{optional.map((l: any) => <div key={l.id}><Toggle checked={picked.has(l.id)} onChange={(v) => { const s = new Set(picked); v ? s.add(l.id) : s.delete(l.id); setPicked(s); }} label={<span><b>{l.name}</b> · {fmt$(l.qty * l.unitPrice)}</span>} /></div>)}</div>
        </div>
      )}
      <DocPreview kind="Quote" doc={live} client={{ name: d.client.name, email: d.client.email, phone: d.client.phone, address: d.client.address }} company={d.company} totals={t} taxRates={d.taxRates} />
      {canAct && (
        <div className="sticky bottom-0 mt-4 flex flex-wrap justify-end gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-lg">
          {d.hub.requestChanges && <Btn onClick={() => setChanges(true)}>Ask for changes</Btn>}
          {d.hub.approveQuotes && <Btn kind="primary" onClick={() => setSign(true)}>Approve {fmt$(t.total)}</Btn>}
        </div>
      )}
      {(q.status === "approved" || q.status === "converted") && t.deposit > q.depositPaid && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-[14px]">
          <div className="font-bold">Deposit to book: {fmt$(t.deposit - q.depositPaid)}</div>
          {d.online ? <div className="mt-2"><Btn kind="primary" onClick={async () => { try { const r = await hub(token, { action: "pay", kind: "quote", id: q.id }); window.location.href = r.url; } catch (e: any) { toast(e.message, true); } }}>Pay the deposit</Btn></div> : d.paymentInstructions && <p className="mt-1 whitespace-pre-line text-[var(--crm-text)]">{d.paymentInstructions}</p>}
        </div>
      )}
      <Modal open={sign} onClose={() => setSign(false)} title="Approve this quote" footer={<><Btn onClick={() => setSign(false)}>Cancel</Btn><Btn kind="primary" onClick={async () => { try { await hub(token, { action: "approve", id: q.id, signature: name, selected: [...picked] }); toast("Approved. Thank you!"); setSign(false); reload(); } catch (e: any) { toast(e.message, true); } }}>Approve</Btn></>}>
        <p className="mb-3 text-[14px] text-[var(--crm-text)]">Total {fmt$(t.total)}{t.deposit ? `, with a ${fmt$(t.deposit)} deposit to book` : ""}.{d.hub.requireSignature !== false ? " Type your full name to sign." : ""}</p>
        {d.hub.requireSignature !== false && <Field label="Your name"><Input value={name} onValue={setName} placeholder={d.client.name} /></Field>}
      </Modal>
      <Modal open={changes} onClose={() => setChanges(false)} title="Ask for changes" footer={<><Btn onClick={() => setChanges(false)}>Cancel</Btn><Btn kind="primary" onClick={async () => { try { await hub(token, { action: "changes", id: q.id, note }); toast("Sent. We'll update your quote."); setChanges(false); reload(); } catch (e: any) { toast(e.message, true); } }}>Send</Btn></>}>
        <Field label="What would you like changed?"><Textarea rows={5} value={note} onValue={setNote} /></Field>
      </Modal>
    </div>
  );
}

function InvoiceView({ d, i, token, back }: { d: any; i: any; token: string; back: () => void }) {
  const [amt, setAmt] = useState<number | "">("");
  const [tipPct, setTipPct] = useState<number | "custom" | 0>(0);
  const [tipCustom, setTipCustom] = useState<number | "">("");
  const [busy, setBusy] = useState(false);
  if (!i) return <div className="text-[var(--crm-muted)]">That invoice isn&apos;t available.</div>;
  const owing = ["awaiting", "past_due"].includes(i.view.key);
  const bal = i.totals.balance;
  const pay = i.allowPartial && amt !== "" && amt > 0 ? Math.min(amt, bal) : bal;
  const tip = !d.payments?.tips ? 0 : tipPct === "custom" ? Number(tipCustom) || 0 : Math.round(pay * (tipPct as number)) / 100;
  const go = async () => {
    setBusy(true);
    try { const r = await hub(token, { action: "pay", kind: "invoice", id: i.id, amount: pay, tip }); window.location.href = r.url; } catch (e: any) { toast(e.message, true); setBusy(false); }
  };
  return (
    <div>
      {d.hub.showLists !== false && <button onClick={back} className="mb-3 text-[13px] font-semibold text-[var(--crm-muted)]">← All invoices</button>}
      {i.view.key === "paid" && <div className="mb-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-[14px] text-emerald-800"><CheckCircle2 size={18} />Paid in full. Thank you!</div>}
      {i.payments.some((p: any) => p.status === "pending") && <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-[14px] text-amber-900">Your bank payment is on its way. Bank payments take a few business days to clear.</div>}
      <DocPreview kind="Invoice" doc={i} client={{ name: d.client.name, email: d.client.email, phone: d.client.phone, address: d.client.address }} company={d.company} totals={i.totals} taxRates={d.taxRates} payments={i.payments} />
      {owing && (
        <div className="sticky bottom-0 mt-4 rounded-xl border border-slate-200 bg-white p-4 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-3"><div className="text-[16px] font-extrabold">Balance due {fmt$(bal)} <Pill tone={i.view.tone}>{i.view.label}</Pill></div></div>
          {d.online && (
            <div className="mt-3 space-y-3">
              {i.allowPartial && (
                <Field label="Amount to pay"><div className="flex max-w-xs items-center gap-2"><NumInput value={amt === "" ? bal : amt} onValue={setAmt} /><span className="text-[12px] text-[var(--crm-muted)]">of {fmt$(bal)}</span></div></Field>
              )}
              {d.payments?.tips && (
                <div>
                  <div className="mb-1 text-[12px] font-semibold text-[var(--crm-text)]">Add a tip?</div>
                  <div className="flex flex-wrap gap-2">
                    {([0, 10, 15, 20, "custom"] as const).map((t) => <button key={String(t)} onClick={() => setTipPct(t)} className={`rounded-lg border px-3 py-1.5 text-[14px] font-semibold ${tipPct === t ? "border-[#112E5B] bg-[#112E5B] text-white" : "border-slate-300 text-[var(--crm-text)]"}`}>{t === 0 ? "No tip" : t === "custom" ? "Custom" : `${t}%`}</button>)}
                    {tipPct === "custom" && <div className="w-28"><NumInput value={tipCustom} onValue={setTipCustom} placeholder="$" /></div>}
                  </div>
                </div>
              )}
              <div className="flex justify-end"><Btn kind="primary" onClick={go} disabled={busy || pay < 0.5}>{busy ? "Opening secure payment..." : `Pay ${fmt$(pay + tip)}`}</Btn></div>
              <div className="text-right text-[12px] text-[var(--crm-muted)]">{d.cardLimit != null && pay + tip > d.cardLimit ? `Bank payment (ACH) only for amounts over ${fmt$(d.cardLimit, false)}` : "Card or bank payment"}, processed securely by Stripe.</div>
            </div>
          )}
          {d.paymentInstructions && <p className="mt-2 whitespace-pre-line text-[14px] text-[var(--crm-text)]">{d.paymentInstructions}</p>}
        </div>
      )}
      <div className="mt-3 text-right"><Btn small onClick={() => window.print()}>Print or save as PDF</Btn></div>
    </div>
  );
}

function RequestForm({ d, token, done }: { d: any; token: string; done: () => void }) {
  const [r, setR] = useState<any>({ title: "", details: "", times: [], propertyId: d.client.properties[0]?.id });
  const [ans, setAns] = useState<Record<string, any>>({});
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="mb-3 text-[17px] font-bold">What can we help with?</div>
      <div className="space-y-3">
        {d.form ? <FormFields form={d.form} value={ans} onChange={setAns} /> : <>
        <Field label="Service"><Input value={r.title} onValue={(v) => setR({ ...r, title: v })} /></Field>
        <Field label="Details"><Textarea rows={4} value={r.details} onValue={(v) => setR({ ...r, details: v })} /></Field></>}
        {d.client.properties.length > 1 && <Field label="Where"><select className="w-full rounded-lg border border-slate-300 px-3 py-2" value={r.propertyId} onChange={(e) => setR({ ...r, propertyId: e.target.value })}>{d.client.properties.map((p: any) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></Field>}
        <Field label="A day that works"><Input type="date" value={r.preferredDate ?? ""} onValue={(v) => setR({ ...r, preferredDate: v })} /></Field>
        <div className="flex flex-wrap gap-4">{["morning", "afternoon", "evening"].map((t) => <Toggle key={t} checked={r.times.includes(t)} onChange={(v) => setR({ ...r, times: v ? [...r.times, t] : r.times.filter((x: string) => x !== t) })} label={t[0].toUpperCase() + t.slice(1)} />)}</div>
        <Btn kind="primary" onClick={async () => { try { await hub(token, { action: "request", ...r, ...(d.form ? { formId: d.form.id, answers: ans } : {}) }); toast("Got it. We'll be in touch soon."); done(); } catch (e: any) { toast(e.message, true); } }}>Send request</Btn>
      </div>
    </div>
  );
}
