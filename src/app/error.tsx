"use client";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

/** `retry` relance aussi le rendu côté serveur (contrairement à `reset`). La référence aide le support. */
export default function ErrorPage({ error, retry }: { error: unknown; reset: () => void; retry: () => void }) {
  const t = useTranslations("common");
  const digest = error instanceof Error ? (error as Error & { digest?: string }).digest : undefined;
  return (
    <div className="grid min-h-[60dvh] place-items-center p-6 text-center">
      <div>
        <AlertTriangle className="mx-auto h-10 w-10 text-warning" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold">{t("errorTitle")}</h1>
        <p className="mt-2 text-sm text-muted">{t("errorText")}</p>
        <Button className="mt-6" onClick={() => retry()}>{t("retry")}</Button>
        {digest && <p className="mt-3 text-xs text-muted tabular">{t("reference")} {digest}</p>}
      </div>
    </div>
  );
}
