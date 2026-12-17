"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { ChevronLeft, Printer } from "lucide-react";
import { Btn, fmt$, fmtDate, Loading, useBoot, useView } from "@/components/crm/ui";

/* A client statement: every invoice and payment with a running balance, ready to print or save as a PDF.
   Order and the note at the bottom come from Settings > Work settings > Client statements. */

export default function Statement() {
  const { id } = useParams<{ id: string }>();
  const { boot } = useBoot();
  const { data: d } = useView<any>("client", { id });
  if (!d) return <Loading />;
  const s = boot!.settings;
  const c = d.client;
  const lines: { date: string; text: string; charge: number; credit: number; href: string }[] = [
    ...d.invoices.filter((i: any) => ["sent", "bad_debt"].includes(i.status)).map((i: any) => ({ date: i.issueDate || i.createdAt.slice(0, 10), text: `Invoice #${i.num}${i.subject ? ` · ${i.subject}` : ""}${i.dueDate ? ` (due ${fmtDate(i.dueDate, true)})` : ""}`, charge: i.total, credit: 0, href: `/crm/invoices/${i.id}` })),
    ...d.payments.filter((p: any) => p.status !== "failed").map((p: any) => ({ date: p.date, text: p.amount < 0 ? "Refund" : `Payment${p.invoiceId ? ` on invoice #${d.invoices.find((i: any) => i.id === p.invoiceId)?.num ?? ""}` : " (deposit)"}`, charge: p.amount < 0 ? -p.amount : 0, credit: p.amount > 0 ? p.amount : 0, href: p.invoiceId ? `/crm/invoices/${p.invoiceId}` : `/crm/clients/${id}` })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  let run = 0;
  const withBal = lines.map((l) => { run = Math.round((run + l.charge - l.credit) * 100) / 100; return { ...l, balance: run }; });
  const rows = s.work?.statementSort === "old" ? withBal : [...withBal].reverse();
  const addr = (a: any) => a && [a.street1, a.street2, [a.city, a.state, a.zip].filter(Boolean).join(" ")].filter(Boolean).join(", ");
  return (
    <div>
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link href={`/crm/clients/${id}`} className="inline-flex items-center gap-1 text-[14px] font-semibold text-[#1D4380] hover:underline"><ChevronLeft size={15} /> Back to {c.name}</Link>
        <Btn kind="primary" onClick={() => window.print()}><Printer size={15} /> Print or save as PDF</Btn>
      </div>
      <div className="mx-auto max-w-3xl rounded-lg border border-[var(--crm-line)] bg-white p-4 sm:p-8 print:border-0 print:p-0">
        <div className="flex flex-wrap justify-between gap-6">
          <div>
            <div className="text-[20px] font-extrabold">{s.company.name}</div>
            {!s.hideAddress && <div className="text-[14px] text-[var(--crm-text)]">{addr(s.company.address)}</div>}
            <div className="text-[14px] text-[var(--crm-text)]">{[s.company.phone, s.company.email].filter(Boolean).join(" · ")}</div>
          </div>
          <div className="text-right">
            <div className="text-[24px] font-extrabold text-[#112E5B]">Statement</div>
            <div className="text-[14px] text-[var(--crm-text)]">{fmtDate(boot!.today, true)}</div>
          </div>
        </div>
        <div className="mt-6 flex flex-wrap justify-between gap-6 border-y border-slate-200 py-4">
          <div><div className="text-[12px] font-bold uppercase tracking-wide text-[var(--crm-muted)]">Statement for</div><div className="font-bold">{c.name}</div><div className="text-[14px] text-[var(--crm-text)]">{addr(c.billing?.street1 ? c.billing : c.properties?.[0])}</div><div className="text-[14px] text-[var(--crm-text)]">{c.email}</div></div>
          <div className="text-right"><div className="text-[12px] font-bold uppercase tracking-wide text-[var(--crm-muted)]">Balance due</div><div className="text-[26px] font-extrabold">{fmt$(d.balance)}</div></div>
        </div>
        <div className="mt-5 overflow-x-auto"><table className="w-full text-[14px]">
          <thead><tr className="border-b border-slate-200 text-left text-[12px] font-bold uppercase tracking-wide text-[var(--crm-muted)]"><th className="py-2">Date</th><th className="py-2">Details</th><th className="py-2 text-right">Charges</th><th className="py-2 text-right">Payments</th><th className="py-2 text-right">Balance</th></tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={5} className="py-6 text-center text-[var(--crm-muted)]">No invoices or payments yet.</td></tr>}
            {rows.map((l, i) => (
              <tr key={i} className="border-b border-slate-100">
                <td className="whitespace-nowrap py-2 pr-3">{fmtDate(l.date, true)}</td>
                <td className="py-2 pr-3"><Link href={l.href} className="hover:underline">{l.text}</Link></td>
                <td className="py-2 text-right tabular-nums">{l.charge ? fmt$(l.charge) : ""}</td>
                <td className="py-2 text-right tabular-nums">{l.credit ? fmt$(l.credit) : ""}</td>
                <td className="py-2 text-right font-semibold tabular-nums">{fmt$(l.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
        {s.paymentInstructions && <div className="mt-6 whitespace-pre-line text-[14px] text-[var(--crm-text)]"><b>How to pay:</b> {s.paymentInstructions}</div>}
        {s.work?.statementNote && <div className="mt-4 whitespace-pre-line border-t border-slate-200 pt-4 text-[12px] text-[var(--crm-muted)]">{s.work.statementNote}</div>}
      </div>
    </div>
  );
}
