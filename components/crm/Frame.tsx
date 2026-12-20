"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useRef, useState } from "react";
import {
  ArrowLeft, BarChart3, BookOpen, CalendarDays, ChevronDown, ChevronsLeft, ChevronsRight, Clock, CreditCard, FileText, HardHat, Home, Inbox, Landmark, ListTree,
  Menu as MenuIcon, NotebookPen, Plus, Receipt, ScrollText, Search, Settings, Tag, Users, Wallet, Wrench, X,
} from "lucide-react";
import { BootProvider, Toaster, useBoot, view } from "./ui";
import { KIND } from "./jb";

type NavItem = { href: string; label: string; icon: typeof Home; badge?: "requests" | "review"; exact?: boolean; also?: string[] };

const TOP: NavItem[] = [
  { href: "/crm", label: "Home", icon: Home, exact: true },
  { href: "/crm/schedule", label: "Schedule", icon: CalendarDays },
];
const WORK: NavItem[] = [
  { href: "/crm/clients", label: "Clients", icon: Users },
  { href: "/crm/requests", label: "Requests", icon: Inbox, badge: "requests" },
  { href: "/crm/quotes", label: "Quotes", icon: FileText },
  { href: "/crm/jobs", label: "Jobs", icon: Wrench },
  { href: "/crm/invoices", label: "Invoices", icon: Receipt },
  { href: "/crm/payments", label: "Payments", icon: CreditCard },
];
const BOOKS: NavItem[] = [
  { href: "/crm/books", label: "Overview", icon: BookOpen, exact: true },
  { href: "/crm/books/banking", label: "Banking", icon: Landmark, badge: "review" },
  { href: "/crm/books/expenses", label: "Expenses", icon: Wallet },
  { href: "/crm/books/bills", label: "Bills & vendors", icon: ScrollText },
  { href: "/crm/books/accounts", label: "Accounts", icon: ListTree },
  { href: "/crm/books/journal", label: "Journal", icon: NotebookPen },
  { href: "/crm/books/reports", label: "Reports", icon: BarChart3 },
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
  const AREA_OF: Record<string, string> = { "/crm/schedule": "jobs", "/crm/clients": "clients", "/crm/requests": "requests", "/crm/quotes": "quotes", "/crm/jobs": "jobs", "/crm/invoices": "invoices", "/crm/payments": "payments", "/crm/reports": "reports" };
  const see = (href: string) => !!boot?.me.owner || !AREA_OF[href] || (boot?.me.perms?.[AREA_OF[href]] ?? 1) > 0 || (href === "/crm/reports" && (boot?.me.perms?.books ?? 0) > 0);
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [mini, setMini] = useState(false);
  const [booksOpen, setBooksOpen] = useState(path.startsWith("/crm/books"));
  useEffect(() => setOpen(false), [path]);
  const router = useRouter();
  // Plain links inside the CRM switch pages in place instead of reloading the whole app, like Jobber.
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement)?.closest?.("a") as HTMLAnchorElement | null;
      if (!a || a.target || a.hasAttribute("download")) return;
      const href = a.getAttribute("href") || "";
      if (!/^\/crm(\/|$|\?)/.test(href)) return;
      e.preventDefault();
      router.push(href);
    };
    document.addEventListener("click", h);
    return () => document.removeEventListener("click", h);
  }, [router]);
  // Like the icon rail on narrower computer screens: collapsed below 1200px wide unless the person chose otherwise.
  useEffect(() => { const v = localStorage.getItem("crm:mini"); setMini(v ? v === "1" : window.innerWidth < 1200); }, []);
  useEffect(() => { if (path.startsWith("/crm/books")) setBooksOpen(true); }, [path]);
  // Old installs kept a green default; the business color is Light DMV navy unless someone picked another.
  const raw = boot?.settings.company.color;
  const color = !raw || raw === "#0F766E" ? "#112E5B" : raw;
  const worker = boot && !boot.me.office;
  const isActive = (n: NavItem) => (n.exact ? path === n.href : path === n.href || path.startsWith(n.href + "/"));
  const nav = (m: boolean) => (
    <nav className={`flex-1 overflow-y-auto pb-4 ${m ? "px-2" : "px-2.5"}`}>
      {worker ? (
        <NavLink n={{ href: "/crm/work", label: "My work", icon: HardHat }} on={path === "/crm/work"} mini={m} />
      ) : (
        <>
          <CreateMenu mini={m} />
          {TOP.filter((n) => see(n.href)).map((n) => <NavLink key={n.href} n={n} on={isActive(n)} mini={m} />)}
          <Divider />
          {WORK.filter((n) => see(n.href)).map((n) => <NavLink key={n.href} n={n} on={isActive(n)} mini={m} count={n.badge ? boot?.badges[n.badge] : undefined} />)}
          <Divider />
          {(boot?.me.owner || (boot?.me.perms?.books ?? 0) > 0) && (
            <>
              <button onClick={() => setBooksOpen((o) => !o)} className={`flex h-10 w-full items-center gap-4 rounded-lg px-2 text-[14px] font-semibold text-[var(--crm-ink)] hover:bg-[#DCDAD5] ${m ? "justify-center px-0" : ""} ${path.startsWith("/crm/books") && m ? "bg-white" : ""}`} title="Bookkeeping">
                <BookOpen size={24} strokeWidth={1.5} className="shrink-0 text-[var(--crm-text)]" />{!m && <><span className="flex-1 text-left">Bookkeeping</span><ChevronDown size={15} className={`text-[var(--crm-muted)] transition ${booksOpen ? "rotate-180" : ""}`} /></>}
              </button>
              {booksOpen && !m && <div className="mb-1 space-y-0.5">{BOOKS.map((n) => <NavLink key={n.href} n={n} on={isActive(n)} sub count={n.badge ? boot?.badges[n.badge] : undefined} />)}</div>}
            </>
          )}
          {see("/crm/quotes") && <NavLink n={{ href: "/crm/pricebook", label: "Pricebook", icon: Tag }} on={path.startsWith("/crm/pricebook")} mini={m} />}
          {(see("/crm/reports")) && <NavLink n={{ href: "/crm/reports", label: "Reports", icon: BarChart3 }} on={path.startsWith("/crm/reports")} mini={m} />}
          {(boot?.me.owner || (boot?.me.perms?.books ?? 0) > 0) && <NavLink n={{ href: "/crm/books/expenses", label: "Expenses", icon: Wallet }} on={false} mini={m} />}
          <NavLink n={{ href: "/crm/timesheets", label: "Timesheets", icon: Clock }} on={path.startsWith("/crm/timesheets")} mini={m} />
          <NavLink n={{ href: "/crm/work", label: "My work", icon: HardHat }} on={path === "/crm/work"} mini={m} />
        </>
      )}
      <Divider />
      <Link href="/" title="Back to the app" className={`flex h-10 items-center gap-4 rounded-lg px-2 text-[14px] font-semibold text-[var(--crm-ink)] hover:bg-[#DCDAD5] ${m ? "justify-center px-0" : ""}`}><ArrowLeft size={24} strokeWidth={1.5} />{!m && "Back to the app"}</Link>
    </nav>
  );
  return (
    <div className="crm-root min-h-screen bg-[var(--crm-shell)]" style={{ ["--crm-accent" as any]: color, ["--crm-side" as any]: mini ? "56px" : "188px" }}>
      <header className="fixed inset-x-0 top-0 z-30 flex h-[60px] items-center gap-2 bg-[var(--crm-shell)] px-3 lg:px-4">
        <button className="rounded-lg p-2 text-[var(--crm-text)] hover:bg-[#DCDAD5] lg:hidden" aria-label="Menu" onClick={() => setOpen(true)}><MenuIcon size={20} /></button>
        <Brand name={boot?.settings.company.name} logo={boot?.settings.company.logoUrl} />
        <div className="ml-auto flex items-center gap-1.5">
          {!worker && <GlobalSearch />}
          {!worker && <div className="lg:hidden"><CreateMenu compact /></div>}
          {boot?.me.office && <Link href="/crm/settings" title="Settings" className={`rounded-full p-2 hover:bg-[#DCDAD5] ${path.startsWith("/crm/settings") ? "bg-white text-[var(--crm-ink)] shadow-sm" : "text-[var(--crm-text)]"}`}><Settings size={19} /></Link>}
          <span title={boot?.me.name} className="crm-accent-bg ml-1 hidden h-8 w-8 items-center justify-center rounded-full text-[13px] font-bold text-white sm:flex">{(boot?.me.name || "?").split(/\s+/).map((x) => x[0]).slice(0, 2).join("").toUpperCase()}</span>
        </div>
      </header>
      <aside className={`fixed bottom-0 left-0 top-[60px] z-20 hidden flex-col bg-[var(--crm-shell)] pt-1 lg:flex ${mini ? "w-14" : "w-[188px]"}`}>
        {nav(mini)}
        <button onClick={() => { localStorage.setItem("crm:mini", mini ? "0" : "1"); setMini(!mini); }} className="m-2.5 flex items-center gap-2 rounded-lg px-3 py-2 text-[13px] text-[var(--crm-muted)] hover:bg-[#DCDAD5]" title={mini ? "Expand" : "Collapse"}>
          {mini ? <ChevronsRight size={17} /> : <><ChevronsLeft size={17} /> Collapse</>}
        </button>
      </aside>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" onClick={() => setOpen(false)}>
          <div className="absolute inset-0 bg-slate-900/40" />
          <aside className="absolute inset-y-0 left-0 flex w-72 flex-col bg-[var(--crm-shell)] shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex h-[60px] items-center justify-between pl-1 pr-3"><Brand name={boot?.settings.company.name} logo={boot?.settings.company.logoUrl} /><button onClick={() => setOpen(false)} className="p-2" aria-label="Close menu"><X size={18} /></button></div>
            {nav(false)}
            {boot?.me.office && <div className="px-2.5 pb-4"><NavLink n={{ href: "/crm/settings", label: "Settings", icon: Settings }} on={path.startsWith("/crm/settings")} /></div>}
          </aside>
        </div>
      )}
      <div className={`pt-[60px] ${mini ? "lg:pl-14" : "lg:pl-[188px]"}`}>
        <main className="relative min-h-[calc(100vh-60px)] border-[var(--crm-line)] bg-white lg:rounded-tl-lg lg:border-l lg:border-t">
          <div className="px-4 py-4 sm:p-6">{boot ? children : <div className="p-8 text-[var(--crm-muted)]">Loading…</div>}</div>
        </main>
      </div>
    </div>
  );
}

const Divider = () => <div className="mx-1 my-1.5 border-t border-[#D5D3CD]" />;

function Brand({ name, logo }: { name?: string; logo?: string }) {
  return (
    <Link href="/crm" className="flex min-w-0 items-center gap-2.5 px-1">
      {logo ? <img src={logo} alt="" className="h-7 w-7 rounded-md object-contain" /> : <span className="crm-accent-bg flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-[13px] font-extrabold text-white">{(name || "C").slice(0, 1)}</span>}
      <span className="hidden truncate text-[14px] font-semibold text-[var(--crm-text)] sm:inline">{name || "CRM"}</span>
    </Link>
  );
}

function NavLink({ n, on, count, mini, sub }: { n: NavItem; on: boolean; count?: number; mini?: boolean; sub?: boolean }) {
  const Icon = n.icon;
  return (
    <Link href={n.href} title={n.label} className={`relative flex items-center gap-4 rounded-lg px-2 ${sub ? "h-8 pl-14 text-[14px]" : "h-10 text-[14px]"} ${on ? "bg-white font-bold" : "font-semibold hover:bg-[#DCDAD5]"} text-[var(--crm-ink)] ${mini ? "justify-center px-0" : ""}`}>
      {!sub && <Icon size={24} strokeWidth={1.5} className="shrink-0 text-[var(--crm-text)]" />}
      {!mini && <span className="min-w-0 flex-1 truncate whitespace-nowrap">{n.label}</span>}
      {!!count && (mini ? <span className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-rose-600" /> : <span className="rounded-full bg-rose-600 px-1.5 text-[11px] font-bold text-white">{count}</span>)}
    </Link>
  );
}

/** "+ Create": the five things you make all day, each in its own color, plus the rest underneath. */
function CreateMenu({ compact, mini }: { compact?: boolean; mini?: boolean }) {
  const [open, setOpen] = useState(false);
  const { boot } = useBoot();
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const k = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", h); window.addEventListener("keydown", k);
    return () => { document.removeEventListener("mousedown", h); window.removeEventListener("keydown", k); };
  }, [open]);
  const big: [keyof typeof KIND, string][] = [["client", "/crm/clients/new"], ["request", "/crm/requests/new"], ["quote", "/crm/quotes/new"], ["job", "/crm/jobs/new"], ["invoice", "/crm/invoices/new"]];
  const small: [string, string][] = [["Payment", "/crm/payments/collect"], ["Task on the schedule", "/crm/schedule?new=task"]];
  if (boot?.me.owner) small.push(["Expense", "/crm/books/expenses?new=1"], ["Bill", "/crm/books/bills?new=1"]);
  return (
    <div className="relative" ref={ref}>
      {compact ? (
        <button onClick={() => setOpen((o) => !o)} aria-label="Create" className="crm-accent-bg flex h-9 w-9 items-center justify-center rounded-full text-white"><Plus size={19} /></button>
      ) : (
        <button onClick={() => setOpen((o) => !o)} title="Create" className={`flex h-10 w-full items-center gap-4 rounded-lg px-2 text-[14px] font-semibold text-[var(--crm-ink)] hover:bg-[#DCDAD5] ${mini ? "justify-center px-0" : ""} ${open ? "bg-white" : ""}`}>
          <span className="mx-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--crm-text)] text-white">{open ? <X size={13} strokeWidth={3} /> : <Plus size={13} strokeWidth={3} />}</span>{!mini && "Create"}
        </button>
      )}
      {open && (
        <div className={`z-50 rounded-lg border border-[var(--crm-line)] bg-white p-1 shadow-[0_4px_12px_rgba(0,0,0,.12)] ${compact ? "absolute right-0 mt-2 w-[300px]" : "fixed left-[calc(var(--side,188px)-25px)] top-[43px]"}`} style={compact ? undefined : { ["--side" as any]: mini ? "81px" : "188px" }}>
          <div className={compact ? "grid grid-cols-3" : "flex"}>
            {big.map(([k, href]) => {
              const K = KIND[k];
              const Icon = K.icon;
              return (
                <Link key={k} href={href} className="flex h-16 w-20 flex-col items-center justify-center gap-1 rounded px-2 text-[14px] text-[var(--crm-text)] hover:bg-[#EEECE7]">
                  <Icon size={22} style={{ color: K.color }} />{K.label}
                </Link>
              );
            })}
            {compact && small.map(([label, href]) => <Link key={label} href={href} className="col-span-3 block rounded px-2 py-1.5 text-[14px] text-[var(--crm-text)] hover:bg-[#EEECE7]">{label}</Link>)}
          </div>
          {!compact && <div className="flex flex-wrap gap-x-1 border-t border-[var(--crm-line)] px-1 pt-1">
            {small.map(([label, href]) => <Link key={label} href={href} className="rounded px-2 py-1 text-[13px] text-[var(--crm-muted)] hover:bg-[#EEECE7] hover:text-[var(--crm-ink)]">{label}</Link>)}
          </div>}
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
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable);
      if ((e.key === "/" && !typing) || ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")) { e.preventDefault(); input.current?.focus(); }
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return; }
    const t = setTimeout(() => view("search", { q }).then((r) => { setRes(r); setHi(0); }).catch(() => {}), 180);
    return () => clearTimeout(t);
  }, [q]);
  const go = (href: string) => { setOpen(false); setQ(""); router.push(href); };
  const color: Record<string, string> = { Client: "#1D4380", Request: KIND.request.color, Quote: KIND.quote.color, Job: KIND.job.color, Invoice: KIND.invoice.color };
  return (
    <div className="relative w-[46vw] max-w-[320px] sm:w-[320px]">
      <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--crm-muted)]" />
      <input ref={input} value={q} onChange={(e) => { setQ(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => { if (e.key === "ArrowDown") setHi((h) => Math.min(h + 1, res.length - 1)); if (e.key === "ArrowUp") setHi((h) => Math.max(h - 1, 0)); if (e.key === "Enter" && res[hi]) go(res[hi].href); if (e.key === "Escape") input.current?.blur(); }}
        placeholder="Press / to search" aria-label="Search" className="w-full h-10 rounded-lg border border-transparent bg-[#DCDAD5] pl-9 pr-3 text-[14px] placeholder:text-[var(--crm-muted)] focus:border-[#CFD3DA] focus:bg-white" />
      {open && res.length > 0 && (
        <div className="absolute right-0 z-50 mt-1 max-h-[60vh] w-[min(420px,90vw)] overflow-y-auto rounded-xl border border-slate-200 bg-white py-1 shadow-xl">
          {res.map((r, i) => (
            <button key={r.href} onMouseDown={() => go(r.href)} className={`flex w-full items-center gap-3 px-3.5 py-2 text-left ${i === hi ? "bg-slate-50" : ""}`}>
              <span className="w-16 shrink-0 text-[11px] font-bold uppercase" style={{ color: color[r.kind] || "#64748B" }}>{r.kind}</span>
              <span className="min-w-0"><span className="block truncate text-[14px] font-semibold text-[var(--crm-ink)]">{r.label}</span><span className="block truncate text-[12px] text-[var(--crm-muted)]">{r.sub}</span></span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
