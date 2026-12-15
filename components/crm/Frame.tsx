"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useRef, useState } from "react";
import {
  ArrowLeft, BarChart3, BookOpen, Briefcase, CalendarDays, Clock, CreditCard, FileText, Home, Inbox, Landmark, ListTree, Menu as MenuIcon,
  Plus, Receipt, ScrollText, Search, Settings, Users, Wallet, Wrench, X, NotebookPen, HardHat,
} from "lucide-react";
import { BootProvider, Toaster, useBoot, view } from "./ui";

type NavItem = { href: string; label: string; icon: typeof Home; badge?: "requests" | "review"; exact?: boolean };

const WORK: NavItem[] = [
  { href: "/crm", label: "Home", icon: Home, exact: true },
  { href: "/crm/schedule", label: "Schedule", icon: CalendarDays },
  { href: "/crm/clients", label: "Clients", icon: Users },
  { href: "/crm/requests", label: "Requests", icon: Inbox, badge: "requests" },
  { href: "/crm/quotes", label: "Quotes", icon: FileText },
  { href: "/crm/jobs", label: "Jobs", icon: Wrench },
  { href: "/crm/invoices", label: "Invoices", icon: Receipt },
  { href: "/crm/payments", label: "Payments", icon: CreditCard },
  { href: "/crm/timesheets", label: "Timesheets", icon: Clock },
  { href: "/crm/reports", label: "Reports", icon: BarChart3 },
];
const BOOKS: NavItem[] = [
  { href: "/crm/books", label: "Overview", icon: BookOpen, exact: true },
  { href: "/crm/books/banking", label: "Banking", icon: Landmark, badge: "review" },
  { href: "/crm/books/expenses", label: "Expenses", icon: Wallet },
  { href: "/crm/books/bills", label: "Bills and vendors", icon: ScrollText },
  { href: "/crm/books/accounts", label: "Chart of accounts", icon: ListTree },
  { href: "/crm/books/journal", label: "Journal and transfers", icon: NotebookPen },
  { href: "/crm/books/reports", label: "Financial reports", icon: BarChart3 },
];

export default function CrmFrame({ children }: { children: ReactNode }) {
  return (
    <BootProvider>
      <Inner>{children}</Inner>
      <Toaster />
    </BootProvider>
  );
}

function Inner({ children }: { children: ReactNode }) {
  const { boot } = useBoot();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  const color = boot?.settings.company.color || "#0F766E";
  const worker = boot && !boot.me.office;
  const isActive = (n: NavItem) => (n.exact ? path === n.href : path === n.href || path.startsWith(n.href + "/"));
  const nav = (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-6">
      {worker ? (
        <div className="space-y-0.5"><NavLink n={{ href: "/crm/work", label: "My work", icon: HardHat }} on={path === "/crm/work"} /></div>
      ) : (
        <>
          <div className="space-y-0.5">{WORK.map((n) => <NavLink key={n.href} n={n} on={isActive(n)} count={n.badge ? boot?.badges[n.badge] : undefined} />)}</div>
          {boot?.me.owner && (
            <div>
              <div className="px-3 pb-1.5 text-[10.5px] font-bold uppercase tracking-[.12em] text-slate-400">Books</div>
              <div className="space-y-0.5">{BOOKS.map((n) => <NavLink key={n.href} n={n} on={isActive(n)} count={n.badge ? boot?.badges[n.badge] : undefined} />)}</div>
            </div>
          )}
          <div className="space-y-0.5">
            <NavLink n={{ href: "/crm/work", label: "My work", icon: HardHat }} on={path === "/crm/work"} />
            <NavLink n={{ href: "/crm/settings", label: "Settings", icon: Settings }} on={path.startsWith("/crm/settings")} />
          </div>
        </>
      )}
      <Link href="/" className="flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"><ArrowLeft size={15} /> Back to the app</Link>
    </nav>
  );
  return (
    <div className="crm-root min-h-screen bg-[#F5F6F8] lg:pl-60" style={{ ["--crm-accent" as any]: color }}>
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-slate-200 bg-white lg:flex">
        <Brand name={boot?.settings.company.name} logo={boot?.settings.company.logoUrl} />
        {!worker && <div className="px-3 pb-3"><NewMenu /></div>}
        {nav}
      </aside>
      <header className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur lg:px-6">
        <button className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Menu" onClick={() => setOpen(true)}><MenuIcon size={20} /></button>
        <div className="min-w-0 shrink-0 lg:hidden"><span className="block max-w-[38vw] truncate whitespace-nowrap font-extrabold text-slate-900">{boot?.settings.company.name ?? ""}</span></div>
        <div className="ml-auto flex w-full max-w-md items-center gap-2 lg:ml-0">{!worker && <GlobalSearch />}</div>
        {!worker && <div className="lg:hidden"><NewMenu compact /></div>}
      </header>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-slate-900/40" />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between pr-3"><Brand name={boot?.settings.company.name} logo={boot?.settings.company.logoUrl} /><button onClick={() => setOpen(false)} className="p-2"><X size={18} /></button></div>
            {nav}
          </aside>
        </div>
      )}
      <main className="mx-auto max-w-[1400px] px-3 py-5 sm:px-5 lg:px-8 lg:py-7">{boot ? children : <div className="p-8 text-slate-500">Loading…</div>}</main>
    </div>
  );
}

function Brand({ name, logo }: { name?: string; logo?: string }) {
  return (
    <Link href="/crm" className="flex h-16 shrink-0 items-center gap-2.5 px-5">
      {logo ? <img src={logo} alt="" className="h-8 w-8 rounded-lg object-contain" /> : <span className="crm-accent-bg flex h-8 w-8 items-center justify-center rounded-lg text-[15px] font-extrabold text-white">{(name || "C").slice(0, 1)}</span>}
      <span className="min-w-0 leading-tight"><span className="block truncate text-[15px] font-extrabold text-slate-900">{name || "CRM"}</span><span className="block text-[11px] font-medium text-slate-400">Field service and books</span></span>
    </Link>
  );
}

function NavLink({ n, on, count }: { n: NavItem; on: boolean; count?: number }) {
  const Icon = n.icon;
  return (
    <Link href={n.href} className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[14px] font-semibold transition ${on ? "crm-accent-soft crm-accent-text" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"}`}>
      <Icon size={17} className={on ? "" : "text-slate-400"} />
      <span className="flex-1">{n.label}</span>
      {!!count && <span className="crm-accent-bg rounded-full px-1.5 text-[11px] font-bold text-white">{count}</span>}
    </Link>
  );
}

function NewMenu({ compact }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const { boot } = useBoot();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [open]);
  const items: [string, string, typeof Home][] = [
    ["Client", "/crm/clients/new", Users], ["Request", "/crm/requests/new", Inbox], ["Quote", "/crm/quotes/new", FileText], ["Job", "/crm/jobs/new", Briefcase],
    ["Invoice", "/crm/invoices/new", Receipt], ["Payment", "/crm/payments?new=1", CreditCard], ["Task on the schedule", "/crm/schedule?new=task", CalendarDays],
  ];
  if (boot?.me.owner) items.push(["Expense", "/crm/books/expenses?new=1", Wallet], ["Bill", "/crm/books/bills?new=1", ScrollText]);
  return (
    <div className="relative" ref={ref}>
      <button onClick={() => setOpen((o) => !o)} className={`crm-accent-bg flex items-center justify-center gap-1.5 rounded-lg font-bold text-white shadow-sm hover:brightness-110 ${compact ? "h-9 w-9" : "w-full py-2.5 text-[14px]"}`}>
        <Plus size={17} />{!compact && "New"}
      </button>
      {open && (
        <div className={`absolute z-50 mt-1 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl ${compact ? "right-0" : "left-0"}`}>
          {items.map(([label, href, Icon]) => (
            <Link key={label} href={href} onClick={() => setOpen(false)} className="flex items-center gap-2.5 px-3.5 py-2 text-[14px] font-medium text-slate-700 hover:bg-slate-50"><Icon size={16} className="text-slate-400" />{label}</Link>
          ))}
        </div>
      )}
    </div>
  );
}

function GlobalSearch() {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<{ kind: string; label: string; sub: string; href: string }[]>([]);
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); input.current?.focus(); } };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return; }
    const t = setTimeout(() => view("search", { q }).then((r) => { setRes(r); setHi(0); }).catch(() => {}), 180);
    return () => clearTimeout(t);
  }, [q]);
  const go = (href: string) => { setOpen(false); setQ(""); router.push(href); };
  return (
    <div className="relative w-full">
      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
      <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { if (e.key === "ArrowDown") setHi((h) => Math.min(h + 1, res.length - 1)); if (e.key === "ArrowUp") setHi((h) => Math.max(h - 1, 0)); if (e.key === "Enter" && res[hi]) go(res[hi].href); }}
        placeholder="Search clients, quotes, jobs, invoices (Ctrl+K)" className="w-full rounded-lg border border-slate-200 bg-slate-50 py-2 pl-9 pr-3 text-[14px] focus:bg-white" />
      {open && res.length > 0 && (
        <div className="absolute left-0 right-0 z-50 mt-1 max-h-[60vh] overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          {res.map((r, i) => (
            <button key={r.href} onMouseDown={() => go(r.href)} className={`flex w-full items-center gap-3 px-3.5 py-2 text-left ${i === hi ? "bg-slate-50" : ""}`}>
              <span className="w-16 shrink-0 text-[11px] font-bold uppercase text-slate-400">{r.kind}</span>
              <span className="min-w-0"><span className="block truncate text-[14px] font-semibold text-slate-800">{r.label}</span><span className="block truncate text-[12px] text-slate-500">{r.sub}</span></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
