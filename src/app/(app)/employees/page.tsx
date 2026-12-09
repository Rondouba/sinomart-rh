import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { Search, Upload, UserPlus, Users } from "lucide-react";
import { isAdmin, requireManagerPage } from "@/server/auth/rbac";
import { listEmployees } from "@/server/services/employees";
import { listPositions, listTeams } from "@/server/services/teams";
import { FilterForm } from "@/components/ui/filter-form";
import { Card } from "@/components/ui/card";
import { PageHeader, Empty, Avatar } from "@/components/ui/misc";
import { Input, Select } from "@/components/ui/field";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Table, Th, Td, Tr } from "@/components/ui/table";
import { positionLabel, statusTone } from "@/components/app/labels";
import { initials } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("employees") };
}

type SP = Promise<{ q?: string; position?: string; team?: string; status?: string }>;

export default async function EmployeesPage({ searchParams }: { searchParams: SP }) {
  const user = await requireManagerPage();
  const sp = await searchParams;
  const t = await getTranslations();
  const admin = isAdmin(user.role);
  const [rows, positions, teams] = await Promise.all([
    listEmployees(user, { q: sp.q?.slice(0, 80), positionId: Number(sp.position) || undefined, teamId: sp.team && /^[0-9a-f-]{36}$/.test(sp.team) ? sp.team : undefined, status: sp.status }),
    listPositions(),
    admin ? listTeams() : Promise.resolve([]),
  ]);
  const pos = (c: string | null, n: string | null) => positionLabel(t, t.has, c, n);
  return (
    <>
      <PageHeader title={t("nav.employees")} description={t("employees.subtitle", { n: rows.length })}
        actions={admin && <>
          <LinkButton href="/employees/import" variant="secondary"><Upload className="h-4 w-4" />{t("employees.import")}</LinkButton>
          <LinkButton href="/employees/new"><UserPlus className="h-4 w-4" />{t("employees.new")}</LinkButton>
        </>} />
      <Card>
        <FilterForm className="flex flex-wrap items-end gap-3 border-b border-border p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
            <Input name="q" defaultValue={sp.q} placeholder={t("employees.searchPlaceholder")} className="ps-9" aria-label={t("common.search")} />
          </div>
          <Select name="position" defaultValue={sp.position ?? ""} className="w-auto min-w-[150px]" aria-label={t("common.position")}>
            <option value="">{t("employees.allPositions")}</option>
            {positions.map((p) => <option key={p.id} value={p.id}>{pos(p.code, p.name)}</option>)}
          </Select>
          {admin && (
            <Select name="team" defaultValue={sp.team ?? ""} className="w-auto min-w-[150px]" aria-label={t("common.team")}>
              <option value="">{t("employees.allTeams")}</option>
              {teams.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
            </Select>
          )}
          <Select name="status" defaultValue={sp.status ?? ""} className="w-auto min-w-[140px]" aria-label={t("common.status")}>
            <option value="">{t("employees.currentStaff")}</option>
            <option value="ACTIVE">{t("employeeStatus.ACTIVE")}</option>
            <option value="SUSPENDED">{t("employeeStatus.SUSPENDED")}</option>
            <option value="LEFT">{t("employeeStatus.LEFT")}</option>
          </Select>
        </FilterForm>
        {rows.length === 0 ? <Empty icon={Users} title={t("employees.empty")} description={t("employees.emptyHint")} /> : (
          <Table>
            <thead><tr>
              <Th>{t("common.employee")}</Th><Th>{t("employees.matricule")}</Th><Th>{t("common.position")}</Th>
              <Th>{t("common.team")}</Th><Th>{t("common.role")}</Th><Th>{t("common.status")}</Th>
            </tr></thead>
            <tbody>
              {rows.map((e) => (
                <Tr key={e.id}>
                  <Td>
                    <Link href={`/employees/${e.id}`} className="flex items-center gap-3 font-medium hover:text-primary">
                      <Avatar text={initials(e.firstName, e.lastName)} src={e.hasPhoto ? `/api/employees/${e.id}/photo` : null} />
                      <span className="min-w-0">
                        <span className="block truncate">{e.firstName} {e.lastName}</span>
                        <span className="block truncate text-xs font-normal text-muted tabular">{e.phone ?? ""}</span>
                      </span>
                    </Link>
                  </Td>
                  <Td className="tabular text-muted">{e.matricule}</Td>
                  <Td>{pos(e.positionCode, e.positionName)}</Td>
                  <Td>{e.teamName ?? <span className="text-muted">—</span>}</Td>
                  <Td>{e.role === "LEADER" ? <Badge tone="primary">{t("employeeRole.LEADER")}</Badge> : <span className="text-muted">{t("employeeRole.MEMBER")}</span>}</Td>
                  <Td><Badge tone={statusTone[e.status]}>{t(`employeeStatus.${e.status}`)}</Badge>{e.isDemo && <Badge className="ms-1.5">{t("common.demo")}</Badge>}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
