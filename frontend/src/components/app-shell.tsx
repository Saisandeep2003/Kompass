"use client";
import { AnimatePresence, motion } from "motion/react";
import {
  Activity,
  Building2,
  FileUp,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MessagesSquare,
  Settings,
  ShieldCheck,
  SquareKanban,
  Target,
  X,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "./logo";
import { cx } from "./ui";

export type NavCounts = { reviewDocs: number; matches: number; applications: number };

const NAV = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard, desc: "Your readiness at a glance" },
  { href: "/documents", label: "Documents", icon: FileUp, desc: "Upload & extract", count: "reviewDocs" as const },
  { href: "/profile", label: "Academic profile", icon: GraduationCap, desc: "Grades, ECTS, languages" },
  { href: "/matches", label: "Matches", icon: Target, desc: "Programs you fit", count: "matches" as const },
  { href: "/gaps", label: "Gap analysis", icon: Activity, desc: "What's missing & how to fix it" },
  { href: "/universities", label: "Universities", icon: Building2, desc: "All institutions & portals" },
  { href: "/applications", label: "Applications", icon: SquareKanban, desc: "Track deadlines & stages", count: "applications" as const },
  { href: "/assistant", label: "AI assistant", icon: MessagesSquare, desc: "Ask anything about your file" },
];
const MOBILE = ["/dashboard", "/documents", "/matches", "/gaps", "/assistant"];

export function AppShell({ user, counts, children }: { user: { name: string; email: string; role: string }; counts: NavCounts; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(href + "/");
  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

  const secondary = [
    { href: "/settings", label: "Settings", icon: Settings },
    ...(user.role === "admin" ? [{ href: "/admin", label: "Admin · Portals", icon: ShieldCheck }] : []),
  ];

  const nav = (
    <nav aria-label="Main" className="flex flex-1 flex-col gap-1">
      <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-3">Workspace</p>
      {NAV.map((item) => {
        const active = isActive(item.href);
        const count = item.count ? counts[item.count] : 0;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cx(
              "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[0.9375rem] transition-colors",
              active ? "text-ink" : "text-ink-2 hover:bg-surface-2 hover:text-ink",
            )}
          >
            {active && <motion.span layoutId="nav-active" className="absolute inset-0 rounded-xl border border-line bg-surface shadow-e1" />}
            <item.icon className={cx("relative size-[18px] shrink-0", active ? "text-primary" : "text-ink-3 group-hover:text-ink-2")} aria-hidden />
            <span className="relative flex-1 font-medium">{item.label}</span>
            {count > 0 && (
              <span className={cx("num relative rounded-full px-1.5 text-xs font-semibold", item.count === "reviewDocs" ? "bg-warn-soft text-warn-ink" : "bg-primary-soft text-primary-ink")}>{count}</span>
            )}
          </Link>
        );
      })}
      <div className="my-3 h-px bg-line" />
      {secondary.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isActive(item.href) ? "page" : undefined}
          className={cx("flex items-center gap-3 rounded-xl px-3 py-2 text-sm", isActive(item.href) ? "bg-surface text-ink shadow-e1" : "text-ink-2 hover:bg-surface-2")}
        >
          <item.icon className="size-4 text-ink-3" aria-hidden />
          {item.label}
        </Link>
      ))}
    </nav>
  );

  const userCard = (
    <div className="mt-4 flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
      <div className="grid size-9 shrink-0 place-items-center rounded-full bg-accent-soft font-semibold text-[#7a5200]">{user.name.slice(0, 1).toUpperCase()}</div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{user.name}</p>
        <p className="truncate text-xs text-ink-3">{user.email}</p>
      </div>
      <button onClick={logout} className="rounded-lg p-2 text-ink-3 hover:bg-surface-2 hover:text-ink" aria-label="Sign out" title="Sign out">
        <LogOut className="size-4" />
      </button>
    </div>
  );

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_1fr]">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:shadow-e2">
        Skip to content
      </a>
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-bg/80 px-4 py-5 backdrop-blur lg:flex">
        <div className="px-2 pb-4">
          <Logo href="/dashboard" />
        </div>
        {nav}
        {userCard}
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-40 flex items-center justify-between border-b border-line bg-bg/85 px-4 py-3 backdrop-blur lg:hidden">
        <Logo href="/dashboard" />
        <button onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-surface-2" aria-label="Open menu" aria-expanded={open}>
          <Menu className="size-5" />
        </button>
      </header>
      <AnimatePresence>
        {open && (
          <>
            <motion.div className="fixed inset-0 z-50 bg-ink/30 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)} />
            <motion.aside
              role="dialog"
              aria-label="Menu"
              className="fixed inset-y-0 right-0 z-50 flex w-[86%] max-w-xs flex-col bg-bg px-4 py-5 shadow-e3 lg:hidden"
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
            >
              <div className="flex items-center justify-between px-2 pb-4">
                <Logo href="/dashboard" />
                <button onClick={() => setOpen(false)} className="rounded-lg p-2 hover:bg-surface-2" aria-label="Close menu">
                  <X className="size-5" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto">{nav}</div>
              {userCard}
            </motion.aside>
          </>
        )}
      </AnimatePresence>

      <main id="main" className="min-w-0 px-4 pb-28 pt-6 sm:px-6 lg:px-10 lg:pb-12 lg:pt-10">
        <motion.div key={pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.28, ease: [0.2, 0.8, 0.2, 1] }} className="mx-auto max-w-6xl">
          {children}
        </motion.div>
      </main>

      {/* Mobile bottom tabs */}
      <nav aria-label="Primary" className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {NAV.filter((n) => MOBILE.includes(n.href)).map((item) => {
          const active = isActive(item.href);
          return (
            <Link key={item.href} href={item.href} aria-current={active ? "page" : undefined} className={cx("flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium", active ? "text-primary" : "text-ink-3")}>
              <item.icon className="size-5" aria-hidden />
              {item.label.split(" ")[0]}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
