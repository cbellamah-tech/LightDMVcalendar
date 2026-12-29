"use client";
import Link from "next/link";
import { ListHead } from "@/components/crm/jb";
import { useBoot } from "@/components/crm/ui";
import { REPORT_SECTIONS } from "@/lib/crm/reportList";


const COLS: string[][] = [["Payments", "Financial reports", "Accounting"], ["Work reports", "Expense reports"], ["Client reports", "Account reports"]];
const ACCOUNTING = [["pl", "Profit and loss", "Income, costs and net profit for any period"], ["bs", "Balance sheet", "What the business owns and owes on a date"], ["cashflow", "Cash in and out", "Money that came in and went out"], ["tb", "Trial balance", "Every account's debits and credits"], ["gl", "General ledger", "Every entry, account by account"], ["ap", "A/P aging", "Bills you still owe, by how late"], ["tax", "Sales tax liability", "Sales tax charged and owed"], ["vendors", "Expenses by vendor", "Where the money went"]];

/** Jobber's Reports page: cards in three columns, each a list of reports with a bold name and a one-line summary. */
export default function Page() {
  const { boot } = useBoot();
  const owner = !!boot?.me.owner;
  const sections = REPORT_SECTIONS.filter((s) => owner || !s.owner).map((s) => ({ title: s.title, reports: s.reports.filter((r) => owner || !r.owner).map((r) => ({ href: `/crm/reports/${r.id}`, title: r.title, text: r.text, isNew: r.isNew })) }));
  if (owner) sections.push({ title: "Accounting", reports: ACCOUNTING.map(([id, title, text]) => ({ href: `/crm/books/reports?r=${id}`, title, text, isNew: false })) });
  const placed = new Set(COLS.flat());
  const cols = COLS.map((c, i) => [...c.map((t) => sections.find((s) => s.title === t)).filter(Boolean), ...(i === 2 ? sections.filter((s) => !placed.has(s.title)) : [])] as typeof sections);
  return (
    <div>
      <ListHead title="Reports" />
      <div className="grid items-start gap-4 lg:grid-cols-3 lg:gap-8">
        {cols.map((col, i) => (
          <div key={i} className="space-y-4">
            {col.map((s) => s.reports.length > 0 && (
              <section key={s.title} className="overflow-hidden rounded-lg border border-[var(--crm-line)] bg-white">
                <h3 className="p-4 text-[24px] font-bold leading-7 text-[var(--crm-ink)]">{s.title === "Payments" ? "Online Payments" : s.title}</h3>
                <div className="divide-y divide-[var(--crm-line)]">
                  {s.reports.map((r) => (
                    <Link key={r.href} href={r.href} className="block px-4 py-2 transition-colors hover:bg-[#EEECE7]">
                      <h4 className="flex items-center justify-between gap-2 text-[16px] font-bold leading-[21px] text-[var(--crm-ink)]">{r.title}{r.isNew && <span className="rounded-xl bg-[#EEF1F2] px-2.5 py-1 text-[12px] font-normal uppercase leading-3 text-[var(--crm-ink)]">New</span>}</h4>
                      <p className="mt-1 text-[14px] leading-[17.5px] text-[var(--crm-text)]">{r.text}</p>
                    </Link>
                  ))}
                </div>
              </section>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
