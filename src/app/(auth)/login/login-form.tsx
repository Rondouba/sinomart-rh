"use client";
import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Eye, EyeOff, LogIn } from "lucide-react";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input } from "@/components/ui/field";
import { login } from "@/server/controllers/auth";

export function LoginForm() {
  const t = useTranslations("auth");
  const [show, setShow] = useState(false);
  return (
    <ActionForm action={login} className="mt-8 flex flex-col gap-5" silent>
      <FormField name="email" label={t("identifier")} required>
        <Input id="email" name="email" type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} required autoFocus placeholder={t("identifierPlaceholder")} />
      </FormField>
      <FormField name="password" label={t("password")} required>
        <div className="relative">
          <Input id="password" name="password" type={show ? "text" : "password"} autoComplete="current-password" required className="pe-10" />
          <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? t("hidePassword") : t("showPassword")} aria-pressed={show}
            className="absolute inset-y-0 end-0 grid w-10 place-items-center text-muted hover:text-fg">
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        </div>
      </FormField>
      <div className="flex justify-end -mt-2">
        <Link href="/forgot-password" className="text-sm font-medium text-primary hover:underline">{t("forgot")}</Link>
      </div>
      <SubmitButton size="lg" className="w-full"><LogIn className="h-4 w-4 rtl:rotate-180" aria-hidden />{t("signIn")}</SubmitButton>
      <p className="text-center text-xs text-muted">{t("noSignup")}</p>
    </ActionForm>
  );
}
