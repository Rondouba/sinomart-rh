import { getTranslations } from "next-intl/server";
import { Download } from "lucide-react";
import { requireAdminPage } from "@/server/auth/rbac";
import { Card, CardBody } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { ImportForm } from "./import-form";
import { IMPORT_COLUMNS } from "@/server/services/import";

export default async function ImportPage() {
  await requireAdminPage();
  const t = await getTranslations("employees");
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={t("import")} description={t("importHint")}
        actions={<a href="/api/import-template" className={buttonClass("secondary")}><Download className="h-4 w-4" />{t("template")}</a>} />
      <Card><CardBody className="space-y-5">
        <div>
          <p className="text-sm font-medium">{t("columns")}</p>
          <p className="mt-1 flex flex-wrap gap-1.5">{IMPORT_COLUMNS.map((c) => <code key={c} className="rounded bg-surface-2 px-1.5 py-0.5 text-xs">{c}</code>)}</p>
          <p className="mt-2 text-xs text-muted">{t("columnsHint")}</p>
        </div>
        <ImportForm />
      </CardBody></Card>
    </div>
  );
}
