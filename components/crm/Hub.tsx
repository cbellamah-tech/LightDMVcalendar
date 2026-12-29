"use client";

import { FormFields } from "./FormFields";
import { useEffect, useMemo, useState } from "react";
import { Camera, Check, CheckCircle2, Copy, Play, Share2, X } from "lucide-react";
import { uploadFile } from "./Camera";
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
  const [tab, setTab] = useState<"home" | "quote" | "invoice" | "request" | "photos" | "service">("home");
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
          {[["home", "Overview"], ...(d.hub.showLists !== false || tab === "quote" ? [["quote", d.hub.showLists !== false ? `Quotes (${d.quotes.length})` : "Quote"]] : []), ...(d.hub.showLists !== false || tab === "invoice" ? [["invoice", d.hub.showLists !== false ? `Invoices (${d.invoices.length})` : "Invoice"]] : []), ...(d.photos?.length ? [["photos", `Photos (${d.photos.length})`]] : []), ...(d.hub.requestWork ? [["request", "Request work"]] : []), ...(d.serviceTickets ? [["service", "Report a problem"]] : [])].map(([k, l]) => (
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
            {d.neighbors && <NeighborsCard n={d.neighbors} company={d.company.name} />}
            {d.referral && <ReferralCard r={d.referral} company={d.company.name} />}
            {d.serviceTickets && <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4"><div><div className="text-[15px] font-bold text-[var(--crm-ink)]">Something not working?</div><div className="text-[14px] text-[var(--crm-text)]">Send us a photo and we&apos;ll put a crew on it.</div></div><Btn onClick={() => setTab("service")}>Report a problem</Btn></div>}
            {d.done.length > 0 && <div className="rounded-xl border border-slate-200 bg-white p-4"><div className="mb-2 text-[15px] font-bold text-[var(--crm-ink)]">Work completed</div><ul className="space-y-1 text-[14px] text-[var(--crm-text)]">{d.done.map((v: any) => <li key={v.id}>{fmtDate(v.date, true)} · {v.title}</li>)}</ul></div>}
          </div>
        )}
        {tab === "quote" && (sel || d.hub.showLists === false ? <QuoteView d={d} q={d.quotes.find((x: any) => x.id === sel)} token={token} reload={load} back={() => setSel("")} /> : <DocList rows={d.quotes} kind="quote" onOpen={(id) => open("quote", id)} />)}
        {tab === "invoice" && (sel || d.hub.showLists === false ? <InvoiceView d={d} i={d.invoices.find((x: any) => x.id === sel)} token={token} back={() => setSel("")} /> : <DocList rows={d.invoices} kind="invoice" onOpen={(id) => open("invoice", id)} />)}
        {tab === "photos" && <PhotoWall photos={d.photos} />}
        {tab === "service" && <ServiceForm d={d} token={token} done={() => { setTab("home"); load(); }} />}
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

/* The client's quote: their house first, then each part of the job as a big picture card. Included work is
   marked plainly; extras are big tap-to-add cards (recommended ones come pre-added and say so). The total
   updates as they tap, and the Approve / Request changes bar stays pinned at the bottom on phones. */
function QuoteView({ d, q, token, reload, back }: { d: any; q: any; token: string; reload: () => void; back: () => void }) {
  const [picked, setPicked] = useState<Set<string>>(new Set((q?.items ?? []).filter((l: any) => l.optional && (l.selected || (l.recommended && !["approved", "converted"].includes(q.status)))).map((l: any) => l.id)));
  const [sign, setSign] = useState(false);
  const [name, setName] = useState("");
  const [changes, setChanges] = useState(false);
  const [note, setNote] = useState("");
  const [big, setBig] = useState("");
  const [doc, setDoc] = useState(false);
  const live = useMemo(() => q && ({ ...q, items: q.items.map((l: any) => (l.optional ? { ...l, selected: picked.has(l.id) } : l)) }), [q, picked]);
  if (!q) return <div className="text-[var(--crm-muted)]">That quote isn&apos;t available.</div>;
  const t = calc(live, { taxRates: d.taxRates });
  const canAct = ["sent", "changes"].includes(q.status) && q.view.key !== "expired";
  const done = q.status === "approved" || q.status === "converted";
  const base = q.items.filter((l: any) => !l.optional);
  const extras = q.items.filter((l: any) => l.optional);
  const hero = q.introImage || q.images?.[0] || q.items.find((l: any) => l.imageUrl)?.imageUrl;
  const toggle = (id: string) => { if (!canAct) return; const n = new Set(picked); n.has(id) ? n.delete(id) : n.add(id); setPicked(n); };
  const price = (l: any) => fmt$(l.qty * l.unitPrice);
  const Card = ({ l, opt }: { l: any; opt?: boolean }) => {
    const on = !opt || picked.has(l.id);
    return (
      <div role={opt && canAct ? "checkbox" : undefined} aria-checked={opt ? on : undefined} tabIndex={opt && canAct ? 0 : undefined} onKeyDown={(e) => { if (opt && (e.key === " " || e.key === "Enter")) { e.preventDefault(); toggle(l.id); } }} onClick={opt ? () => toggle(l.id) : undefined}
        className={`overflow-hidden rounded-2xl border-2 bg-white transition ${opt && canAct ? "cursor-pointer" : ""} ${opt ? (on ? "crm-accent-border shadow-md" : "border-slate-200 hover:border-slate-300") : "border-transparent shadow-sm"}`}>
        {l.imageUrl ? (
          <div className="relative">
            <img src={l.imageUrl} alt={l.name} className={`aspect-[16/10] w-full object-cover ${opt && !on ? "opacity-80" : ""}`} onClick={(e) => { if (!opt) { e.stopPropagation(); setBig(l.imageUrl); } }} />
            {l.recommended && <span className="absolute left-3 top-3 rounded-full bg-amber-400 px-3 py-1 text-[12px] font-extrabold uppercase tracking-wide text-[#3B2A00] shadow">Recommended</span>}
            {opt && <button type="button" aria-label="View larger" className="absolute bottom-3 right-3 rounded-full bg-black/55 px-3 py-1 text-[12px] font-semibold text-white" onClick={(e) => { e.stopPropagation(); setBig(l.imageUrl); }}>View larger</button>}
          </div>
        ) : l.recommended ? <div className="px-5 pt-4"><span className="rounded-full bg-amber-400 px-3 py-1 text-[12px] font-extrabold uppercase tracking-wide text-[#3B2A00]">Recommended</span></div> : null}
        <div className="flex items-start gap-4 p-5">
          {opt ? (
            <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2 ${on ? "crm-accent-bg border-transparent text-white" : "border-slate-300 bg-white"}`}>{on && <Check size={20} strokeWidth={3} />}</span>
          ) : <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><Check size={18} strokeWidth={3} /></span>}
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <div className="text-[18px] font-bold leading-snug text-[var(--crm-ink)]">{l.name}{l.qty !== 1 && q.show?.qty !== false ? <span className="font-semibold text-[var(--crm-muted)]"> × {l.qty}</span> : null}</div>
              {q.show?.lineTotals !== false && <div className="text-[18px] font-bold tabular-nums text-[var(--crm-ink)]">{opt ? "+" : ""}{price(l)}</div>}
            </div>
            {l.description && <p className="mt-1 whitespace-pre-line text-[15px] leading-relaxed text-[var(--crm-text)]">{l.description}</p>}
            <div className={`mt-2 text-[13px] font-semibold ${opt ? (on ? "crm-accent-text" : "text-[var(--crm-muted)]") : "text-emerald-700"}`}>{opt ? (canAct ? (on ? "Added to your quote · tap to remove" : "Tap to add this") : on ? "Added" : "Not added") : "Included"}</div>
          </div>
        </div>
      </div>
    );
  };
  return (
    <div className="pb-28 sm:pb-6">
      {d.hub.showLists !== false && <button onClick={back} className="mb-3 text-[13px] font-semibold text-[var(--crm-muted)]">← All quotes</button>}
      <section className="overflow-hidden rounded-3xl bg-[#0B1A33] text-white shadow-lg">
        {hero && <img src={hero} alt="Your home" className="aspect-[16/9] w-full object-cover sm:aspect-[21/9]" onClick={() => setBig(hero)} />}
        <div className="flex flex-wrap items-end justify-between gap-3 p-5 sm:p-7">
          <div className="min-w-0">
            <div className="text-[13px] font-semibold uppercase tracking-wider text-white/70">Quote #{q.num} for {d.client.name}</div>
            <h1 className="mt-1 text-[28px] font-extrabold leading-tight !text-white sm:text-[34px]">{q.title || "Your quote"}</h1>
            {d.client.address && <div className="mt-1 text-[14px] text-white/80">{d.client.address}</div>}
          </div>
          <div className="text-right"><div className="text-[13px] text-white/70">Total</div><div className="text-[30px] font-extrabold tabular-nums">{fmt$(t.total)}</div></div>
        </div>
      </section>
      {done ? (
        <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-[15px] text-emerald-800"><CheckCircle2 size={20} />Approved {fmtDate(q.approvedAt?.slice(0, 10), true)}{q.approvedBy ? ` by ${q.approvedBy}` : ""}. Thank you!</div>
      ) : q.status === "changes" ? <div className="mt-4 rounded-xl border border-violet-200 bg-violet-50 p-4 text-[14px] text-violet-900">You asked for changes. We&apos;ll send an updated quote.</div> : q.view.key === "expired" ? <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-[14px] text-amber-900">This quote has expired. Ask us for an updated one.</div> : null}
      {(q.intro || q.message) && <p className="mt-5 whitespace-pre-line text-[16px] leading-relaxed text-[var(--crm-text)]">{q.intro || q.message}</p>}
      {d.neighbors && !done && <div className="mt-6"><NeighborsCard n={d.neighbors} company={d.company.name} /></div>}
      {base.length > 0 && <>
        <h2 className="mb-3 mt-7 text-[20px] font-extrabold text-[var(--crm-ink)]">What&apos;s included</h2>
        <div className="grid items-start gap-4 sm:grid-cols-2">{base.map((l: any) => <Card key={l.id} l={l} />)}</div>
      </>}
      {extras.length > 0 && <>
        <h2 className="mt-8 text-[20px] font-extrabold text-[var(--crm-ink)]">{canAct ? "Pick your add-ons" : "Add-ons"}</h2>
        {canAct && <p className="mb-3 mt-1 text-[15px] text-[var(--crm-text)]">Tap a picture to add it or take it off. Your total updates as you go.</p>}
        <div className="grid items-start gap-4 sm:grid-cols-2">{extras.map((l: any) => <Card key={l.id} l={l} opt />)}</div>
      </>}
      <section className="mt-8 rounded-2xl bg-white p-5 shadow-sm sm:ml-auto sm:max-w-sm">
        <div className="space-y-1.5 text-[15px]">
          <div className="flex justify-between"><span>Subtotal</span><span className="tabular-nums">{fmt$(t.subtotal)}</span></div>
          {t.discount > 0 && <div className="flex justify-between text-emerald-700"><span>Discount</span><span className="tabular-nums">-{fmt$(t.discount)}</span></div>}
          {t.tax > 0 && <div className="flex justify-between"><span>Tax</span><span className="tabular-nums">{fmt$(t.tax)}</span></div>}
          <div className="flex justify-between border-t border-slate-200 pt-2 text-[20px] font-extrabold text-[var(--crm-ink)]"><span>Total</span><span className="tabular-nums">{fmt$(t.total)}</span></div>
          {t.deposit > 0 && <div className="flex justify-between text-[var(--crm-muted)]"><span>Deposit to book</span><span className="tabular-nums">{fmt$(t.deposit)}</span></div>}
        </div>
        {canAct && <div className="mt-4 hidden gap-2 sm:flex">{d.hub.requestChanges && <Btn className="flex-1" onClick={() => setChanges(true)}>Request Changes</Btn>}{d.hub.approveQuotes && <Btn kind="primary" className="flex-1" onClick={() => setSign(true)}>Approve</Btn>}</div>}
      </section>
      {(q.contract || q.expiresAt) && <div className="mt-6 text-[12px] leading-relaxed text-[var(--crm-muted)]">{q.expiresAt && <div>Good until {fmtDate(q.expiresAt.slice(0, 10), true)}.</div>}{q.contract && <button className="crm-link mt-1" onClick={() => setDoc(!doc)}>{doc ? "Hide" : "Read"} the terms</button>}{doc && <p className="mt-2 whitespace-pre-line">{q.contract}</p>}</div>}
      {canAct && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)] backdrop-blur sm:hidden">
          <div className="mb-2 flex items-baseline justify-between text-[14px]"><span className="text-[var(--crm-muted)]">Total{extras.length ? ` with ${[...picked].length} add-on${picked.size === 1 ? "" : "s"}` : ""}</span><b className="text-[18px] tabular-nums text-[var(--crm-ink)]">{fmt$(t.total)}</b></div>
          <div className="flex gap-2">{d.hub.requestChanges && <Btn className="flex-1" onClick={() => setChanges(true)}>Request Changes</Btn>}{d.hub.approveQuotes && <Btn kind="primary" className="flex-1" onClick={() => setSign(true)}>Approve</Btn>}</div>
        </div>
      )}
      {done && t.deposit > q.depositPaid && (
        <div className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-[14px]">
          <div className="font-bold">Deposit to book: {fmt$(t.deposit - q.depositPaid)}</div>
          {d.online ? <div className="mt-2"><Btn kind="primary" onClick={async () => { try { const r = await hub(token, { action: "pay", kind: "quote", id: q.id }); window.location.href = r.url; } catch (e: any) { toast(e.message, true); } }}>Pay the deposit</Btn></div> : d.paymentInstructions && <p className="mt-1 whitespace-pre-line text-[var(--crm-text)]">{d.paymentInstructions}</p>}
        </div>
      )}
      {big && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-3" onClick={() => setBig("")}><img src={big} alt="" className="max-h-full max-w-full rounded-lg" /><button aria-label="Close" className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white"><X size={22} /></button></div>}
      <Modal open={sign} onClose={() => setSign(false)} title="Approve this quote" footer={<><Btn onClick={() => setSign(false)}>Cancel</Btn><Btn kind="primary" onClick={async () => { try { await hub(token, { action: "approve", id: q.id, signature: name, selected: [...picked] }); toast("Approved. Thank you!"); setSign(false); reload(); } catch (e: any) { toast(e.message, true); } }}>Approve</Btn></>}>
        <div className="mb-3 space-y-1 text-[14px] text-[var(--crm-text)]">
          {base.map((l: any) => <div key={l.id} className="flex justify-between gap-3"><span>{l.name}</span><span className="tabular-nums">{price(l)}</span></div>)}
          {extras.filter((l: any) => picked.has(l.id)).map((l: any) => <div key={l.id} className="flex justify-between gap-3"><span>{l.name} <span className="text-[var(--crm-muted)]">(add-on)</span></span><span className="tabular-nums">{price(l)}</span></div>)}
          <div className="flex justify-between border-t border-slate-200 pt-1.5 font-bold text-[var(--crm-ink)]"><span>Total</span><span className="tabular-nums">{fmt$(t.total)}</span></div>
          {t.deposit > 0 && <div className="text-[var(--crm-muted)]">{fmt$(t.deposit)} deposit to book.</div>}
        </div>
        {d.hub.requireSignature !== false && <Field label="Type your full name to sign"><Input value={name} onValue={setName} placeholder={d.client.name} /></Field>}
      </Modal>
      <Modal open={changes} onClose={() => setChanges(false)} title="Request changes" footer={<><Btn onClick={() => setChanges(false)}>Cancel</Btn><Btn kind="primary" onClick={async () => { try { await hub(token, { action: "changes", id: q.id, note }); toast("Sent. We'll update your quote."); setChanges(false); reload(); } catch (e: any) { toast(e.message, true); } }}>Send</Btn></>}>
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

const PHASE: Record<string, string> = { before: "Before", during: "During", after: "Finished", takedown: "Takedown", issue: "Problem", other: "" };
const stamp = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" });

/** The client's own job photos, grouped by job, each with its caption and when it was taken. */
function PhotoWall({ photos }: { photos: any[] }) {
  const [big, setBig] = useState<any>(null);
  const groups = new Map<string, any[]>();
  for (const ph of photos) { const k = ph.fromClient ? "Photos you sent" : ph.job || "Your photos"; groups.set(k, [...(groups.get(k) ?? []), ph]); }
  return (
    <div className="space-y-6">
      {[...groups.entries()].map(([k, list]) => (
        <section key={k}>
          <h2 className="mb-3 text-[18px] font-bold text-[var(--crm-ink)]">{k}</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {list.map((ph) => (
              <button key={ph.id} onClick={() => setBig(ph)} className="overflow-hidden rounded-xl bg-white text-left shadow-sm">
                <div className="relative">{ph.kind === "video" ? <><video src={ph.url} muted playsInline preload="metadata" className="aspect-square w-full bg-black object-cover" /><Play className="absolute inset-0 m-auto text-white drop-shadow" size={36} /></> : <img src={ph.url} alt={ph.caption || ""} loading="lazy" className="aspect-square w-full object-cover" />}
                  {PHASE[ph.phase] && <span className="absolute left-2 top-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-semibold text-white">{PHASE[ph.phase]}</span>}</div>
                <div className="p-2.5"><div className="line-clamp-2 text-[13px] font-semibold text-[var(--crm-ink)]">{ph.caption || "Photo"}</div><div className="text-[12px] text-[var(--crm-muted)]">{stamp(ph.takenAt)}</div></div>
              </button>
            ))}
          </div>
        </section>
      ))}
      {big && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/90 p-3" onClick={() => setBig(null)}>
          {big.kind === "video" ? <video src={big.url} controls autoPlay playsInline className="max-h-[80vh] max-w-full rounded-lg" onClick={(e) => e.stopPropagation()} /> : <img src={big.url} alt="" className="max-h-[80vh] max-w-full rounded-lg" />}
          <div className="mt-3 text-center text-white"><div className="text-[15px] font-semibold">{big.caption}</div><div className="text-[13px] text-white/70">{stamp(big.takenAt)}</div></div>
          <button aria-label="Close" className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white"><X size={22} /></button>
        </div>
      )}
    </div>
  );
}

/** Refer a friend: the client's own link (it credits them when a friend books), with share and copy. */
function ReferralCard({ r, company }: { r: { link: string; reward?: string; friendOffer?: string; count: number }; company: string }) {
  const text = `I use ${company} for our lights.${r.friendOffer ? ` ${r.friendOffer}.` : ""} Book here: ${r.link}`;
  const share = async () => { try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast("Copied. Paste it in a text."); } } catch { /* closed */ } };
  return (
    <div className="rounded-xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 to-white p-5">
      <div className="text-[18px] font-extrabold text-[var(--crm-ink)]">Refer a friend</div>
      <p className="mt-1 text-[14px] text-[var(--crm-text)]">{r.reward ? `${r.reward} for every friend who books with your link.` : "Share your link. We'll know it was you."}{r.friendOffer ? ` Your friend gets ${r.friendOffer.replace(/^./, (c) => c.toLowerCase())}.` : ""}</p>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <code className="min-w-0 basis-full truncate rounded-lg sm:basis-0 sm:flex-1 border border-slate-200 bg-white px-3 py-2 text-[13px]">{r.link}</code>
        <Btn kind="primary" onClick={share}><Share2 size={15} /> Share</Btn>
        <Btn onClick={async () => { await navigator.clipboard.writeText(r.link).catch(() => {}); toast("Link copied"); }}><Copy size={15} /> Copy</Btn>
      </div>
      {r.count > 0 && <div className="mt-2 text-[13px] font-semibold text-emerald-700">{r.count} friend{r.count === 1 ? "" : "s"} booked with your link. Thank you!</div>}
    </div>
  );
}

/** Report a problem with photos: we book a crew for the next workday and keep it on the schedule until it's fixed. */
function ServiceForm({ d, token, done }: { d: any; token: string; done: () => void }) {
  const [what, setWhat] = useState("");
  const [prop, setProp] = useState(d.client.properties[0]?.id);
  const [shots, setShots] = useState<{ url: string; local: string; video: boolean }[]>([]);
  const [busy, setBusy] = useState("");
  const add = async (files: FileList) => {
    for (const f of Array.from(files).slice(0, 12 - shots.length)) {
      setBusy("Uploading…");
      try { const url = await uploadFile(`/api/hub/${token}`, f, f.type || "image/jpeg", "hub"); setShots((x) => [...x, { url, local: URL.createObjectURL(f), video: f.type.startsWith("video") }]); }
      catch (e: any) { toast(e.message, true); }
    }
    setBusy("");
  };
  const send = async () => {
    setBusy("Sending…");
    try { const r = await hub(token, { action: "service", details: what, propertyId: prop, photos: shots.map((s) => s.url) }); toast(r.date ? `Thanks. A crew is booked for ${fmtDate(r.date, true)}.` : "Thanks. We'll be in touch soon."); done(); }
    catch (e: any) { toast(e.message, true); } finally { setBusy(""); }
  };
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5">
      <div className="text-[17px] font-bold">Report a problem</div>
      <p className="mb-4 mt-1 text-[14px] text-[var(--crm-text)]">A strand out, a timer acting up, something knocked loose? Tell us and add a photo. We&apos;ll book a crew for the next work day.</p>
      <div className="space-y-4">
        <Field label="What's wrong?"><Textarea rows={4} value={what} onValue={setWhat} placeholder="The lights on the left side of the roof aren't coming on." /></Field>
        {d.client.properties.length > 1 && <Field label="Where"><select className="w-full rounded-lg border border-slate-300 px-3 py-2" value={prop} onChange={(e) => setProp(e.target.value)}>{d.client.properties.map((p: any) => <option key={p.id} value={p.id}>{p.label}</option>)}</select></Field>}
        <div className="flex flex-wrap gap-3">
          {shots.map((s, i) => <div key={i} className="relative">{s.video ? <video src={s.local} className="h-24 w-24 rounded-lg object-cover" /> : <img src={s.local} alt="" className="h-24 w-24 rounded-lg object-cover" />}<button aria-label="Remove" onClick={() => setShots(shots.filter((_, k) => k !== i))} className="absolute -right-2 -top-2 rounded-full bg-slate-800 p-1 text-white"><X size={14} /></button></div>)}
          <label className="flex h-24 w-24 cursor-pointer flex-col items-center justify-center rounded-lg border-2 border-dashed border-slate-300 text-[12px] font-semibold text-[var(--crm-muted)] hover:bg-slate-50"><Camera size={22} />Add photo<input type="file" accept="image/*,video/*" multiple className="hidden" onChange={(e) => e.target.files && add(e.target.files)} /></label>
        </div>
        <Btn kind="primary" disabled={!!busy || what.trim().length < 3} onClick={send}>{busy || "Send"}</Btn>
      </div>
    </div>
  );
}

/** "We've done your neighbors": a dark map with a gold dot for each home nearby the business has lit (rough spots
    only, no names or addresses) and a ring for theirs. Map tiles from OpenStreetMap. */
function NeighborsCard({ n, company }: { n: { count: number; miles: number; closestBlocks?: number; center: { lat: number; lng: number }; dots: { lat: number; lng: number }[] }; company: string }) {
  const W = 640, H = 340, z = 13, T = 256, scale = T * 2 ** z;
  const px = (lat: number, lng: number) => { const s = Math.sin((lat * Math.PI) / 180); return { x: ((lng + 180) / 360) * scale, y: (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * scale }; };
  const c = px(n.center.lat, n.center.lng);
  const x0 = c.x - W / 2, y0 = c.y - H / 2;
  const tiles: { x: number; y: number }[] = [];
  for (let tx = Math.floor(x0 / T); tx <= Math.floor((x0 + W) / T); tx++) for (let ty = Math.floor(y0 / T); ty <= Math.floor((y0 + H) / T); ty++) tiles.push({ x: tx, y: ty });
  const dots = n.dots.map((d) => { const p = px(d.lat, d.lng); return { x: p.x - x0, y: p.y - y0 }; }).filter((p) => p.x > 4 && p.y > 4 && p.x < W - 4 && p.y < H - 4);
  return (
    <section className="overflow-hidden rounded-2xl bg-[#0B1A33] text-white shadow-lg">
      <div className="relative">
        <svg viewBox={`0 0 ${W} ${H}`} className="block w-full" role="img" aria-label={`${n.count} homes near you lit by ${company}`}>
          <defs><radialGradient id="nb-glow"><stop offset="0" stopColor="#FCD34D" stopOpacity="0.95" /><stop offset="0.35" stopColor="#F59E0B" stopOpacity="0.55" /><stop offset="1" stopColor="#F59E0B" stopOpacity="0" /></radialGradient></defs>
          <g style={{ filter: "grayscale(1) brightness(0.42) contrast(1.25)" }}>{tiles.map((t) => <image key={`${t.x}-${t.y}`} href={`https://tile.openstreetmap.org/${z}/${t.x}/${t.y}.png`} x={t.x * T - x0} y={t.y * T - y0} width={T} height={T} onError={(e) => { (e.currentTarget as SVGImageElement).style.display = "none"; }} />)}</g>
          <rect width={W} height={H} fill="#0B1A33" opacity="0.35" />
          {dots.map((p, i) => <g key={i}><circle cx={p.x} cy={p.y} r="14" fill="url(#nb-glow)" /><circle cx={p.x} cy={p.y} r="3.2" fill="#FFF7D6" /></g>)}
          <circle cx={W / 2} cy={H / 2} r="16" fill="none" stroke="#fff" strokeWidth="2.5" opacity="0.9"><animate attributeName="r" values="12;20;12" dur="2.4s" repeatCount="indefinite" /><animate attributeName="opacity" values="0.95;0.35;0.95" dur="2.4s" repeatCount="indefinite" /></circle>
          <circle cx={W / 2} cy={H / 2} r="6" fill="#fff" />
        </svg>
        <span className="absolute bottom-1.5 right-2 text-[10px] text-white/60">© OpenStreetMap contributors</span>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3 p-5">
        <div>
          <div className="text-[13px] font-semibold uppercase tracking-wider text-amber-300">Your neighbors trust us</div>
          <div className="mt-1 text-[22px] font-extrabold leading-tight">We&apos;ve lit {n.count} homes within {n.miles} miles of you</div>
          {n.closestBlocks ? <div className="mt-1 text-[14px] text-white/75">{n.closestBlocks <= 3 ? "Some are just a few blocks away." : "Every gold dot is a home we lit."}</div> : null}
        </div>
        <div className="flex items-center gap-4 text-[12px] text-white/70"><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-amber-300 shadow-[0_0_8px_#F59E0B]" />Homes we lit</span><span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full border-2 border-white" />You</span></div>
      </div>
    </section>
  );
}
