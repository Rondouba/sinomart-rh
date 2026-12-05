import { getTranslations } from "next-intl/server";
import { ShieldX } from "lucide-react";
import { LinkButton } from "@/components/ui/button";

export default async function AccessDenied() {
  const t = await getTranslations("common");
  return (
    <div className="grid min-h-[60dvh] place-items-center text-center">
      <div>
        <ShieldX className="mx-auto h-10 w-10 text-danger" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold">{t("accessDeniedTitle")}</h1>
        <p className="mt-2 max-w-sm text-sm text-muted">{t("accessDeniedText")}</p>
        <LinkButton href="/dashboard" className="mt-6">{t("backHome")}</LinkButton>
      </div>
    </div>
  );
}
