import { getTranslations } from "next-intl/server";
import { ShieldCheck, CalendarCheck2, Users } from "lucide-react";
import { Brand } from "@/components/app/brand";
import { LanguageSwitcher } from "@/components/app/language-switcher";
import { ThemeToggle } from "@/components/app/theme-toggle";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("auth");
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden overflow-hidden bg-nav p-12 text-white lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="pointer-events-none absolute -end-32 -top-32 h-96 w-96 rounded-full bg-[#1f4fd1]/25 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -start-24 h-96 w-96 rounded-full bg-[#0e6b8c]/20 blur-3xl" />
        <Brand tone="light" />
        <div className="relative max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">{t("heroTitle")}</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-nav-fg">{t("heroText")}</p>
          <ul className="mt-10 space-y-4 text-sm text-nav-fg">
            <li className="flex items-center gap-3"><Users className="h-5 w-5 text-white/80" aria-hidden />{t("heroPoint1")}</li>
            <li className="flex items-center gap-3"><CalendarCheck2 className="h-5 w-5 text-white/80" aria-hidden />{t("heroPoint2")}</li>
            <li className="flex items-center gap-3"><ShieldCheck className="h-5 w-5 text-white/80" aria-hidden />{t("heroPoint3")}</li>
          </ul>
        </div>
        <p className="relative text-xs text-nav-fg/70">© Sinomart · N&apos;Djamena</p>
      </aside>
      <main className="flex flex-col">
        <div className="flex items-center justify-between gap-2 p-4 sm:p-6">
          <div className="lg:invisible"><Brand /></div>
          <div className="flex items-center gap-1"><LanguageSwitcher /><ThemeToggle /></div>
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-16 sm:px-6">
          <div className="w-full max-w-[400px]">{children}</div>
        </div>
      </main>
    </div>
  );
}
