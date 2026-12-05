"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Upload } from "lucide-react";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input } from "@/components/ui/field";
import { Alert } from "@/components/ui/misc";
import { importAction } from "@/server/controllers/employees";

type Report = { created: number; errors: { line: number; message: string }[] };

export function ImportForm() {
  const t = useTranslations();
  const [report, setReport] = useState<Report | null>(null);
  return (
    <>
      <ActionForm action={importAction as never} onSuccess={(r) => setReport(r.data as Report)} className="flex flex-wrap items-end gap-3">
        <FormField name="file" label={t("employees.file")} className="min-w-[240px] flex-1">
          <Input id="file" name="file" type="file" accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" required className="py-1.5" />
        </FormField>
        <SubmitButton><Upload className="h-4 w-4" />{t("employees.importRun")}</SubmitButton>
      </ActionForm>
      {report && (
        <div className="space-y-3">
          <Alert tone={report.errors.length ? "warning" : "success"} title={t("employees.importResult", { created: report.created, errors: report.errors.length })} />
          {report.errors.length > 0 && (
            <ul className="max-h-72 overflow-y-auto rounded-lg border border-border text-sm">
              {report.errors.map((e, i) => (
                <li key={i} className="flex gap-3 border-b border-border px-3 py-2 last:border-0">
                  <span className="w-16 shrink-0 text-muted tabular">{t("employees.line", { n: e.line })}</span>
                  <span>{t.has(e.message) ? t(e.message) : t("errors.invalidField")}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );
}
