import { getTranslations } from "next-intl/server";
import { requireUser } from "@/server/auth/rbac";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { ChangePasswordForm } from "@/components/app/change-password-form";
import { LanguageSwitcher } from "@/components/app/language-switcher";
import { ThemeToggle } from "@/components/app/theme-toggle";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("profile") };
}
export default async function ProfilePage() {
  const user = await requireUser();
  const t = await getTranslations();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t("nav.profile")} />
      <Card>
        <CardBody className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-lg font-semibold">{user.displayName}</p>
            <p className="text-sm text-muted">{user.email}</p>
            <Badge tone="primary" className="mt-2">{t(`roles.${user.role}`)}</Badge>
          </div>
          {user.employeeId && <LinkButton href={`/employees/${user.employeeId}`} variant="secondary">{t("profile.myFile")}</LinkButton>}
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t("profile.preferences")} description={t("profile.preferencesHint")} />
        <CardBody className="flex flex-wrap items-center gap-6">
          <div className="flex items-center gap-2 text-sm"><span className="text-muted">{t("common.language")}</span><LanguageSwitcher className="border border-border" /></div>
          <div className="flex items-center gap-2 text-sm"><span className="text-muted">{t("common.theme")}</span><ThemeToggle /></div>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title={t("auth.changeTitle")} description={t("auth.passwordRules")} />
        <CardBody className="max-w-md"><ChangePasswordForm /></CardBody>
      </Card>
    </div>
  );
}
