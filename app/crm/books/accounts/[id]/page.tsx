"use client";

import { useEffect, useState } from "react";
import { Btn, call, Card, ErrorBox, fmt$, Input, Loading, PageHead } from "@/components/crm/ui";
import { LedgerTable } from "@/components/crm/Reports";

/** One account's register: every entry with a running balance. */
export default function Register({ params }: { params: { id: string } }) {
  const y = new Date().getFullYear();
  const [from, setFrom] = useState(`${y}-01-01`);
  const [to, setTo] = useState(new Date().toLocaleDateString("en-CA"));
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    setData(null);
    call(`/api/crm/report?${new URLSearchParams({ name: "register", accountId: params.id, from, to })}`).then(setData).catch((e) => setError(e.message));
  }, [params.id, from, to]);
  const a = data?.account;
  const bank = a && (a.sub === "bank" || a.sub === "card");
  return (
    <div>
      <PageHead back={{ href: "/crm/books/accounts", label: "Chart of accounts" }} title={a?.name ?? "Account"} sub={a ? `Balance ${fmt$(data.closing)} on ${to}` : ""}
        actions={bank ? <Btn href={`/crm/books/banking?account=${params.id}`}>Banking</Btn> : null} />
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <Input type="date" className="!w-40" value={from} onValue={setFrom} /><span className="pb-2 text-[var(--crm-muted)]">to</span><Input type="date" className="!w-40" value={to} onValue={setTo} />
        <Btn small kind="ghost" onClick={() => setFrom("1900-01-01")}>All time</Btn>
      </div>
      <ErrorBox error={error} />
      {!data ? (!error && <Loading />) : (
        <Card pad>
          {!data.rows.length ? <div className="py-4 text-[14px] text-[var(--crm-muted)]">Nothing in this period. Starting balance {fmt$(data.opening)}.</div> : <LedgerTable rows={data.rows} opening={data.opening} kinds={data.kinds} />}
        </Card>
      )}
    </div>
  );
}
