"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft, MailCheck } from "lucide-react";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { forgotPassword } from "@/server/controllers/auth";

export function ForgotForm() {
  const t = useTranslations("auth");
  const [done, setDone] = useState(false);
  return (
    <div className="mt-8 flex flex-col gap-5">
      {done ? (
        <Alert tone="success" title={t("forgotDoneTitle")}><span className="flex gap-2"><MailCheck className="h-4 w-4 shrink-0" />{t("forgotDoneText")}</span></Alert>
      ) : (
        <ActionForm action={forgotPassword} onSuccess={() => setDone(true)} className="flex flex-col gap-5" silent>
          <FormField name="email" label={t("email")} required>
            <Input id="email" name="email" type="email" autoComplete="username" required autoFocus />
          </FormField>
          <SubmitButton size="lg" className="w-full">{t("forgotSubmit")}</SubmitButton>
        </ActionForm>
      )}
      <Link href="/login" className="inline-flex items-center justify-center gap-1.5 text-sm font-medium text-primary hover:underline">
        <ArrowLeft className="h-4 w-4 rtl:rotate-180" aria-hidden />{t("backToLogin")}
      </Link>
    </div>
  );
}
