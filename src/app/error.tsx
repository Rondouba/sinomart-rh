"use client";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const t = useTranslations("common");
  return (
    <div className="grid min-h-[60dvh] place-items-center p-6 text-center">
      <div>
        <AlertTriangle className="mx-auto h-10 w-10 text-warning" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold">{t("errorTitle")}</h1>
        <p className="mt-2 text-sm text-muted">{t("errorText")}</p>
        <Button className="mt-6" onClick={reset}>{t("retry")}</Button>
      </div>
    </div>
  );
}
