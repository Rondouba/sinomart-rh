"use client";
import { useTranslations } from "next-intl";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input } from "@/components/ui/field";
import { newRestWish } from "@/server/controllers/self";

/** Proposer un jour de repos : le chef d'équipe le voit dans son planning. */
export function RestWishForm({ min, max }: { min: string; max: string }) {
  const t = useTranslations();
  return (
    <ActionForm action={newRestWish} resetOnSuccess className="grid gap-3 sm:grid-cols-[180px_minmax(0,1fr)_auto] sm:items-end">
      <FormField name="date" label={t("wishes.date")} required><Input id="date" name="date" type="date" min={min} max={max} required /></FormField>
      <FormField name="note" label={t("wishes.note")}><Input id="note" name="note" maxLength={200} placeholder={t("wishes.notePlaceholder")} /></FormField>
      <SubmitButton>{t("wishes.submit")}</SubmitButton>
    </ActionForm>
  );
}
