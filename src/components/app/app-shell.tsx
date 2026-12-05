"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  LayoutDashboard, Users, Network, CalendarDays, FileText, CheckSquare, BarChart3, Settings, ScrollText, Menu, X, LogOut, UserRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Brand } from "./brand";
import { LanguageSwitcher } from "./language-switcher";
import { ThemeToggle } from "./theme-toggle";
import { NotificationBell } from "./notification-bell";
import { logout } from "@/server/controllers/auth";

const ICONS = { dashboard: LayoutDashboard, employees: Users, teams: Network, planning: CalendarDays, requests: FileText, approvals: CheckSquare, reports: BarChart3, settings: Settings, audit: ScrollText };
export type NavItem = { href: string; label: string; icon: keyof typeof ICONS; badge?: number };

export function AppShell({ nav, user, unread, children }: {
  nav: NavItem[]; user: { name: string; email: string; role: string }; unread: number; children: React.ReactNode;
}) {
  const pathname = usePathname();
  const t = useTranslations("common");
  const [open, setOpen] = useState(false);
  // Lien cliqué en attente de la réponse du serveur : il est surligné tout de suite
  // et une fine barre de progression s'affiche, pour que le clic se voie sans délai.
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  useEffect(() => { setOpen(false); setPendingHref(null); }, [pathname]);
  const current = pendingHref ?? pathname;
  const onNav = (href: string) => (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    if (href !== pathname) setPendingHref(href);
    setOpen(false);
  };

  const sidebar = (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center justify-between border-b border-border px-5">
        <Link href="/dashboard" onClick={onNav("/dashboard")} aria-label="Sinomart RH"><Brand priority /></Link>
        <button type="button" className="rounded-md p-1.5 text-nav-fg hover:bg-nav-active lg:hidden" onClick={() => setOpen(false)} aria-label={t("close")}><X className="h-5 w-5" /></button>
      </div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3" aria-label={t("mainNav")}>
        {nav.map((item) => {
          const Icon = ICONS[item.icon];
          const active = current === item.href || current.startsWith(item.href + "/");
          return (
            <Link key={item.href} href={item.href} prefetch onClick={onNav(item.href)} aria-current={active ? "page" : undefined}
              className={cn("relative flex items-center gap-3 rounded-md px-3 py-2 text-sm font-medium",
                active ? "bg-nav-active text-nav-active-fg" : "text-nav-fg hover:bg-nav-active hover:text-fg")}>
              {active && <span className="absolute inset-y-1.5 start-0 w-[3px] rounded-e bg-primary" aria-hidden />}
              <Icon className={cn("h-[18px] w-[18px]", active ? "text-primary" : "text-nav-fg/80")} aria-hidden />
              <span className="flex-1">{item.label}</span>
              {!!item.badge && <span className="rounded bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-fg tabular">{item.badge}</span>}
            </Link>
          );
        })}
      </nav>
      <div className="border-t border-border p-3">
        <Link href="/profile" prefetch onClick={onNav("/profile")} className="flex items-center gap-3 rounded-md px-2 py-2 hover:bg-nav-active">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-surface-2 text-nav-fg"><UserRound className="h-4 w-4" aria-hidden /></span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-fg">{user.name}</span>
            <span className="block truncate text-xs text-nav-fg">{user.role}</span>
          </span>
        </Link>
        <form action={logout}>
          <button type="submit" className="mt-1 flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-nav-fg hover:bg-nav-active hover:text-fg">
            <LogOut className="h-4 w-4 rtl:rotate-180" aria-hidden />{t("logout")}
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <div className="min-h-dvh lg:ps-64">
      {pendingHref && <div className="nav-progress no-print" role="progressbar" aria-label={t("loading")} />}
      <aside className="fixed inset-y-0 start-0 z-30 hidden w-64 border-e border-border bg-nav lg:block no-print">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden no-print" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 start-0 w-72 max-w-[85%] border-e border-border bg-nav">{sidebar}</aside>
        </div>
      )}
      <header className="sticky top-0 z-20 flex h-16 items-center gap-2 border-b border-border bg-surface px-3 sm:px-6 no-print">
        <button type="button" className="rounded-lg p-2 text-muted hover:bg-surface-2 lg:hidden" onClick={() => setOpen(true)} aria-label={t("openMenu")}>
          <Menu className="h-5 w-5" />
        </button>
        <Link href="/dashboard" onClick={onNav("/dashboard")} className="lg:hidden" aria-label="Sinomart RH"><Brand variant="mark" priority /></Link>
        <div className="ms-auto flex items-center gap-1">
          <LanguageSwitcher />
          <ThemeToggle />
          <NotificationBell initialUnread={unread} />
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1400px] px-3 py-6 sm:px-6 lg:px-8 print-full">{children}</main>
    </div>
  );
}
