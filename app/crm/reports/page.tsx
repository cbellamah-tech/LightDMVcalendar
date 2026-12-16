"use client";
import Link from "next/link";
import { BarChart3, Briefcase, CreditCard, DollarSign, Receipt, Shield, Users, BookOpen } from "lucide-react";
import { ListHead } from "@/components/crm/jb";
import { useBoot } from "@/components/crm/ui";
import { REPORT_SECTIONS } from "@/lib/crm/reportList";

const ICON: Record<string, any> = { Payments: CreditCard, "Financial reports": DollarSign, "Work reports": Briefcase, "Expense reports": Receipt, "Client reports": Users, "Account reports": Shield };

export default function Page() {
  const { boot } = useBoot();
  const owner = !!boot?.me.owner;
  const sections = REPORT_SECTIONS.filter((s) => owner || !s.owner).map((s) => ({ ...s, reports: s.reports.filter((r) => owner || !r.owner) }));
  return (
    <div>
      <ListHead title="Reports" />
      <div className="space-y-5">
        {sections.map((s) => {
          const Icon = ICON[s.title] || BarChart3;
          return (
            <section key={s.title} className="rounded-lg border border-[var(--crm-line)] bg-white">
              <div className="flex items-center gap-2 border-b border-[var(--crm-line)] px-5 py-3.5"><Icon size={18} className="text-[#1D4380]" /><h2 className="text-[17px] font-extrabold text-[var(--crm-ink)]">{s.title}</h2></div>
              <div className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
                {s.reports.map((r) => (
                  <Link key={r.id} href={`/crm/reports/${r.id}`} className="group block border-b border-slate-100 px-5 py-3.5 hover:bg-slate-50">
                    <div className="flex items-center gap-2 text-[15px] font-bold text-[#1D4380] group-hover:underline">{r.title}{r.isNew && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-bold text-emerald-800">New</span>}</div>
                    <div className="mt-0.5 text-[14px] text-[var(--crm-muted)]">{r.text}</div>
                  </Link>
                ))}
              </div>
            </section>
          );
        })}
        {owner && (
          <section className="rounded-lg border border-[var(--crm-line)] bg-white">
            <div className="flex items-center gap-2 border-b border-[var(--crm-line)] px-5 py-3.5"><BookOpen size={18} className="text-[#1D4380]" /><h2 className="text-[17px] font-extrabold text-[var(--crm-ink)]">Accounting</h2></div>
            <div className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
              {[["pl", "Profit and loss", "Income, costs and net profit for any period"], ["bs", "Balance sheet", "What the business owns and owes on a date"], ["cashflow", "Cash in and out", "Money that came in and went out"], ["tb", "Trial balance", "Every account's debits and credits"], ["gl", "General ledger", "Every entry, account by account"], ["ap", "A/P aging", "Bills you still owe, by how late"], ["tax", "Sales tax liability", "Sales tax charged and owed"], ["vendors", "Expenses by vendor", "Where the money went"]].map(([id, t, d]) => (
                <Link key={id} href={`/crm/books/reports?r=${id}`} className="group block border-b border-slate-100 px-5 py-3.5 hover:bg-slate-50">
                  <div className="text-[15px] font-bold text-[#1D4380] group-hover:underline">{t}</div>
                  <div className="mt-0.5 text-[14px] text-[var(--crm-muted)]">{d}</div>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
