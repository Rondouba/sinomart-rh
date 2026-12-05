"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Languages, Loader2 } from "lucide-react";
import { LOCALES, LOCALE_LABELS, type Locale } from "@/i18n/config";
import { setLocale } from "@/server/controllers/auth";

/** Changement de langue sans rechargement complet : le serveur renvoie la page déjà traduite. */
export function LanguageSwitcher({ className }: { className?: string }) {
  const locale = useLocale() as Locale;
  const t = useTranslations("common");
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <label className={`relative inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-sm text-muted hover:bg-surface-2 hover:text-fg ${className ?? ""}`}>
      {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Languages className="h-4 w-4" aria-hidden />}
      <span className="sr-only">{t("language")}</span>
      <select
        value={locale}
        disabled={pending}
        onChange={(e) => {
          const next = e.target.value;
          start(async () => { await setLocale(next); router.refresh(); });
        }}
        className="cursor-pointer appearance-none bg-transparent pe-1 font-medium text-fg outline-none"
        aria-label={t("language")}
      >
        {LOCALES.map((l) => <option key={l} value={l} className="bg-surface text-fg">{LOCALE_LABELS[l]}</option>)}
      </select>
    </label>
  );
}
