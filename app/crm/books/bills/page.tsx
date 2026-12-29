"use client";

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Btn, Card, Chips, Empty, ErrorBox, fmt$, fmtDate, Loading, Modal, PageHead, StatusPill, Table, Tabs, useView, KV } from "@/components/crm/ui";
import { BillForm, PayBillDialog, VendorForm } from "@/components/crm/BooksForms";

export default function Bills() {
  const sp = useSearchParams();
  const [tab, setTab] = useState(sp.get("tab") === "vendors" ? "vendors" : "bills");
  const bills = useView<any[]>("bills");
  const vendors = useView<any[]>("vendors");
  const [filter, setFilter] = useState("open");
  const [edit, setEdit] = useState<any>(null);
  const [billOpen, setBillOpen] = useState(false);
  const [pay, setPay] = useState<any>(null);
  const [vend, setVend] = useState<any>(null);
  const [vendOpen, setVendOpen] = useState(false);
  const [vendorView, setVendorView] = useState<string>("");
  const reload = async () => { await Promise.all([bills.reload(), vendors.reload()]); };
  useEffect(() => { if (sp.get("new")) { setEdit(null); setBillOpen(true); } }, [sp]);
  useEffect(() => { const id = sp.get("open"); if (id && bills.data) { const b = bills.data.find((x) => x.id === id); if (b) { setEdit(b); setBillOpen(true); } } }, [sp, bills.data]);
  const rows = useMemo(() => (bills.data ?? []).filter((b) => filter === "all" || (filter === "open" ? b.balance > 0.004 && !b.void : filter === "overdue" ? b.view.key === "overdue" : b.view.key === "paid")), [bills.data, filter]);
  if (bills.error) return <ErrorBox error={bills.error} />;
  if (!bills.data || !vendors.data) return <Loading />;
  const openTotal = bills.data.filter((b) => !b.void).reduce((a, b) => a + b.balance, 0);
  const overdue = bills.data.filter((b) => b.view.key === "overdue").reduce((a, b) => a + b.balance, 0);
  return (
    <div>
      <PageHead title="Bills and vendors" sub={`${fmt$(openTotal)} unpaid${overdue ? `, ${fmt$(overdue)} overdue` : ""}`} actions={<>
        <Btn onClick={() => { setVend(null); setVendOpen(true); }}>New vendor</Btn>
        <Btn kind="primary" onClick={() => { setEdit(null); setBillOpen(true); }}>New bill</Btn></>} />
      <Tabs value={tab} onChange={setTab} tabs={[{ id: "bills", label: "Bills", count: bills.data.filter((b) => b.balance > 0.004 && !b.void).length }, { id: "vendors", label: "Vendors", count: vendors.data.length }]} />
      <div className="mt-4">
        {tab === "bills" ? <>
          <div className="mb-3"><Chips value={filter} onChange={setFilter} options={[{ id: "open", label: "Unpaid" }, { id: "overdue", label: "Overdue" }, { id: "paid", label: "Paid" }, { id: "all", label: "All" }]} /></div>
          <Table rows={rows} onRow={(b) => { setEdit(b); setBillOpen(true); }} initialSort={{ key: "due", dir: 1 }} empty="No bills here." columns={[
            { key: "vendor", label: "Vendor", render: (b) => <b>{b.vendorName}</b>, sort: (b) => b.vendorName },
            { key: "ref", label: "Bill #", render: (b) => b.ref || "", hideSm: true },
            { key: "date", label: "Date", render: (b) => fmtDate(b.date, true), sort: (b) => b.date, hideSm: true },
            { key: "due", label: "Due", render: (b) => fmtDate(b.dueDate, true), sort: (b) => b.dueDate },
            { key: "status", label: "Status", render: (b) => <StatusPill v={b.view} /> },
            { key: "total", label: "Total", align: "right", render: (b) => fmt$(b.total), sort: (b) => b.total, hideSm: true },
            { key: "bal", label: "Balance", align: "right", render: (b) => fmt$(b.balance), sort: (b) => b.balance },
            { key: "pay", label: "", align: "right", render: (b) => (b.balance > 0.004 && !b.void ? <span onClick={(e) => e.stopPropagation()}><Btn small kind="primary" onClick={() => setPay(b)}>Pay</Btn></span> : null) },
          ]} />
        </> : (
          !vendors.data.length ? <Empty title="No vendors yet" text="Vendors are the people and companies you pay." /> :
          <Table rows={vendors.data} onRow={(v) => setVendorView(v.id)} initialSort={{ key: "name", dir: 1 }} columns={[
            { key: "name", label: "Vendor", render: (v) => <b className={v.active === false ? "text-[var(--crm-muted)]" : ""}>{v.name}</b>, sort: (v) => v.name },
            { key: "contact", label: "Contact", render: (v) => [v.phone, v.email].filter(Boolean).join(" · "), hideSm: true },
            { key: "1099", label: "1099", render: (v) => (v.is1099 ? "Yes" : ""), hideSm: true },
            { key: "ytd", label: "Paid this year", align: "right", render: (v) => fmt$(v.ytd), sort: (v) => v.ytd },
            { key: "open", label: "Unpaid bills", align: "right", render: (v) => fmt$(v.open), sort: (v) => v.open },
          ]} />
        )}
      </div>
      <BillForm open={billOpen} initial={edit ?? undefined} onClose={() => setBillOpen(false)} onSaved={reload} />
      <PayBillDialog bill={pay} onClose={() => setPay(null)} onSaved={reload} />
      <VendorForm open={vendOpen} initial={vend ?? undefined} onClose={() => setVendOpen(false)} onSaved={reload} />
      <VendorPanel id={vendorView} onClose={() => setVendorView("")} onEdit={(v) => { setVendorView(""); setVend(v); setVendOpen(true); }} onBill={(b) => { setVendorView(""); setEdit(b); setBillOpen(true); }} />
    </div>
  );
}

function VendorPanel({ id, onClose, onEdit, onBill }: { id: string; onClose: () => void; onEdit: (v: any) => void; onBill: (b: any) => void }) {
  const { data } = useView<any>(id ? "vendor" : null, { id });
  if (!id) return null;
  return (
    <Modal open onClose={onClose} wide title={data?.vendor.name ?? "Vendor"} footer={data ? <><Btn onClick={() => onBill({ vendorId: id, date: new Date().toLocaleDateString("en-CA"), terms: "net30", lines: [{ id: "sl_n", accountId: data.vendor.defaultAccountId ?? "", amount: 0 }] })}>New bill</Btn><Btn href={`/crm/books/expenses?new=1`}>New expense</Btn><span className="flex-1" /><Btn kind="primary" onClick={() => onEdit(data.vendor)}>Edit vendor</Btn></> : null}>
      {!data ? <Loading /> : <div className="space-y-4">
        <KV rows={[["Phone", data.vendor.phone], ["Email", data.vendor.email], ["1099 contractor", data.vendor.is1099 ? "Yes" : "No"], ["Notes", data.vendor.notes]].filter((r) => r[1]) as any} />
        <Card title="Bills" pad={false}>{!data.bills.length ? <div className="p-4 text-[14px] text-[var(--crm-muted)]">None.</div> : <ul className="divide-y divide-slate-100">{data.bills.map((b: any) => <li key={b.id}><button onClick={() => onBill(b)} className="flex w-full items-center gap-3 px-4 py-2 text-left text-[14px] hover:bg-[#EEECE7]"><span className="flex-1">{fmtDate(b.date, true)} {b.ref ? `· #${b.ref}` : ""}</span><StatusPill v={b.view} /><b className="tabular-nums">{fmt$(b.total)}</b></button></li>)}</ul>}</Card>
        <Card title="Expenses" pad={false}>{!data.expenses.length ? <div className="p-4 text-[14px] text-[var(--crm-muted)]">None.</div> : <ul className="divide-y divide-slate-100">{data.expenses.map((e: any) => <li key={e.id} className="flex items-center gap-3 px-4 py-2 text-[14px]"><span className="flex-1">{fmtDate(e.date, true)} · {e.category}</span><b className="tabular-nums">{fmt$(e.total)}</b></li>)}</ul>}</Card>
      </div>}
    </Modal>
  );
}
