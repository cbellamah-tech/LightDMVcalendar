"use client";

import { useMemo, useState } from "react";
import { Btn, delRec, Field, fmt$, Input, Modal, NumInput, Pill, run, saveRec, SearchBox, Select, Table, Tabs, Textarea, Toggle, useBoot } from "@/components/crm/ui";
import { downloadCsv, FilterPill, ListBar, ListHead, MoreBtn } from "@/components/crm/jb";
import type { Item } from "@/lib/crm/types";

export default function PricebookPage() {
  const { boot, reload } = useBoot();
  const [tab, setTab] = useState("service");
  const [status, setStatus] = useState("active");
  const [cat, setCat] = useState("all");
  const [q, setQ] = useState("");
  const [edit, setEdit] = useState<Partial<Item> | null>(null);
  const items = boot?.items ?? [];
  const rows = useMemo(() => items.filter((i) => i.kind === tab && (status === "all" || (status === "active" ? i.active : !i.active)) && (cat === "all" || (i.category || "") === cat)
    && (!q || `${i.name} ${i.description ?? ""} ${i.category ?? ""}`.toLowerCase().includes(q.toLowerCase()))).sort((a, b) => a.name.localeCompare(b.name)), [items, tab, status, cat, q]);
  if (!boot) return null;
  const owner = boot.me.owner;
  const cats = [...new Set(items.map((i) => i.category).filter(Boolean) as string[])].sort();
  const noun = tab === "service" ? "Service" : "Product";
  const save = async (it: Partial<Item>) => { if (await run(() => saveRec("items", it), "Saved")) { setEdit(null); reload(); } };
  const markup = (i: Partial<Item>) => (i.unitCost ? Math.round(((i.unitPrice ?? 0) - i.unitCost) / i.unitCost * 100) : null);
  return (
    <div>
      <ListHead title="Products & Services" actions={<>
        <Btn kind="primary" onClick={() => setEdit({ kind: tab as any, taxable: true, active: true, unitPrice: 0 })}>Create {noun}</Btn>
        <MoreBtn items={[{ label: "Export CSV", onClick: () => downloadCsv("pricebook", [["Name", "Type", "Category", "Description", "Price", ...(owner ? ["Cost"] : []), "Taxable", "Active"], ...items.map((i) => [i.name, i.kind, i.category, i.description, i.unitPrice, ...(owner ? [i.unitCost] : []), i.taxable !== false ? "yes" : "no", i.active ? "yes" : "no"])]) }]} />
      </>} />
      <div className="rounded-lg border border-[var(--crm-line)] bg-white px-5 pt-2">
        <Tabs value={tab} onChange={setTab} tabs={[{ id: "service", label: "Services", count: items.filter((i) => i.kind === "service" && i.active).length }, { id: "product", label: "Products", count: items.filter((i) => i.kind === "product" && i.active).length }]} />
        <ListBar title={`${noun}s`} count={rows.length} filters={<>
          <FilterPill label="Status" value={status} onChange={setStatus} options={[{ id: "active", label: "Active" }, { id: "inactive", label: "Inactive" }, { id: "all", label: "All" }]} />
          {cats.length > 0 && <FilterPill label="Category" value={cat} onChange={setCat} options={[{ id: "all", label: "All" }, ...cats.map((c) => ({ id: c, label: c }))]} />}
        </>} search={<SearchBox value={q} onChange={setQ} placeholder={`Search ${noun.toLowerCase()}s...`} />} />
        <div className="-mx-5">
          <Table rows={rows} onRow={(i) => setEdit(i)} empty={`No ${noun.toLowerCase()}s yet. Add what you sell so quotes and invoices fill in with one tap.`} columns={[
            { key: "name", label: "Name", render: (i: Item) => <div className="flex items-center gap-3">{i.imageUrl && <img src={i.imageUrl} alt="" className="h-10 w-10 rounded object-cover" />}<div><div className="font-semibold text-[var(--crm-ink)]">{i.name}{!i.active && <span className="ml-2"><Pill>Inactive</Pill></span>}</div>{i.description && <div className="line-clamp-2 max-w-xl text-[12px] text-[var(--crm-muted)]">{i.description}</div>}</div></div> },
            { key: "category", label: "Category", hideSm: true, render: (i: Item) => <span className="text-[var(--crm-text)]">{i.category}</span> },
            ...(owner ? [{ key: "unitCost", label: "Cost", align: "right" as const, hideSm: true, render: (i: Item) => (i.unitCost != null ? fmt$(i.unitCost) : "") },
              { key: "markup", label: "Markup", align: "right" as const, hideSm: true, render: (i: Item) => (markup(i) != null ? `${markup(i)}%` : "") }] : []),
            { key: "unitPrice", label: "Unit price", align: "right", render: (i: Item) => <span className="font-semibold">{fmt$(i.unitPrice)}</span> },
            { key: "menu", label: "", render: (i: Item) => <span onClick={(e) => e.stopPropagation()}><MoreBtn icon items={[
              { label: "Edit", onClick: () => setEdit(i) },
              { label: i.active ? "Deactivate" : "Activate", onClick: () => save({ ...i, active: !i.active }) },
              { label: "Delete", danger: true, onClick: async () => { if (confirm("Delete this item? Quotes that already use it keep their lines.")) { await run(() => delRec("items", i.id)); reload(); } } },
            ]} /></span> },
          ]} />
        </div>
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? `Edit ${edit.kind === "product" ? "product" : "service"}` : `New ${noun.toLowerCase()}`} footer={<>
        <Btn onClick={() => setEdit(null)}>Cancel</Btn><Btn kind="primary" onClick={() => save(edit!)}>Save</Btn></>}>
        {edit && <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name" className="sm:col-span-2"><Input value={edit.name ?? ""} onValue={(v) => setEdit({ ...edit, name: v })} /></Field>
          <Field label="Description" className="sm:col-span-2"><Textarea value={edit.description ?? ""} onValue={(v) => setEdit({ ...edit, description: v })} /></Field>
          <Field label="Type"><Select value={edit.kind} onValue={(v) => setEdit({ ...edit, kind: v as any })} options={[{ id: "service", label: "Service" }, { id: "product", label: "Product" }]} /></Field>
          <Field label="Category"><Input value={edit.category ?? ""} onValue={(v) => setEdit({ ...edit, category: v || undefined })} list="pb-cats" /><datalist id="pb-cats">{cats.map((c) => <option key={c} value={c} />)}</datalist></Field>
          {owner && <Field label="Unit cost"><NumInput value={edit.unitCost ?? ""} onValue={(v) => setEdit({ ...edit, unitCost: v === "" ? undefined : Number(v) })} /></Field>}
          {owner && <Field label="Markup %" hint="Sets the price from the cost"><NumInput value={markup(edit) ?? ""} onValue={(v) => edit.unitCost && v !== "" && setEdit({ ...edit, unitPrice: Math.round(edit.unitCost * (1 + Number(v) / 100) * 100) / 100 })} /></Field>}
          <Field label="Unit price"><NumInput value={edit.unitPrice ?? ""} onValue={(v) => setEdit({ ...edit, unitPrice: Number(v) || 0 })} /></Field>
          {owner && <Field label="Income account"><Select value={edit.accountId} onValue={(v) => setEdit({ ...edit, accountId: v || undefined })} options={boot.accounts.filter((a) => a.type === "income").map((a) => ({ id: a.id, label: a.name }))} placeholder="Service income" /></Field>}
          <Field label="Image link" className="sm:col-span-2"><Input value={edit.imageUrl ?? ""} onValue={(v) => setEdit({ ...edit, imageUrl: v || undefined })} /></Field>
          <Toggle checked={edit.taxable !== false} onChange={(v) => setEdit({ ...edit, taxable: v })} label="Taxable" />
          <Toggle checked={edit.active !== false} onChange={(v) => setEdit({ ...edit, active: v })} label="Active (shows when adding line items)" />
        </div>}
      </Modal>
    </div>
  );
}
