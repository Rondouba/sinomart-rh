import { getTranslations } from "next-intl/server";
import { requireUser } from "@/server/auth/rbac";
import { ChangePasswordForm } from "@/components/app/change-password-form";
import { Alert } from "@/components/ui/misc";

export async function generateMetadata() {
  const t = await getTranslations("auth");
  return { title: t("changeTitle") };
}
export default async function ChangePasswordPage() {
  const user = await requireUser({ allowMustChange: true });
  const t = await getTranslations("auth");
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t("changeTitle")}</h1>
      <p className="mt-2 text-sm text-muted">{t("changeSubtitle", { name: user.displayName })}</p>
      {user.mustChangePassword && <div className="mt-6"><Alert tone="info">{t("firstLoginNotice")}</Alert></div>}
      <ChangePasswordForm />
    </>
  );
}
