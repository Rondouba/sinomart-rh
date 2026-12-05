import { getTranslations } from "next-intl/server";
import { Compass } from "lucide-react";
import { LinkButton } from "@/components/ui/button";

export default async function NotFound() {
  const t = await getTranslations("common");
  return (
    <div className="grid min-h-dvh place-items-center p-6 text-center">
      <div>
        <Compass className="mx-auto h-10 w-10 text-muted" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold">{t("notFoundTitle")}</h1>
        <p className="mt-2 text-sm text-muted">{t("notFoundText")}</p>
        <LinkButton href="/dashboard" className="mt-6">{t("backHome")}</LinkButton>
      </div>
    </div>
  );
}
