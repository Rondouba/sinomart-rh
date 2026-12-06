import { and, asc, eq, ne, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { Network } from "lucide-react";
import { db, schema } from "@/server/db";
import { requireAdminPage } from "@/server/auth/rbac";
import { leaderCandidates, listPositions, listTeams } from "@/server/services/teams";
import { todayNdjamena } from "@/server/services/rules";
import { Card } from "@/components/ui/card";
import { Empty, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { positionLabel } from "@/components/app/labels";
import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { TeamCreateDialog, TeamRowActions } from "./team-dialogs";
import { fmtDate } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("teams") };
}

export default async function TeamsPage() {
  await requireAdminPage();
  const t = await getTranslations();
  const [teams, positions, candidates, members] = await Promise.all([
    listTeams({ includeInactive: true }), listPositions(), leaderCandidates(),
    db.select({ id: schema.employees.id, teamId: schema.employees.teamId, name: sql<string>`${schema.employees.firstName} || ' ' || ${schema.employees.lastName}` })
      .from(schema.employees).where(and(ne(schema.employees.status, "LEFT"))).orderBy(asc(schema.employees.lastName)),
  ]);
  const today = todayNdjamena();
  const pos = (c: string, n: string) => positionLabel(t, t.has, c, n);
  void eq;
  return (
    <>
      <PageHeader title={t("nav.teams")} description={t("teams.subtitle")}
        actions={<div className="flex flex-wrap gap-2"><Link href="/teams/hierarchy" className={buttonClass("secondary")}>{t("teams.hierarchyLink")}</Link><TeamCreateDialog positions={positions.filter((p) => p.isActive).map((p) => ({ id: p.id, label: pos(p.code, p.name) }))} /></div>} />
      <Card>
        {teams.length === 0 ? <Empty icon={Network} title={t("teams.empty")} /> : (
          <Table>
            <thead><tr><Th>{t("common.team")}</Th><Th>{t("common.position")}</Th><Th>{t("teams.leader")}</Th><Th>{t("teams.members")}</Th><Th>{t("teams.deputy")}</Th><Th /></tr></thead>
            <tbody>{teams.map((tm) => {
              const deputyActive = tm.deputyId && tm.deputyFrom && tm.deputyTo && tm.deputyFrom <= today && tm.deputyTo >= today;
              return (
                <Tr key={tm.id} className={tm.isActive ? "" : "opacity-60"}>
                  <Td className="font-medium">{tm.name}{!tm.isActive && <Badge className="ms-2">{t("common.inactive")}</Badge>}</Td>
                  <Td>{pos(tm.positionCode, tm.positionName)}</Td>
                  <Td>{tm.leaderName ?? <span className="text-warning">{t("teams.noLeader")}</span>}</Td>
                  <Td className="tabular">{tm.members}</Td>
                  <Td>{tm.deputyName ? <span className="text-sm">{tm.deputyName}<span className="block text-xs text-muted tabular">{fmtDate(tm.deputyFrom)} – {fmtDate(tm.deputyTo)}{deputyActive && <Badge tone="info" className="ms-1">{t("teams.active")}</Badge>}</span></span> : <span className="text-muted">—</span>}</Td>
                  <Td className="text-end">
                    <TeamRowActions team={{ id: tm.id, name: tm.name, isActive: tm.isActive, leaderId: tm.leaderId, deputyId: tm.deputyId, deputyFrom: tm.deputyFrom, deputyTo: tm.deputyTo, members: tm.members }}
                      members={members.filter((m) => m.teamId === tm.id)} candidates={candidates.filter((c) => c.id !== tm.leaderId)} today={today} />
                  </Td>
                </Tr>
              );
            })}</tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
