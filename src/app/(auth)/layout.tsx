import { getTranslations } from "next-intl/server";
import { Brand } from "@/components/app/brand";
import { LanguageSwitcher } from "@/components/app/language-switcher";
import { ThemeToggle } from "@/components/app/theme-toggle";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  const t = await getTranslations("auth");
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="hidden flex-col justify-between bg-[#002454] px-12 py-10 text-white lg:flex dark:bg-[#121417] dark:border-e dark:border-border">
        <Brand variant="full" onDark priority className="-ms-2" />
        <div className="max-w-md">
          <h2 className="text-[28px] font-semibold leading-tight">{t("heroTitle")}</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-white/75">{t("heroText")}</p>
          <dl className="mt-10 grid gap-5 border-t border-white/15 pt-8 text-sm">
            {(["heroPoint1", "heroPoint2", "heroPoint3"] as const).map((k, i) => (
              <div key={k} className="flex gap-4">
                <dt className="w-6 shrink-0 font-semibold tabular text-[#5aa6ff]">0{i + 1}</dt>
                <dd className="text-white/85">{t(k)}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className="text-xs text-white/50">© Sinomart · N&apos;Djamena</p>
      </aside>
      <main className="flex flex-col bg-surface">
        <div className="flex items-center justify-between gap-2 p-4 sm:p-6">
          <div className="lg:invisible"><Brand priority /></div>
          <div className="flex items-center gap-1"><LanguageSwitcher /><ThemeToggle /></div>
        </div>
        <div className="flex flex-1 items-center justify-center px-4 pb-16 sm:px-6">
          <div className="w-full max-w-[380px]">{children}</div>
        </div>
      </main>
    </div>
  );
}
