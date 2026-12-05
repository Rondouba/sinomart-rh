import { and, count, eq, isNull } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db, schema } from "@/server/db";
import { isAdmin, requireUser } from "@/server/auth/rbac";
import { AppShell, type NavItem } from "@/components/app/app-shell";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const t = await getTranslations();
  const admin = isAdmin(user.role);
  const [[{ pending }], [{ unread }]] = await Promise.all([
    admin ? db.select({ pending: count() }).from(schema.requests).where(eq(schema.requests.status, "PENDING")) : Promise.resolve([{ pending: 0 }]),
    db.select({ unread: count() }).from(schema.notifications).where(and(eq(schema.notifications.userId, user.id), isNull(schema.notifications.readAt))),
  ]);
  const nav: NavItem[] = [
    { href: "/dashboard", label: t("nav.dashboard"), icon: "dashboard" },
    { href: "/employees", label: t("nav.employees"), icon: "employees" },
    ...(admin ? [{ href: "/teams", label: t("nav.teams"), icon: "teams" } as NavItem] : []),
    { href: "/planning", label: t("nav.planning"), icon: "planning" },
    { href: "/requests", label: t("nav.requests"), icon: "requests" },
    ...(admin ? [
      { href: "/approvals", label: t("nav.approvals"), icon: "approvals", badge: pending } as NavItem,
      { href: "/reports", label: t("nav.reports"), icon: "reports" } as NavItem,
      { href: "/settings", label: t("nav.settings"), icon: "settings" } as NavItem,
      { href: "/audit", label: t("nav.audit"), icon: "audit" } as NavItem,
    ] : []),
  ];
  return (
    <AppShell nav={nav} user={{ name: user.displayName, email: user.email, role: t(`roles.${user.role}`) }} unread={unread}>
      {children}
    </AppShell>
  );
}
