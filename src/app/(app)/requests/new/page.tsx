import { getTranslations } from "next-intl/server";
import { isAdmin, requireUser } from "@/server/auth/rbac";
import { listEmployees } from "@/server/services/employees";
import { getSettings } from "@/server/services/settings";
import { todayNdjamena } from "@/server/services/rules";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { RequestForm } from "./request-form";

export async function generateMetadata() {
  return { title: (await getTranslations("requests"))("new") };
}
export default async function NewRequestPage({ searchParams }: { searchParams: Promise<{ employee?: string }> }) {
  const user = await requireUser();
  const t = await getTranslations();
  const sp = await searchParams;
  const [employees, settings] = await Promise.all([listEmployees(user, {}), getSettings()]);
  const list = employees.filter((e) => e.status !== "LEFT").map((e) => ({ id: e.id, label: `${e.lastName} ${e.firstName} · ${e.matricule}`, self: e.id === user.employeeId }));
  if (user.employeeId && !list.some((e) => e.id === user.employeeId)) list.unshift({ id: user.employeeId, label: user.displayName, self: true });
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={t("requests.new")} description={t("requests.newHint")} />
      <Card><CardBody>
        <RequestForm employees={list} defaultEmployee={sp.employee} today={todayNdjamena()} regularizationHours={settings.regularizationHours} familyCap={settings.familyEventCapDays} admin={isAdmin(user.role)} />
      </CardBody></Card>
    </div>
  );
}
