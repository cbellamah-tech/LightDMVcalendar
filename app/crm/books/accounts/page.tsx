"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Btn, ErrorBox, fmt$, Loading, PageHead, SearchBox, Toggle, useView } from "@/components/crm/ui";
import { AccountForm, SUB_LABEL } from "@/components/crm/BooksForms";

const GROUPS: [string, string][] = [["asset", "Assets"], ["liability", "Liabilities"], ["equity", "Equity"], ["income", "Income"], ["expense", "Expenses"]];

export default function Accounts() {
  const router = useRouter();
  const { data, error, reload } = useView<any[]>("accounts");
  const [q, setQ] = useState("");
  const [inactive, setInactive] = useState(false);
  const [edit, setEdit] = useState<any>(null);
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => (data ?? []).filter((a) => (inactive || a.active !== false) && (!q || `${a.code ?? ""} ${a.name}`.toLowerCase().includes(q.toLowerCase()))), [data, q, inactive]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const depth = (a: any) => (a.parentId && data.some((x) => x.id === a.parentId) ? 1 : 0);
  const ordered = (type: string) => {
    const g = rows.filter((a) => a.type === type);
    const out: any[] = [];
    for (const a of g.filter((x) => !x.parentId || !g.some((y) => y.id === x.parentId))) { out.push(a); out.push(...g.filter((c) => c.parentId === a.id)); }
    return out;
  };
  return (
    <div>
      <PageHead title="Chart of accounts" sub="Every place money is tracked. Tap an account to see each entry in it." actions={<Btn kind="primary" onClick={() => { setEdit(null); setOpen(true); }}>New account</Btn>} />
      <div className="mb-3 flex flex-wrap items-center gap-4"><SearchBox value={q} onChange={setQ} placeholder="Find an account" /><Toggle checked={inactive} onChange={setInactive} label="Show turned-off accounts" /></div>
      <div className="space-y-5">
        {GROUPS.map(([type, label]) => {
          const list = ordered(type);
          if (!list.length) return null;
          return (
            <div key={type} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
              <div className="border-b border-slate-200 bg-slate-50 px-4 py-2 text-[13px] font-bold uppercase tracking-wide text-[var(--crm-text)]">{label}</div>
              {list.map((a) => (
                <div key={a.id} className="flex items-center gap-3 border-b border-slate-100 px-4 py-2.5 text-[14px] last:border-0 hover:bg-[#EEECE7]">
                  <button className="flex flex-1 items-center gap-3 text-left" style={{ paddingLeft: depth(a) * 20 }} onClick={() => router.push(`/crm/books/accounts/${a.id}`)}>
                    <span className="w-12 text-[var(--crm-muted)] tabular-nums">{a.code}</span>
                    <span className={`flex-1 font-medium ${a.active === false ? "text-[var(--crm-muted)]" : "text-[var(--crm-ink)]"}`}>{a.name}{a.toReview ? <span className="ml-2 text-[12px] font-semibold text-amber-700">{a.toReview} to review</span> : null}</span>
                    <span className="hidden w-48 text-[13px] text-[var(--crm-muted)] sm:block">{SUB_LABEL[a.sub] ?? a.sub}</span>
                    <span className="w-32 text-right font-semibold tabular-nums">{type === "asset" || type === "liability" || type === "equity" ? fmt$(a.balance) : ""}</span>
                  </button>
                  <Btn small kind="ghost" onClick={() => { setEdit(a); setOpen(true); }}>Edit</Btn>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <AccountForm open={open} initial={edit ?? undefined} onClose={() => setOpen(false)} onSaved={reload} />
    </div>
  );
}
