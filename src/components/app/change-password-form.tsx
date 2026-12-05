"use client";
import { useTranslations } from "next-intl";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input } from "@/components/ui/field";
import { changePassword } from "@/server/controllers/auth";

export function ChangePasswordForm() {
  const t = useTranslations("auth");
  return (
    <ActionForm action={changePassword} className="mt-6 flex flex-col gap-5" resetOnSuccess>
      <FormField name="current" label={t("currentPassword")} required>
        <Input id="current" name="current" type="password" autoComplete="current-password" required />
      </FormField>
      <FormField name="next" label={t("newPassword")} hint={t("passwordRules")} required>
        <Input id="next" name="next" type="password" autoComplete="new-password" minLength={10} required />
      </FormField>
      <FormField name="confirm" label={t("confirmPassword")} required>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
      </FormField>
      <SubmitButton size="lg" className="w-full">{t("changeSubmit")}</SubmitButton>
    </ActionForm>
  );
}
