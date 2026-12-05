import { getTranslations } from "next-intl/server";
import { requireAdminPage } from "@/server/auth/rbac";
import { listPositions, listTeams } from "@/server/services/teams";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { EmployeeForm } from "@/components/app/employee-form";
import { positionLabel } from "@/components/app/labels";

export async function generateMetadata() {
  return { title: (await getTranslations("employees"))("new") };
}
export default async function NewEmployeePage() {
  await requireAdminPage();
  const t = await getTranslations();
  const [positions, teams] = await Promise.all([listPositions(), listTeams()]);
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("employees.new")} description={t("employees.newHint")} />
      <Card><CardBody>
        <EmployeeForm positions={positions.filter((p) => p.isActive).map((p) => ({ id: p.id, code: p.code, label: positionLabel(t, t.has, p.code, p.name) }))}
          teams={teams.map((x) => ({ id: x.id, name: x.name, positionId: x.positionId }))} />
      </CardBody></Card>
    </div>
  );
}
