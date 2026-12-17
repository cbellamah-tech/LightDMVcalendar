"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Upload, Check, Wand2 } from "lucide-react";
import { accountOptions, Btn, Card, doAct, Empty, ErrorBox, Field, fmt$, fmtDate, Input, Loading, Modal, NumInput, PageHead, Pill, run, Select, Tabs, Toggle, useBoot, useView } from "@/components/crm/ui";
import { DepositForm, TransferForm, vendorOptions, useJobOptions } from "@/components/crm/BooksForms";

const isBank = (a: any) => a.sub === "bank" || a.sub === "card";

export default function Banking() {
  const { boot } = useBoot();
  const sp = useSearchParams();
  const router = useRouter();
  const { data: accounts, reload: reloadAccounts } = useView<any[]>("accounts");
  const banks = (accounts ?? []).filter((a) => isBank(a) && a.active !== false);
  const accountId = sp.get("account") || banks[0]?.id;
  const { data, error, reload } = useView<any>(accountId ? "banking" : null, { id: accountId });
  const [tab, setTab] = useState("review");
  const [imp, setImp] = useState(false);
  const [dlg, setDlg] = useState("");
  const refresh = async () => { await Promise.all([reload(), reloadAccounts()]); };
  if (!boot || !accounts) return <Loading />;
  if (!banks.length) return <Empty title="No bank accounts yet" text="Add a bank or credit card account under Chart of accounts." />;
  if (error) return <ErrorBox error={error} />;
  const txns: any[] = data?.txns ?? [];
  const by = (s: string) => txns.filter((t) => t.status === s);
  const openRec = data?.recs.find((r: any) => !r.completedAt);
  return (
    <div>
      <PageHead title="Banking" sub="Bring in your bank and card statements, sort each line, and reconcile." actions={<>
        <Btn onClick={() => setDlg("deposit")}>Make a deposit</Btn>
        <Btn onClick={() => setDlg("transfer")}>Transfer</Btn>
        <Btn kind="primary" onClick={() => setImp(true)}><Upload size={15} /> Upload a statement</Btn></>} />
      <div className="mb-4 flex gap-3 overflow-x-auto pb-1">
        {banks.map((a) => (
          <button key={a.id} onClick={() => router.replace(`/crm/books/banking?account=${a.id}`)} className={`min-w-[200px] rounded-xl border p-3 text-left ${a.id === accountId ? "crm-accent-border bg-white shadow-sm" : "border-slate-200 bg-white/60"}`}>
            <div className="text-[13px] font-semibold text-[var(--crm-text)]">{a.name}</div>
            <div className="text-[18px] font-extrabold tabular-nums">{fmt$(a.balance)}</div>
            <div className="text-[12px] text-[var(--crm-muted)]">In the books{a.toReview ? <> · <span className="font-semibold text-amber-700">{a.toReview} to review</span></> : ""}</div>
          </button>
        ))}
      </div>
      {!data ? <Loading /> : <>
        <div className="mb-3 flex flex-wrap gap-4 text-[14px] text-[var(--crm-text)]">
          <span>Balance in the books today: <b>{fmt$(data.bookBalance)}</b></span>{data.recs.find((r: any) => r.completedAt) && <span>Last reconciled to {fmtDate(data.recs.find((r: any) => r.completedAt).statementDate, true)}</span>}
        </div>
        <Tabs value={tab} onChange={setTab} tabs={[
          { id: "review", label: "For review", count: by("review").length }, { id: "added", label: "Categorized", count: by("added").length + by("matched").length },
          { id: "excluded", label: "Excluded", count: by("excluded").length }, { id: "reconcile", label: openRec ? "Reconcile (open)" : "Reconcile" }, { id: "rules", label: "Rules" },
        ]} />
        <div className="mt-4">
          {tab === "review" && <Review rows={by("review")} accountId={accountId!} reload={refresh} />}
          {tab === "added" && <Done rows={[...by("added"), ...by("matched")]} reload={refresh} />}
          {tab === "excluded" && <Done rows={by("excluded")} excluded reload={refresh} />}
          {tab === "reconcile" && <Reconcile accountId={accountId!} recs={data.recs} reload={refresh} />}
          {tab === "rules" && <Rules />}
        </div>
      </>}
      <ImportDialog open={imp} onClose={() => setImp(false)} accountId={accountId!} isCard={banks.find((b) => b.id === accountId)?.sub === "card"} onDone={() => { setTab("review"); refresh(); }} />
      <DepositForm open={dlg === "deposit"} onClose={() => setDlg("")} onSaved={refresh} />
      <TransferForm open={dlg === "transfer"} onClose={() => setDlg("")} onSaved={refresh} />
    </div>
  );
}

function ImportDialog({ open, onClose, accountId, isCard, onDone }: { open: boolean; onClose: () => void; accountId: string; isCard: boolean; onDone: () => void }) {
  const [csv, setCsv] = useState("");
  const [name, setName] = useState("");
  const [flip, setFlip] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open) { setCsv(""); setName(""); setFlip(false); } }, [open]);
  return (
    <Modal open={open} onClose={onClose} title="Upload a statement" footer={<><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" disabled={!csv} onClick={async () => {
      const r = await run(() => doAct<any>("bank.import", { accountId, csv, flip }));
      if (r) { alert(`Brought in ${r.added} new line${r.added === 1 ? "" : "s"}${r.skipped ? `, skipped ${r.skipped} already here` : ""}${r.auto ? `, ${r.auto} sorted by your rules` : ""}.`); onDone(); onClose(); }
    }}>Bring it in</Btn></>}>
      <p className="mb-3 text-[14px] text-[var(--crm-text)]">Download a CSV from your bank or card website (any date range) and pick it here. Lines you already have are skipped.</p>
      <input ref={file} type="file" accept=".csv,text/csv" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { setCsv(await f.text()); setName(f.name); } }} />
      <Btn onClick={() => file.current?.click()}><Upload size={15} /> {name || "Choose a CSV file"}</Btn>
      {csv && <div className="mt-2 text-[12px] text-[var(--crm-muted)]">{csv.split(/\r?\n/).filter(Boolean).length - 1} lines in the file</div>}
      <div className="mt-4"><Toggle checked={flip} onChange={setFlip} label={isCard ? "Charges show as positive numbers in this file (common for cards)" : "Money out shows as positive numbers in this file"} /></div>
    </Modal>
  );
}

function Review({ rows, accountId, reload }: { rows: any[]; accountId: string; reload: () => Promise<void> }) {
  const { boot } = useBoot();
  const jobs = useJobOptions();
  const [pick, setPick] = useState<Record<string, { accountId?: string; vendorId?: string; jobId?: string }>>({});
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [rule, setRule] = useState<any>(null);
  const cats = useMemo(() => accountOptions(boot?.accounts ?? [], (a) => a.id !== accountId), [boot, accountId]);
  if (!rows.length) return <Empty title="All caught up" text="Upload a statement to bring in new bank lines." />;
  const ready = rows.filter((t) => !t.suggestion?.match && (pick[t.id]?.accountId || t.suggestion?.accountId));
  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <Btn small disabled={!sel.size} kind="primary" onClick={async () => {
          for (const id of sel) { const t = rows.find((x) => x.id === id); const p = { ...t?.suggestion, ...pick[id] }; if (t && !t.suggestion?.match && p.accountId) await doAct("bank.add", { id, accountId: p.accountId, vendorId: p.vendorId, jobId: p.jobId }).catch(() => {}); else if (t?.suggestion?.match) await doAct("bank.match", { id, kind: t.suggestion.match.kind, docId: t.suggestion.match.id }).catch(() => {}); }
          setSel(new Set()); await reload();
        }}><Check size={14} /> Accept {sel.size || ""} selected</Btn>
        <Btn small onClick={() => setSel(new Set(rows.filter((t) => t.suggestion?.match || pick[t.id]?.accountId || t.suggestion?.accountId).map((t) => t.id)))}>Select all with a suggestion ({ready.length + rows.filter((t) => t.suggestion?.match).length})</Btn>
        <Btn small kind="ghost" onClick={async () => { await run(() => doAct("bank.refresh", { accountId })); await reload(); }}><Wand2 size={14} /> Refresh suggestions</Btn>
      </div>
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        {rows.map((t) => {
          const s = t.suggestion || {};
          const p = { accountId: s.accountId, vendorId: s.vendorId, ...pick[t.id] };
          const set = (patch: any) => setPick({ ...pick, [t.id]: { ...pick[t.id], ...patch } });
          return (
            <div key={t.id} className="border-b border-slate-100 p-3 last:border-0">
              <div className="flex flex-wrap items-start gap-3">
                <input type="checkbox" className="mt-1" checked={sel.has(t.id)} onChange={(e) => { const x = new Set(sel); e.target.checked ? x.add(t.id) : x.delete(t.id); setSel(x); }} />
                <div className="w-20 text-[13px] text-[var(--crm-muted)]">{fmtDate(t.date)}</div>
                <div className="min-w-[180px] flex-1 text-[14px] font-medium text-[var(--crm-ink)]">{t.description}</div>
                <div className={`w-28 text-right text-[15px] font-bold tabular-nums ${t.amount < 0 ? "text-[var(--crm-ink)]" : "text-emerald-700"}`}>{t.amount < 0 ? "−" : "+"}{fmt$(Math.abs(t.amount))}</div>
              </div>
              <div className="mt-2 flex flex-wrap items-center gap-2 pl-7">
                {s.match ? (<>
                  <Pill tone="green">Found in the books</Pill><span className="text-[14px] text-[var(--crm-text)]">{s.match.label}</span><span className="flex-1" />
                  <Btn small kind="primary" onClick={async () => { await run(() => doAct("bank.match", { id: t.id, kind: s.match.kind, docId: s.match.id }), "Matched"); await reload(); }}>Match</Btn>
                </>) : (<>
                  {s.ruleId && <Pill tone="purple">Rule</Pill>}
                  <div className="w-56"><Select value={p.accountId} onValue={(v) => set({ accountId: v })} options={cats} placeholder={t.amount < 0 ? "Category" : "Income category"} /></div>
                  <div className="w-44"><Select value={p.vendorId} onValue={(v) => set({ vendorId: v || undefined })} options={vendorOptions(boot?.vendors ?? [])} placeholder={t.amount < 0 ? "Payee" : "From"} /></div>
                  {t.amount < 0 && <div className="w-56"><Select value={p.jobId} onValue={(v) => set({ jobId: v || undefined })} options={jobs} placeholder="Not for a job" /></div>}
                  <span className="flex-1" />
                  <Btn small kind="primary" disabled={!p.accountId} onClick={async () => { await run(() => doAct("bank.add", { id: t.id, ...p }), "Added"); await reload(); }}>Add</Btn>
                </>)}
                <Btn small kind="ghost" onClick={() => setRule({ name: t.description.slice(0, 40), contains: t.description.split(/\s+/).slice(0, 2).join(" "), direction: t.amount < 0 ? "out" : "in", accountId: p.accountId, vendorId: p.vendorId })}>Make a rule</Btn>
                <Btn small kind="ghost" onClick={async () => { await run(() => doAct("bank.exclude", { id: t.id })); await reload(); }}>Exclude</Btn>
              </div>
            </div>
          );
        })}
      </div>
      <RuleDialog rule={rule} onClose={() => setRule(null)} onSaved={async () => { await run(() => doAct("bank.refresh", { accountId })); await reload(); }} />
    </div>
  );
}

function Done({ rows, excluded, reload }: { rows: any[]; excluded?: boolean; reload: () => Promise<void> }) {
  if (!rows.length) return <Empty title="Nothing here" />;
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      {rows.map((t) => (
        <div key={t.id} className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-3 py-2.5 last:border-0 text-[14px]">
          <div className="w-20 text-[13px] text-[var(--crm-muted)]">{fmtDate(t.date)}</div>
          <div className="min-w-[180px] flex-1">{t.description}{t.link && <span className="ml-2 text-[12px] text-[var(--crm-muted)]">{t.status === "matched" ? "matched to" : "added as"} {t.link.kind}</span>}</div>
          <div className="w-28 text-right font-semibold tabular-nums">{t.amount < 0 ? "−" : "+"}{fmt$(Math.abs(t.amount))}</div>
          <Btn small kind="ghost" onClick={async () => { await run(() => excluded ? doAct("bank.exclude", { id: t.id, undo: true }) : doAct("bank.undo", { id: t.id }), "Back in For review"); await reload(); }}>Undo</Btn>
        </div>
      ))}
    </div>
  );
}

function RuleDialog({ rule, onClose, onSaved }: { rule: any | null; onClose: () => void; onSaved: () => void }) {
  const { boot } = useBoot();
  const [r, setR] = useState<any>(rule ?? {});
  useEffect(() => { if (rule) setR(rule); }, [rule]);
  if (!rule || !boot) return null;
  return (
    <Modal open onClose={onClose} title={r.id ? "Edit rule" : "New rule"} footer={<>
      {r.id && <Btn kind="danger" onClick={async () => { const { delRec } = await import("@/components/crm/ui"); if (await run(() => delRec("rules", r.id), "Rule deleted")) { onSaved(); onClose(); } }}>Delete</Btn>}
      <span className="flex-1" /><Btn onClick={onClose}>Cancel</Btn><Btn kind="primary" onClick={async () => { if (await run(() => doAct("bank.rule", { rule: r }), "Rule saved")) { onSaved(); onClose(); } }}>Save rule</Btn></>}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Rule name" className="sm:col-span-2"><Input value={r.name ?? ""} onValue={(v) => setR({ ...r, name: v })} /></Field>
        <Field label="When the bank text contains"><Input value={r.contains ?? ""} onValue={(v) => setR({ ...r, contains: v })} /></Field>
        <Field label="For"><Select value={r.direction} onValue={(v) => setR({ ...r, direction: v })} options={[{ id: "out", label: "Money out" }, { id: "in", label: "Money in" }, { id: "any", label: "Either" }]} /></Field>
        <Field label="Put it in"><Select value={r.accountId} onValue={(v) => setR({ ...r, accountId: v })} options={accountOptions(boot.accounts)} placeholder="Category" /></Field>
        <Field label="Payee"><Select value={r.vendorId} onValue={(v) => setR({ ...r, vendorId: v || undefined })} options={vendorOptions(boot.vendors)} placeholder="None" /></Field>
        <div className="sm:col-span-2"><Toggle checked={!!r.autoAdd} onChange={(v) => setR({ ...r, autoAdd: v })} label="Add these automatically, without review" /></div>
      </div>
    </Modal>
  );
}

function Rules() {
  const { data: d, reload } = useView<any>("rules");
  const { boot } = useBoot();
  const [rule, setRule] = useState<any>(null);
  const name = (id: string) => boot?.accounts.find((a) => a.id === id)?.name ?? "";
  return (
    <div>
      <div className="mb-3"><Btn kind="primary" small onClick={() => setRule({ direction: "out" })}>New rule</Btn></div>
      {!d ? <Loading /> : !d.length ? <Empty title="No rules yet" text="Rules sort bank lines for you. Make one from any line with “Make a rule”." /> : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {d.map((r: any) => (
            <button key={r.id} onClick={() => setRule(r)} className="flex w-full items-center gap-3 border-b border-slate-100 px-3 py-2.5 text-left text-[14px] last:border-0 hover:bg-[#EEECE7]">
              <b className="flex-1">{r.name}</b><span className="text-[var(--crm-muted)]">contains “{r.contains}” → {name(r.accountId)}</span>{r.autoAdd && <Pill tone="purple">Auto</Pill>}
            </button>
          ))}
        </div>
      )}
      <RuleDialog rule={rule} onClose={() => setRule(null)} onSaved={reload} />
    </div>
  );
}

function Reconcile({ accountId, recs, reload }: { accountId: string; recs: any[]; reload: () => Promise<void> }) {
  const open = recs.find((r) => !r.completedAt);
  const [start, setStart] = useState<{ statementDate: string; statementBalance: number | "" }>({ statementDate: "", statementBalance: "" });
  if (open) return <ReconcileRun id={open.id} reload={reload} />;
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Reconcile a statement">
        <p className="mb-3 text-[14px] text-[var(--crm-text)]">Grab your bank or card statement. Enter its end date and ending balance, then tick each line that shows on it.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Statement end date"><Input type="date" value={start.statementDate} onValue={(v) => setStart({ ...start, statementDate: v })} /></Field>
          <Field label="Ending balance"><NumInput value={start.statementBalance} onValue={(v) => setStart({ ...start, statementBalance: v })} /></Field>
        </div>
        <Btn kind="primary" className="mt-3" disabled={!start.statementDate || start.statementBalance === ""} onClick={async () => { await run(() => doAct("rec.start", { accountId, ...start })); await reload(); }}>Start reconciling</Btn>
      </Card>
      <Card title="Past reconciliations">
        {!recs.length ? <div className="text-[14px] text-[var(--crm-muted)]">None yet.</div> : (
          <ul className="divide-y divide-slate-100">{recs.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2 text-[14px]"><span className="flex-1">Statement {fmtDate(r.statementDate, true)}</span><b className="tabular-nums">{fmt$(r.statementBalance)}</b>
              <Btn small kind="ghost" onClick={async () => { if (confirm("Undo this reconciliation? Its lines go back to not reconciled.")) { await run(() => doAct("rec.undo", { id: r.id }), "Undone"); await reload(); } }}>Undo</Btn></li>
          ))}</ul>
        )}
      </Card>
    </div>
  );
}

function ReconcileRun({ id, reload }: { id: string; reload: () => Promise<void> }) {
  const { data: d, reload: again } = useView<any>("rec", { id });
  if (!d) return <Loading />;
  const ticked = new Set<string>(d.rec.cleared);
  const tick = async (keys: string[], on: boolean) => { await run(() => doAct("rec.tick", { id, keys, on })); await again(); };
  const ok = Math.abs(d.difference) < 0.005;
  const half = (out: boolean) => d.lines.filter((l: any) => (out ? l.signed < 0 : l.signed >= 0));
  return (
    <div>
      <div className="sticky top-0 z-10 mb-4 grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-5">
        <div><div className="text-[12px] text-[var(--crm-muted)]">Statement ending</div><b>{fmt$(d.rec.statementBalance)}</b></div>
        <div><div className="text-[12px] text-[var(--crm-muted)]">Beginning</div><b>{fmt$(d.rec.beginningBalance)}</b></div>
        <div><div className="text-[12px] text-[var(--crm-muted)]">Cleared balance</div><b>{fmt$(d.clearedBalance)}</b></div>
        <div><div className="text-[12px] text-[var(--crm-muted)]">Difference</div><b className={ok ? "text-emerald-700" : "text-rose-600"}>{fmt$(d.difference)}</b></div>
        <div className="flex items-center justify-end gap-2">
          <Btn small kind="ghost" onClick={async () => { if (confirm("Throw away this reconciliation?")) { await run(() => doAct("rec.undo", { id })); await reload(); } }}>Cancel</Btn>
          <Btn small kind="primary" onClick={async () => {
            if (!ok && !confirm(`The difference is ${fmt$(d.difference)}. Finish anyway? The difference is accepted as is.`)) return;
            if (await run(() => doAct("rec.finish", { id, force: !ok }), "Reconciled")) await reload();
          }}>Finish</Btn>
        </div>
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        {[false, true].map((out) => (
          <Card key={String(out)} title={out ? "Money out" : "Money in"} actions={<Btn small kind="ghost" onClick={() => tick(half(out).map((l: any) => l.key), true)}>Tick all</Btn>}>
            {!half(out).length ? <div className="text-[14px] text-[var(--crm-muted)]">Nothing.</div> : (
              <ul className="divide-y divide-slate-100">{half(out).map((l: any) => (
                <li key={l.key}><label className="flex cursor-pointer items-center gap-3 py-2 text-[14px]">
                  <input type="checkbox" checked={ticked.has(l.key)} onChange={(e) => tick([l.key], e.target.checked)} />
                  <span className="w-16 text-[var(--crm-muted)]">{fmtDate(l.date)}</span><span className="flex-1 truncate">{l.name || l.memo || l.kind}</span><b className="tabular-nums">{fmt$(Math.abs(l.signed))}</b>
                </label></li>
              ))}</ul>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}
