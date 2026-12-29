"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Btn, delRec, doAct, ErrorBox, fmt$, fmtDate, Loading, PageHead, run, Table, Tabs, useView } from "@/components/crm/ui";
import { DepositForm, JournalForm, TaxPayForm, TransferForm } from "@/components/crm/BooksForms";

export default function Journal() {
  const sp = useSearchParams();
  const { data, error, reload } = useView<any>("journal");
  const [tab, setTab] = useState(sp.get("tab") || "journals");
  const [dlg, setDlg] = useState("");
  const [edit, setEdit] = useState<any>(null);
  useEffect(() => { if (sp.get("new")) { setEdit(null); setDlg("journal"); } }, [sp]);
  if (error) return <ErrorBox error={error} />;
  if (!data) return <Loading />;
  const del = (col: string, id: string) => async () => { if (confirm("Delete this?") && (await run(() => (col === "deposits" ? doAct("deposit.delete", { id }) : delRec(col, id)), "Deleted"))) reload(); };
  return (
    <div>
      <PageHead title="Journal and transfers" sub="Adjusting entries, money moved between accounts, bank deposits and sales tax payments." actions={<>
        <Btn onClick={() => setDlg("transfer")}>Transfer</Btn><Btn onClick={() => setDlg("deposit")}>Deposit</Btn><Btn onClick={() => setDlg("tax")}>Sales tax payment</Btn>
        <Btn kind="primary" onClick={() => { setEdit(null); setDlg("journal"); }}>Journal entry</Btn></>} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: "journals", label: "Journal entries", count: data.journals.length }, { id: "transfers", label: "Transfers", count: data.transfers.length },
        { id: "deposits", label: "Deposits", count: data.deposits.length }, { id: "taxpays", label: "Sales tax payments", count: data.taxpays.length },
      ]} />
      <div className="mt-4">
        {tab === "journals" && <Table<any> rows={data.journals} onRow={(j) => { setEdit(j); setDlg("journal"); }} empty="No journal entries." columns={[
          { key: "num", label: "#", render: (j) => j.num, sort: (j) => j.num },
          { key: "date", label: "Date", render: (j) => fmtDate(j.date, true), sort: (j) => j.date },
          { key: "accounts", label: "Accounts", render: (j) => j.names },
          { key: "memo", label: "Memo", render: (j) => <span className="text-[var(--crm-muted)]">{j.memo}</span>, hideSm: true },
          { key: "total", label: "Amount", align: "right", render: (j) => fmt$(j.total), sort: (j) => j.total },
        ]} />}
        {tab === "transfers" && <Table<any> rows={data.transfers} empty="No transfers." columns={[
          { key: "date", label: "Date", render: (t) => fmtDate(t.date, true), sort: (t) => t.date },
          { key: "from", label: "From", render: (t) => t.fromName }, { key: "to", label: "To", render: (t) => t.toName },
          { key: "memo", label: "Memo", render: (t) => <span className="text-[var(--crm-muted)]">{t.memo}</span>, hideSm: true },
          { key: "amount", label: "Amount", align: "right", render: (t) => fmt$(t.amount), sort: (t) => t.amount },
          { key: "x", label: "", align: "right", render: (t) => <Btn small kind="ghost" onClick={del("transfers", t.id)}>Delete</Btn> },
        ]} />}
        {tab === "deposits" && <Table<any> rows={data.deposits} empty="No deposits." columns={[
          { key: "date", label: "Date", render: (t) => fmtDate(t.date, true), sort: (t) => t.date },
          { key: "acc", label: "Into", render: (t) => t.accountName },
          { key: "n", label: "Payments", render: (t) => t.paymentIds.length },
          { key: "memo", label: "Memo", render: (t) => <span className="text-[var(--crm-muted)]">{t.memo}</span>, hideSm: true },
          { key: "x", label: "", align: "right", render: (t) => <Btn small kind="ghost" onClick={del("deposits", t.id)}>Delete</Btn> },
        ]} />}
        {tab === "taxpays" && <Table<any> rows={data.taxpays} empty="No sales tax payments." columns={[
          { key: "date", label: "Date", render: (t) => fmtDate(t.date, true), sort: (t) => t.date },
          { key: "period", label: "Period", render: (t) => (t.periodStart ? `${fmtDate(t.periodStart, true)} to ${fmtDate(t.periodEnd, true)}` : "") },
          { key: "acc", label: "Paid from", render: (t) => t.accountName },
          { key: "amount", label: "Amount", align: "right", render: (t) => fmt$(t.amount), sort: (t) => t.amount },
          { key: "x", label: "", align: "right", render: (t) => <Btn small kind="ghost" onClick={del("taxpays", t.id)}>Delete</Btn> },
        ]} />}
      </div>
      <JournalForm open={dlg === "journal"} initial={edit ?? undefined} onClose={() => setDlg("")} onSaved={reload} />
      <TransferForm open={dlg === "transfer"} onClose={() => setDlg("")} onSaved={reload} />
      <DepositForm open={dlg === "deposit"} onClose={() => setDlg("")} onSaved={reload} />
      <TaxPayForm open={dlg === "tax"} onClose={() => setDlg("")} onSaved={reload} />
    </div>
  );
}
