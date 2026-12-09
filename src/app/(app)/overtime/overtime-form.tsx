"use client";
import { useTranslations } from "next-intl";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input, Select } from "@/components/ui/field";
import { newOvertime } from "@/server/controllers/overtime";

/** Saisie d'heures supplémentaires effectuées : employé, date, nombre d'heures (par demi-heure), motif. */
export function OvertimeForm({ employees, min, max }: { employees: { id: string; label: string }[]; min: string; max: string }) {
  const t = useTranslations();
  return (
    <ActionForm action={newOvertime} resetOnSuccess className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.4fr)_160px_110px_minmax(0,1.6fr)_auto] lg:items-end">
      <FormField name="employeeId" label={t("common.employee")} required>
        <Select id="employeeId" name="employeeId" required defaultValue="">
          <option value="" disabled>{t("overtime.chooseEmployee")}</option>
          {employees.map((e) => <option key={e.id} value={e.id}>{e.label}</option>)}
        </Select>
      </FormField>
      <FormField name="date" label={t("overtime.date")} required><Input id="date" name="date" type="date" min={min} max={max} defaultValue={max} required /></FormField>
      <FormField name="hours" label={t("overtime.hours")} required><Input id="hours" name="hours" type="number" inputMode="decimal" min="0.5" max="12" step="0.5" required /></FormField>
      <FormField name="reason" label={t("overtime.reason")} required><Input id="reason" name="reason" maxLength={300} placeholder={t("overtime.reasonPlaceholder")} required /></FormField>
      <SubmitButton>{t("overtime.submit")}</SubmitButton>
    </ActionForm>
  );
}
