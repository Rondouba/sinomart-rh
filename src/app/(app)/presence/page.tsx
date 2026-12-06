import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MessagesSquare, UserCheck, UserX, Users } from "lucide-react";
import { requireManagerPage } from "@/server/auth/rbac";
import { listPresence } from "@/server/services/presence";
import { isOnline } from "@/lib/presence";
import { fmtDateTime } from "@/lib/utils";
import { Card } from "@/components/ui/card";
import { PageHeader, Stat, Tabs } from "@/components/ui/misc";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { PresenceLabel } from "@/components/app/presence";
import { AutoRefresh } from "@/components/app/auto-refresh";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("presence") };
}

const FILTERS = ["all", "online", "offline", "away"] as const;

/** Qui est connecté, qui s'est déclaré absent, en réunion ou en déplacement, et la dernière connexion de chacun. */
export default async function PresencePage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const user = await requireManagerPage();
  const t = await getTranslations();
  const sp = await searchParams;
  const show = (FILTERS as readonly string[]).includes(sp.show ?? "") ? sp.show! : "all";
  const rows = await listPresence(user);
  const now = Date.now();
  const online = rows.filter((r) => isOnline(r.lastSeenAt, now));
  const away = rows.filter((r) => r.status !== "AVAILABLE");
  const shown = (show === "online" ? online : show === "offline" ? rows.filter((r) => !isOnline(r.lastSeenAt, now)) : show === "away" ? away : rows)
    .sort((a, b) => Number(isOnline(b.lastSeenAt, now)) - Number(isOnline(a.lastSeenAt, now)) || (b.lastSeenAt?.getTime() ?? 0) - (a.lastSeenAt?.getTime() ?? 0));
  return (
    <>
      <AutoRefresh />
      <PageHeader title={t("nav.presence")} description={t("presence.pageHint")} />
      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label={t("presence.accounts")} value={rows.length} icon={Users} href="/presence" />
        <Stat label={t("presence.onlineNow")} value={online.length} icon={UserCheck} tone="success" href="/presence?show=online" />
        <Stat label={t("presence.offlineNow")} value={rows.length - online.length} icon={UserX} tone="info" href="/presence?show=offline" />
        <Stat label={t("presence.declaredAway")} value={away.length} icon={UserX} tone="warning" href="/presence?show=away" />
      </div>
      <Card className="mt-6">
        <div className="px-4 pt-2">
          <Tabs label={t("common.tabs")} active={show} items={FILTERS.map((k) => ({
            key: k, label: t(`presence.filter.${k}`), href: k === "all" ? "/presence" : `/presence?show=${k}`,
            count: k === "online" ? online.length : k === "away" ? away.length : undefined,
          }))} />
        </div>
        <Table label={t("nav.presence")}>
          <thead><tr><Th>{t("common.user")}</Th><Th>{t("common.team")}</Th><Th>{t("presence.state")}</Th><Th>{t("settings.lastLogin")}</Th><Th /></tr></thead>
          <tbody>
            {shown.map((r) => (
              <Tr key={r.id}>
                <Td><span className="font-medium">{r.name}</span><span className="block text-xs text-muted">{t(`roles.${r.role}`)}{r.matricule ? ` · ${r.matricule}` : ""}</span></Td>
                <Td>{r.team ?? <span className="text-muted">—</span>}</Td>
                <Td>
                  <PresenceLabel lastSeenAt={r.lastSeenAt} status={r.status} note={r.note} />
                  {r.status !== "AVAILABLE" && r.statusAt && <span className="block text-[11px] text-muted">{t("presence.since", { at: fmtDateTime(r.statusAt) })}</span>}
                </Td>
                <Td className="tabular text-muted">{r.lastLoginAt ? fmtDateTime(r.lastLoginAt) : <Badge tone="neutral">{t("presence.neverLogged")}</Badge>}</Td>
                <Td className="text-end">{r.id !== user.id && (
                  <Link href={`/messages?to=${r.id}`} className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-2 text-sm font-medium text-primary hover:bg-surface-2">
                    <MessagesSquare className="h-4 w-4" />{t("messages.writeTo")}
                  </Link>
                )}</Td>
              </Tr>
            ))}
          </tbody>
        </Table>
        {shown.length === 0 && <p className="px-4 py-8 text-center text-sm text-muted">{t("presence.nobody")}</p>}
      </Card>
    </>
  );
}
