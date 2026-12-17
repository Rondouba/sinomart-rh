"use client";
import { useTranslations } from "next-intl";
import { Dialog, useDialog } from "./dialog";
import { ActionForm, FormField, SubmitButton } from "./action-form";
import { Textarea } from "./field";
import { buttonClass, type ButtonVariant, type ButtonSize } from "./button";
import type { ActionResult } from "@/server/controllers/result";

type Action = (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;

/** Bouton + fenêtre de confirmation qui appelle une action serveur (RG : confirmation des opérations sensibles). */
export function ActionDialog({ label, title, description, action, hidden, confirmLabel, variant = "secondary", confirmVariant = "primary", size = "sm", reason, icon, triggerClassName }: {
  label: string; title: string; description?: string; action: Action; hidden: Record<string, string>;
  confirmLabel: string; variant?: ButtonVariant; confirmVariant?: ButtonVariant; size?: ButtonSize;
  reason?: { label: string; required?: boolean }; icon?: React.ReactNode;
  /** Classe du bouton déclencheur à la place du style de bouton (ex. entrée d'un menu déroulant). */
  triggerClassName?: string;
}) {
  return (
    <Dialog size="sm" title={title} description={description}
      trigger={(open) => <button type="button" onClick={open} className={triggerClassName ?? buttonClass(variant, size)} aria-label={label || title} title={label ? undefined : title}>{icon}{label}</button>}>
      <Body action={action} hidden={hidden} confirmLabel={confirmLabel} confirmVariant={confirmVariant} reason={reason} />
    </Dialog>
  );
}

function Body({ action, hidden, confirmLabel, confirmVariant, reason }: {
  action: Action; hidden: Record<string, string>; confirmLabel: string; confirmVariant: ButtonVariant; reason?: { label: string; required?: boolean };
}) {
  const { close } = useDialog();
  const t = useTranslations("common");
  return (
    <ActionForm action={action} onSuccess={close} className="flex flex-col gap-4">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {reason && (
        <FormField name="reason" label={reason.label} required={reason.required}>
          <Textarea id="reason" name="reason" maxLength={500} required={reason.required} />
        </FormField>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={close} className={buttonClass("secondary")}>{t("cancel")}</button>
        <SubmitButton variant={confirmVariant}>{confirmLabel}</SubmitButton>
      </div>
    </ActionForm>
  );
}
