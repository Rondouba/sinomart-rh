"use client";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { PenSquare, Search } from "lucide-react";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input, Textarea } from "@/components/ui/field";
import { Button, buttonClass } from "@/components/ui/button";
import { newConversation } from "@/server/controllers/messages";
import { isOnline } from "@/lib/presence";

type Person = { id: string; name: string; role: string; team: string | null; lastSeenAt: Date | string | null; status: string };

export function NewConversationButton({ people, presetTo }: { people: Person[]; presetTo?: string }) {
  const t = useTranslations();
  return (
    <Dialog title={t("messages.new")} description={t("messages.newHint")} defaultOpen={Boolean(presetTo)}
      trigger={(open) => <button type="button" onClick={open} className={buttonClass("primary", "sm")}><PenSquare className="h-4 w-4" />{t("messages.new")}</button>}>
      <Body people={people} presetTo={presetTo} />
    </Dialog>
  );
}

function Body({ people, presetTo }: { people: Person[]; presetTo?: string }) {
  const t = useTranslations();
  const { close } = useDialog();
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<string[]>(presetTo ? [presetTo] : []);
  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (s ? people.filter((p) => `${p.name} ${p.team ?? ""}`.toLowerCase().includes(s)) : people).slice(0, 60);
  }, [q, people]);
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  return (
    <ActionForm action={newConversation} className="flex flex-col gap-4">
      {picked.map((id) => <input key={id} type="hidden" name="to" value={id} />)}
      <div className="flex flex-col gap-1.5">
        <label htmlFor="people-search" className="text-sm font-medium">{t("messages.to")}<span className="ms-0.5 text-danger" aria-hidden>*</span></label>
        {picked.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {picked.map((id) => (
              <button key={id} type="button" onClick={() => toggle(id)} className="rounded bg-primary-soft px-2 py-1 text-xs font-medium text-primary-soft-fg">
                {people.find((p) => p.id === id)?.name} ×
              </button>
            ))}
          </div>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input id="people-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("messages.searchPeople")} className="ps-9" autoComplete="off" />
        </div>
        <ul className="max-h-52 overflow-y-auto rounded-md border border-border" role="listbox" aria-multiselectable="true" aria-label={t("messages.to")}>
          {shown.map((p) => {
            const on = picked.includes(p.id);
            return (
              <li key={p.id} role="option" aria-selected={on}>
                <button type="button" onClick={() => toggle(p.id)} className={`flex w-full items-center justify-between gap-3 px-3 py-2 text-start text-sm hover:bg-surface-2 ${on ? "bg-primary-soft" : ""}`}>
                  <span className="min-w-0"><span className="flex items-center gap-2 truncate font-medium">
                    <span className={`h-2 w-2 shrink-0 rounded-full ${isOnline(p.lastSeenAt) ? "bg-success" : "bg-muted/50"}`} aria-label={isOnline(p.lastSeenAt) ? t("presence.online") : t("presence.offline")} role="img" />{p.name}</span>
                    <span className="block truncate text-xs text-muted">{t(`roles.${p.role}`)}{p.team ? ` · ${p.team}` : ""}</span></span>
                  {on && <span className="text-xs font-semibold text-primary-soft-fg">✓</span>}
                </button>
              </li>
            );
          })}
          {shown.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted">{t("messages.nobody")}</li>}
        </ul>
      </div>
      {picked.length > 1 && <FormField name="title" label={t("messages.groupTitle")}><Input id="title" name="title" maxLength={80} /></FormField>}
      <FormField name="body" label={t("messages.message")} required><Textarea id="body" name="body" maxLength={2000} required /></FormField>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={close}>{t("common.cancel")}</Button>
        <SubmitButton disabled={!picked.length}>{t("messages.send")}</SubmitButton>
      </div>
    </ActionForm>
  );
}
