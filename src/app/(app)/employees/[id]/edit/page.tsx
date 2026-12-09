import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/server/auth/rbac";
import { getEmployee } from "@/server/services/employees";
import { listPositions, listTeams } from "@/server/services/teams";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { EmployeeForm } from "@/components/app/employee-form";
import { positionLabel } from "@/components/app/labels";

export default async function EditEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  await requireAdminPage();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await getTranslations();
  const [row, positions, teams] = await Promise.all([getEmployee(id), listPositions(), listTeams()]);
  if (!row || row.e.status === "LEFT") notFound();
  const e = row.e;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("employees.edit", { name: `${e.firstName} ${e.lastName}` })} />
      <Card><CardBody>
        <EmployeeForm positions={positions.filter((p) => p.isActive || p.id === e.positionId).map((p) => ({ id: p.id, code: p.code, label: positionLabel(t, t.has, p.code, p.name) }))}
          teams={teams.map((x) => ({ id: x.id, name: x.name, positionId: x.positionId }))}
          defaults={{ ...e, hasPhoto: row.hasPhoto }} />
      </CardBody></Card>
    </div>
  );
}
