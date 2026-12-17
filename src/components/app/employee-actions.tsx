"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { CalendarX2, Gavel, Trash2, UserX } from "lucide-react";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input, Select, Textarea } from "@/components/ui/field";
import { Button, buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { deactivate, removeEmployee } from "@/server/controllers/employees";
import { disciplinaryAction, unjustified } from "@/server/controllers/discipline";

function Footer({ label, variant = "primary" }: { label: string; variant?: "primary" | "danger" }) {
  const { close } = useDialog();
  const t = useTranslations("common");
  return (
    <div className="flex justify-end gap-2 pt-1 sm:col-span-2">
      <Button variant="secondary" onClick={close}>{t("cancel")}</Button>
      <SubmitButton variant={variant}>{label}</SubmitButton>
    </div>
  );
}
function Close({ children, action, className }: { children: React.ReactNode; action: Parameters<typeof ActionForm>[0]["action"]; className?: string }) {
  const { close } = useDialog();
  return <ActionForm action={action} onSuccess={close} className={className}>{children}</ActionForm>;
}

export function DeactivateDialog({ id, today }: { id: string; today: string }) {
  const t = useTranslations("employees");
  return (
    <Dialog title={t("deactivateTitle")} description={t("deactivateHint")} size="sm"
      trigger={(open) => <button type="button" onClick={open} className={buttonClass("secondary", "sm")}><UserX className="h-4 w-4" />{t("deactivate")}</button>}>
      <Close action={deactivate} className="flex flex-col gap-4">
        <input type="hidden" name="id" value={id} />
        <FormField name="exitDate" label={t("exitDate")} required><Input id="exitDate" name="exitDate" type="date" defaultValue={today} required /></FormField>
        <FormField name="reason" label={t("exitReason")} required><Textarea id="reason" name="reason" maxLength={300} required /></FormField>
        <Footer label={t("deactivate")} variant="danger" />
      </Close>
    </Dialog>
  );
}

export function UnjustifiedDialog({ employeeId, today }: { employeeId: string; today: string }) {
  const t = useTranslations("discipline");
  return (
    <Dialog title={t("unjustifiedTitle")} description={t("unjustifiedHint")} size="sm"
      trigger={(open) => <button type="button" onClick={open} className={buttonClass("secondary", "sm")}><CalendarX2 className="h-4 w-4" />{t("unjustifiedAdd")}</button>}>
      <Close action={unjustified} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="employeeId" value={employeeId} />
        <FormField name="from" label={t("from")} required><Input id="from" name="from" type="date" max={today} defaultValue={today} required /></FormField>
        <FormField name="to" label={t("to")}><Input id="to" name="to" type="date" max={today} /></FormField>
        <FormField name="note" label={t("note")} className="sm:col-span-2"><Textarea id="note" name="note" maxLength={300} /></FormField>
        <Footer label={t("save")} />
      </Close>
    </Dialog>
  );
}

export function DisciplinaryDialog({ employeeId, today }: { employeeId: string; today: string }) {
  const t = useTranslations("discipline");
  const [kind, setKind] = useState<"WARNING" | "SUSPENSION">("WARNING");
  return (
    <Dialog title={t("sanctionTitle")} description={t("sanctionHint")} size="lg"
      trigger={(open) => <button type="button" onClick={open} className={buttonClass("secondary", "sm")}><Gavel className="h-4 w-4" />{t("sanctionAdd")}</button>}>
      <Close action={disciplinaryAction} className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="employeeId" value={employeeId} />
        <FormField name="kind" label={t("kind")} required className="sm:col-span-2">
          <Select id="kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="WARNING">{t("kindWARNING")}</option><option value="SUSPENSION">{t("kindSUSPENSION")}</option>
          </Select>
        </FormField>
        <FormField name="factsDate" label={t("factsDate")} required><Input id="factsDate" name="factsDate" type="date" max={today} required /></FormField>
        <FormField name="interviewDate" label={t("interviewDate")}><Input id="interviewDate" name="interviewDate" type="date" /></FormField>
        <FormField name="notificationDate" label={t("notificationDate")}><Input id="notificationDate" name="notificationDate" type="date" /></FormField>
        <FormField name="ruleArticle" label={t("ruleArticle")} hint={t("ruleArticleHint")}><Input id="ruleArticle" name="ruleArticle" maxLength={80} /></FormField>
        {kind === "SUSPENSION" && <>
          <FormField name="startDate" label={t("startDate")} required><Input id="startDate" name="startDate" type="date" required /></FormField>
          <FormField name="endDate" label={t("endDate")} required><Input id="endDate" name="endDate" type="date" required /></FormField>
          <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" name="conservatory" className="h-4 w-4 accent-[var(--primary)]" />{t("conservatory")}</label>
        </>}
        <FormField name="reason" label={t("reason")} required className="sm:col-span-2"><Textarea id="reason" name="reason" maxLength={1000} required /></FormField>
        <FormField name="file" label={t("letter")} hint={t("fileHint")} className="sm:col-span-2">
          <Input id="file" name="file" type="file" accept="application/pdf,image/jpeg,image/png,image/webp" className="py-1.5" />
        </FormField>
        <div className="sm:col-span-2"><Alert tone="info">{t("legalNotice")}</Alert></div>
        <Footer label={t("save")} />
      </Close>
    </Dialog>
  );
}

/** Suppression définitive : l'administrateur retape le matricule pour confirmer. */
export function DeleteEmployeeDialog({ id, matricule, name }: { id: string; matricule: string; name: string }) {
  const t = useTranslations("employees");
  const [typed, setTyped] = useState("");
  return (
    <Dialog title={t("deleteTitle", { name })} size="sm"
      trigger={(open) => <button type="button" onClick={open} className={buttonClass("ghost", "sm", "text-danger")}><Trash2 className="h-4 w-4" />{t("delete")}</button>}>
      <Close action={removeEmployee} className="flex flex-col gap-4">
        <input type="hidden" name="id" value={id} />
        <Alert tone="danger">{t("deleteHint")}</Alert>
        <p className="text-sm text-muted">{t("deletePreferDeactivate")}</p>
        <FormField name="confirm" label={t("deleteConfirmLabel", { matricule })} required>
          <Input id="confirm" name="confirm" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} required />
        </FormField>
        <DeleteFooter label={t("deleteConfirm")} ready={typed.trim().toUpperCase() === matricule.toUpperCase()} />
      </Close>
    </Dialog>
  );
}

function DeleteFooter({ label, ready }: { label: string; ready: boolean }) {
  const { close } = useDialog();
  const t = useTranslations("common");
  return (
    <div className="flex justify-end gap-2 pt-1">
      <Button variant="secondary" onClick={close}>{t("cancel")}</Button>
      <SubmitButton variant="danger" disabled={!ready}>{label}</SubmitButton>
    </div>
  );
}
