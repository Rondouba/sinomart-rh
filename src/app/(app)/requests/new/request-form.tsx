"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input, Select, Textarea } from "@/components/ui/field";
import { LinkButton } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";

const TYPES = ["PERSONAL", "FAMILY_EVENT", "SICKNESS", "ANNUAL_LEAVE"] as const;
import { newRequest } from "@/server/controllers/requests";

export function RequestForm({ employees, defaultEmployee, today, regularizationHours, familyCap, admin }: {
  familyCap: number;
  employees: { id: string; label: string; self: boolean }[]; defaultEmployee?: string; today: string; regularizationHours: number; admin: boolean;
}) {
  const t = useTranslations();
  const [type, setType] = useState<(typeof TYPES)[number]>("PERSONAL");
  const [start, setStart] = useState(() => { const d = new Date(`${today}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); });
  const [end, setEnd] = useState("");
  const [half, setHalf] = useState(false);
  // Justificatif toujours facultatif ; il reste conseillé pour une maladie ou un événement familial.
  const proofSuggested = type === "FAMILY_EVENT" || type === "SICKNESS";
  const isRegularization = start !== "" && start <= today;
  return (
    <ActionForm action={newRequest} className="grid gap-5 sm:grid-cols-2">
      <FormField name="employeeId" label={t("common.employee")} required className="sm:col-span-2">
        <Select id="employeeId" name="employeeId" defaultValue={employees.some((e) => e.id === defaultEmployee) ? defaultEmployee : employees[0]?.id} required>
          {employees.map((e) => <option key={e.id} value={e.id}>{e.label}{e.self ? ` (${t("requests.me")})` : ""}</option>)}
        </Select>
      </FormField>
      <FormField name="type" label={t("common.type")} required className="sm:col-span-2">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label={t("common.type")}>
          {TYPES.map((k) => (
            <label key={k} className={`flex cursor-pointer items-center justify-center rounded-md border px-3 py-2.5 text-center text-sm font-medium has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-primary ${type === k ? "border-primary bg-primary-soft text-primary-soft-fg" : "border-border hover:bg-surface-2"}`}>
              <input type="radio" name="type" value={k} checked={type === k} onChange={() => setType(k)} className="sr-only" />{t(`absenceType.${k}`)}
            </label>
          ))}
        </div>
      </FormField>
      <FormField name="startDate" label={t("requests.start")} required>
        <Input id="startDate" name="startDate" type="date" value={start} onChange={(e) => { setStart(e.target.value); if (end && end < e.target.value) setEnd(e.target.value); }} required />
      </FormField>
      <FormField name="endDate" label={t("requests.end")} hint={t("requests.endHint")}>
        <Input id="endDate" name="endDate" type="date" value={half ? start : end} min={start} disabled={half} onChange={(e) => setEnd(e.target.value)} />
      </FormField>
      <label className="flex items-center gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="halfDay" checked={half} onChange={(e) => setHalf(e.target.checked)} className="h-4 w-4 accent-[var(--primary)]" />{t("requests.halfDay")}
      </label>
      <FormField name="reason" label={t("common.reason")} required className="sm:col-span-2">
        <Textarea id="reason" name="reason" maxLength={500} required placeholder={t("requests.reasonPlaceholder")} />
      </FormField>
      <FormField name="file" label={t("requests.proofOptional")} hint={proofSuggested ? `${t("requests.proofSuggested")} ${t("discipline.fileHint")}` : t("discipline.fileHint")} className="sm:col-span-2">
        <Input id="file" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" capture="environment" className="py-1.5" />
      </FormField>
      {isRegularization && <div className="sm:col-span-2"><Alert tone="warning" title={t("requests.regularization")}>{admin ? t("requests.regularizationAdmin") : t("requests.regularizationHint", { h: regularizationHours })}</Alert></div>}
      {type === "FAMILY_EVENT" && <div className="sm:col-span-2"><Alert tone="info">{t("requests.familyHint", { cap: familyCap })}</Alert></div>}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <LinkButton href="/requests" variant="secondary">{t("common.cancel")}</LinkButton>
        <SubmitButton><Send className="h-4 w-4 rtl:-scale-x-100" />{t("requests.send")}</SubmitButton>
      </div>
    </ActionForm>
  );
}
