import { and, count, eq, isNull } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { db, schema } from "@/server/db";
import { isAdmin, requireUser } from "@/server/auth/rbac";
import { AppShell, type NavItem } from "@/components/app/app-shell";
import { unreadConversations } from "@/server/services/messaging";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const t = await getTranslations();
  const admin = isAdmin(user.role);
  const employee = user.role === "EMPLOYE";
  const [[{ pending }], [{ unread }], unreadMessages] = await Promise.all([
    admin ? db.select({ pending: count() }).from(schema.requests).where(eq(schema.requests.status, "PENDING")) : Promise.resolve([{ pending: 0 }]),
    db.select({ unread: count() }).from(schema.notifications).where(and(eq(schema.notifications.userId, user.id), isNull(schema.notifications.readAt))),
    unreadConversations(user.id),
  ]);
  // Menu selon le rôle : un employé voit son espace, ses demandes et la messagerie.
  const nav: NavItem[] = [
    { href: "/dashboard", label: employee ? t("nav.mySpace") : t("nav.dashboard"), icon: "dashboard" },
    ...(!employee ? [{ href: "/employees", label: t("nav.employees"), icon: "employees" } as NavItem] : []),
    ...(admin ? [{ href: "/teams", label: t("nav.teams"), icon: "teams" } as NavItem] : []),
    ...(!employee ? [{ href: "/planning", label: t("nav.planning"), icon: "planning" } as NavItem] : []),
    { href: "/requests", label: employee ? t("nav.myRequests") : t("nav.requests"), icon: "requests" },
    { href: "/overtime", label: employee ? t("nav.myOvertime") : t("nav.overtime"), icon: "overtime" },
    { href: "/messages", label: t("nav.messages"), icon: "messages", badge: unreadMessages },
    { href: "/notifications", label: t("nav.notifications"), icon: "notifications", badge: unread },
    ...(!employee ? [{ href: "/presence", label: t("nav.presence"), icon: "presence" } as NavItem] : []),
    ...(admin ? [
      { href: "/approvals", label: t("nav.approvals"), icon: "approvals", badge: pending } as NavItem,
      { href: "/reports", label: t("nav.reports"), icon: "reports" } as NavItem,
      { href: "/settings", label: t("nav.settings"), icon: "settings" } as NavItem,
      { href: "/audit", label: t("nav.audit"), icon: "audit" } as NavItem,
    ] : []),
  ];
  return (
    <AppShell nav={nav} user={{ name: user.displayName, email: user.email, role: t(`roles.${user.role}`) }} unread={unread}
      status={{ value: user.presenceStatus, note: user.presenceNote, canNotifyLeader: Boolean(user.employeeId) }}>
      {children}
    </AppShell>
  );
}
