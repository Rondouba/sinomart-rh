"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input, Textarea } from "@/components/ui/field";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { PRESENCE_STATUSES } from "@/lib/presence";
import { updateMyStatus } from "@/server/controllers/presence";

const DOT: Record<string, string> = { AVAILABLE: "bg-success", MEETING: "bg-warning", MISSION: "bg-info", ABSENT: "bg-danger" };

/** Statut déclaré par l'utilisateur, modifiable depuis la barre du haut ; peut prévenir le chef et la direction. */
export function StatusMenu({ status, note, canNotifyLeader }: { status: string; note: string | null; canNotifyLeader: boolean }) {
  const t = useTranslations("presence");
  return (
    <Dialog size="sm" title={t("myStatus")} description={t("myStatusHint")}
      trigger={(open) => (
        <button type="button" onClick={open} className="inline-flex h-10 items-center gap-2 rounded-md px-2.5 text-sm text-muted hover:bg-surface-2"
          aria-label={`${t("myStatus")} : ${t(`status.${status}`)}`}>
          <span className={cn("h-2.5 w-2.5 rounded-full", DOT[status])} aria-hidden />
          <span className="hidden font-medium text-fg sm:inline">{t(`status.${status}`)}</span>
        </button>
      )}>
      <StatusForm status={status} note={note} canNotifyLeader={canNotifyLeader} />
    </Dialog>
  );
}

function StatusForm({ status, note, canNotifyLeader }: { status: string; note: string | null; canNotifyLeader: boolean }) {
  const t = useTranslations("presence");
  const tc = useTranslations("common");
  const { close } = useDialog();
  const [value, setValue] = useState(status);
  const [text, setText] = useState(note ?? "");
  const [toLeader, setToLeader] = useState(false);
  const [toMgmt, setToMgmt] = useState(false);
  const notify = toLeader || toMgmt;
  // Message proposé à partir du statut choisi ; modifiable avant l'envoi.
  const draft = `${t(`messageFor.${value}`)}${text.trim() ? ` ${text.trim()}` : ""}`;
  const [message, setMessage] = useState<string | null>(null);
  return (
    <ActionForm action={updateMyStatus} onSuccess={close} className="flex flex-col gap-4">
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="sr-only">{t("myStatus")}</legend>
        {PRESENCE_STATUSES.map((s) => (
          <label key={s} className={cn("flex cursor-pointer items-center gap-2 rounded-md border px-3 py-2.5 text-sm has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary",
            value === s ? "border-primary bg-primary-soft font-medium text-primary-soft-fg" : "border-border hover:bg-surface-2")}>
            <input type="radio" name="status" value={s} checked={value === s} onChange={() => { setValue(s); setMessage(null); }} className="sr-only" />
            <span className={cn("h-2.5 w-2.5 rounded-full", DOT[s])} aria-hidden />{t(`status.${s}`)}
          </label>
        ))}
      </fieldset>
      <FormField name="note" label={t("note")} hint={t("noteHint")}>
        <Input id="note" name="note" value={text} onChange={(e) => { setText(e.target.value); setMessage(null); }} maxLength={140} placeholder={t("notePlaceholder")} />
      </FormField>
      <div className="flex flex-col gap-2 rounded-md border border-border p-3">
        <p className="text-sm font-medium">{t("notifyTitle")}</p>
        {canNotifyLeader && (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notifyLeader" className="h-4 w-4 accent-[var(--primary)]" checked={toLeader} onChange={(e) => setToLeader(e.target.checked)} />{t("notifyLeader")}</label>
        )}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="notifyManagement" className="h-4 w-4 accent-[var(--primary)]" checked={toMgmt} onChange={(e) => setToMgmt(e.target.checked)} />{t("notifyManagement")}</label>
        {notify && (
          <FormField name="message" label={t("messageLabel")}>
            <Textarea id="message" name="message" value={message ?? draft} onChange={(e) => setMessage(e.target.value)} maxLength={2000} rows={3} />
          </FormField>
        )}
        {!notify && <input type="hidden" name="message" value={draft} />}
      </div>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={close}>{tc("cancel")}</Button>
        <SubmitButton>{tc("save")}</SubmitButton>
      </div>
    </ActionForm>
  );
}
