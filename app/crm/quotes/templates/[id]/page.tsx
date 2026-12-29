"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Btn, call, delRec, Input, inputCls, Loading, run, saveRec, Textarea, useBoot } from "@/components/crm/ui";
import { LineItemsEditor, TotalsEditor } from "@/components/crm/editors";
import { Float, FormPage, SubHead } from "@/components/crm/jb";

/** A quote template: the parts of a quote you reuse (packages, wording, contract, deposit). */
export default function TemplatePage() {
  const { id } = useParams<{ id: string }>();
  const isNew = id === "new";
  const router = useRouter();
  const { boot } = useBoot();
  const [t, setT] = useState<any>(null);
  useEffect(() => {
    if (!boot) return;
    if (isNew) setT({ name: "", description: "", title: "", items: [{ id: "li_first", name: "", qty: 1, unitPrice: 0, taxable: true }], message: boot.settings.quoteMessage, contract: boot.settings.defaultContract, deposit: boot.settings.defaultDepositPct ? { kind: "pct", value: boot.settings.defaultDepositPct } : null });
    else call(`/api/crm/rec?col=templates&id=${id}`).then(setT).catch(() => router.replace("/crm/quotes?templates=1"));
  }, [boot, id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!t || !boot) return <Loading />;
  const set = (p: any) => setT((x: any) => ({ ...x, ...p }));
  const save = async (thenQuote = false) => {
    if (!t.name?.trim()) { await run(async () => { throw new Error("Give the template a name."); }); return; }
    const saved: any = await run(() => saveRec("templates", t), "Template saved");
    if (!saved) return;
    if (thenQuote) router.push(`/crm/quotes/new?template=${saved.id}`);
    else if (isNew) router.replace(`/crm/quotes/templates/${saved.id}`);
    else setT(saved);
  };
  return (
    <FormPage kind="quote" title={isNew ? "New quote template" : `Template: ${t.name}`} top={!isNew ? <Btn kind="primary" onClick={() => save(true)}>New quote</Btn> : undefined}
      footer={<>
        {!isNew && <Btn kind="ghost" className="mr-auto !text-rose-600" onClick={async () => { if (confirm("Delete this template?") && (await run(() => delRec("templates", t.id)))) router.push("/crm/quotes?templates=1"); }}>Delete</Btn>}
        <Btn onClick={() => router.push("/crm/quotes?templates=1")}>Cancel</Btn>
        <Btn kind="primary" onClick={() => save()}>Save Template</Btn>
      </>}>
      <div className="grid gap-3 md:grid-cols-2">
        <Float label="Template name"><Input value={t.name} onValue={(v) => set({ name: v })} /></Float>
        <Float label="Quote title (what the client sees)"><Input value={t.title ?? ""} onValue={(v) => set({ title: v })} /></Float>
        <Float label="Description (only you see this)" className="md:col-span-2"><Input value={t.description ?? ""} onValue={(v) => set({ description: v })} /></Float>
      </div>
      <SubHead>Introduction</SubHead>
      <div className="grid gap-3 md:grid-cols-[1fr_260px]">
        <Textarea rows={3} placeholder="Project summary shown at the top of the quote" value={t.intro ?? ""} onValue={(v) => set({ intro: v })} />
        <Float label="Cover image link"><input className={inputCls} value={t.introImage ?? ""} onChange={(e) => set({ introImage: e.target.value || undefined })} placeholder="https://…" /></Float>
      </div>
      <SubHead>Product / Service</SubHead>
      <LineItemsEditor quote items={t.items} onChange={(items) => set({ items })} showCost={boot.me.owner} />
      <div className="mt-4"><TotalsEditor doc={{ ...t, taxRateId: null }} onChange={set} deposit /></div>
      <SubHead>Client message</SubHead>
      <Textarea rows={3} value={t.message ?? ""} onValue={(v) => set({ message: v })} />
      <SubHead>Contract / Disclaimer</SubHead>
      <Textarea rows={4} value={t.contract ?? ""} onValue={(v) => set({ contract: v })} placeholder="Terms printed at the bottom of the quote" />
    </FormPage>
  );
}
