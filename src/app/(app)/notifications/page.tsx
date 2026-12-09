import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { Bell, CheckCheck } from "lucide-react";
import { db, schema } from "@/server/db";
import { isAdmin, requireUser } from "@/server/auth/rbac";
import { markNotificationsRead } from "@/server/controllers/notifications";
import { Card } from "@/components/ui/card";
import { Empty, PageHeader, Tabs, Alert } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { NOTIFICATION_GROUPS, isNotificationGroup } from "@/lib/notification-groups";
import { fmtDateTime } from "@/lib/utils";
import { NotificationRow } from "./notification-row";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("notifications") };
}

const EMAIL_TONE: Record<string, "success" | "danger" | "warning" | "neutral"> = { SENT: "success", FAILED: "danger", NOT_CONFIGURED: "warning", NO_ADDRESS: "neutral" };

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<{ tab?: string; group?: string }> }) {
  const user = await requireUser();
  const t = await getTranslations();
  const sp = await searchParams;
  const admin = isAdmin(user.role);
  const tab = sp.tab === "unread" || (sp.tab === "emails" && admin) ? sp.tab : "all";
  const group = isNotificationGroup(sp.group) ? sp.group : null;

  const tabs = [
    { key: "all", label: t("notifications.all"), href: "/notifications" },
    { key: "unread", label: t("notifications.unread"), href: "/notifications?tab=unread" },
    ...(admin ? [{ key: "emails", label: t("notifications.emails"), href: "/notifications?tab=emails" }] : []),
  ];

  if (tab === "emails") {
    const rows = await db.select().from(schema.emailLog).orderBy(desc(schema.emailLog.createdAt)).limit(200);
    const notConfigured = rows.some((r) => r.status === "NOT_CONFIGURED");
    return (
      <>
        <PageHeader title={t("nav.notifications")} description={t("notifications.emailsHint")} />
        {notConfigured && <div className="mb-4"><Alert tone="warning" title={t("notifications.mailNotConfigured")}>{t("notifications.mailNotConfiguredHint")}</Alert></div>}
        <Card>
          <div className="px-3 pt-1"><Tabs label={t("common.tabs")} active={tab} items={tabs} /></div>
          {rows.length === 0 ? <Empty icon={Bell} title={t("notifications.noEmails")} /> : (
            <Table>
              <thead><tr><Th>{t("common.date")}</Th><Th>{t("notifications.recipient")}</Th><Th>{t("notifications.subject")}</Th><Th>{t("common.status")}</Th></tr></thead>
              <tbody>{rows.map((r) => (
                <Tr key={r.id}>
                  <Td className="tabular whitespace-nowrap text-sm">{fmtDateTime(r.createdAt)}</Td>
                  <Td className="text-sm">{r.recipient}</Td>
                  <Td className="text-sm">{r.subject}{r.error && <span className="block max-w-[320px] truncate text-xs text-danger" title={r.error}>{r.error}</span>}</Td>
                  <Td><Badge tone={EMAIL_TONE[r.status] ?? "neutral"}>{t(`notifications.emailStatus.${r.status}`)}</Badge></Td>
                </Tr>
              ))}</tbody>
            </Table>
          )}
        </Card>
      </>
    );
  }

  const n = schema.notifications;
  const conds = [eq(n.userId, user.id)];
  if (tab === "unread") conds.push(isNull(n.readAt));
  if (group) conds.push(inArray(n.kind, [...NOTIFICATION_GROUPS[group]]));
  const rows = await db.select().from(n).where(and(...conds)).orderBy(desc(n.createdAt)).limit(200);
  const unreadCount = rows.filter((r) => !r.readAt).length;
  const text = (kind: string, params: unknown) => (t.has(`notif.${kind}`) ? t(`notif.${kind}`, params as Record<string, string>) : kind);
  const groupHref = (g: string | null) => `/notifications?${new URLSearchParams({ ...(tab !== "all" ? { tab } : {}), ...(g ? { group: g } : {}) })}`;

  return (
    <>
      <PageHeader title={t("nav.notifications")} description={t("notifications.subtitle")}
        actions={unreadCount > 0 ? (
          <form action={async () => { "use server"; await markNotificationsRead(); }}>
            <Button type="submit" variant="secondary"><CheckCheck className="h-4 w-4" />{t("common.markAllRead")}</Button>
          </form>
        ) : undefined} />
      <Card>
        <div className="px-3 pt-1"><Tabs label={t("common.tabs")} active={tab} items={tabs} /></div>
        <nav className="flex flex-wrap gap-1.5 border-b border-border px-4 py-3" aria-label={t("notifications.filter")}>
          {[null, ...Object.keys(NOTIFICATION_GROUPS)].map((g) => (
            <a key={g ?? "all"} href={groupHref(g)} aria-current={group === g ? "true" : undefined}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${group === g ? "border-primary bg-primary-soft text-primary-soft-fg" : "border-border text-muted hover:bg-surface-2"}`}>
              {g ? t(`notifications.group.${g}`) : t("common.all")}
            </a>
          ))}
        </nav>
        {rows.length === 0 ? <Empty icon={Bell} title={t("common.noNotifications")} /> : (
          <ul className="divide-y divide-border">
            {rows.map((r) => <NotificationRow key={r.id} id={r.id} text={text(r.kind, r.params)} date={fmtDateTime(r.createdAt)} link={r.link} read={Boolean(r.readAt)} />)}
          </ul>
        )}
      </Card>
    </>
  );
}
