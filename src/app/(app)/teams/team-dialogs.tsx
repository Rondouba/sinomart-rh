"use client";
import { useTranslations } from "next-intl";
import { Plus, Pencil, Crown, UserCog, Power, Trash2 } from "lucide-react";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Input, Select } from "@/components/ui/field";
import { Button, buttonClass } from "@/components/ui/button";
import { removeTeam, saveDeputy, saveLeader, saveTeam, toggleTeam } from "@/server/controllers/teams";

function Form({ action, children }: { action: Parameters<typeof ActionForm>[0]["action"]; children: React.ReactNode }) {
  const { close } = useDialog();
  const t = useTranslations("common");
  return (
    <ActionForm action={action} onSuccess={close} className="flex flex-col gap-4">
      {children}
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>{t("cancel")}</Button><SubmitButton>{t("save")}</SubmitButton></div>
    </ActionForm>
  );
}

export function TeamCreateDialog({ positions }: { positions: { id: number; label: string }[] }) {
  const t = useTranslations();
  return (
    <Dialog title={t("teams.new")} size="sm" trigger={(open) => <button type="button" onClick={open} className={buttonClass()}><Plus className="h-4 w-4" />{t("teams.new")}</button>}>
      <Form action={saveTeam}>
        <FormField name="name" label={t("teams.name")} required><Input id="name" name="name" maxLength={60} required autoFocus /></FormField>
        <FormField name="positionId" label={t("common.position")} required>
          <Select id="positionId" name="positionId">{positions.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</Select>
        </FormField>
      </Form>
    </Dialog>
  );
}

type TeamRow = { id: string; name: string; isActive: boolean; leaderId: string | null; deputyId: string | null; deputyFrom: string | null; deputyTo: string | null; members: number };

export function TeamRowActions({ team, members, candidates, today }: { team: TeamRow; members: { id: string; name: string }[]; candidates: { id: string; name: string }[]; today: string }) {
  const t = useTranslations();
  const icon = "h-4 w-4";
  return (
    <div className="flex flex-wrap justify-end gap-1">
      <Dialog title={t("teams.rename")} size="sm" trigger={(open) => <button type="button" onClick={open} className={buttonClass("ghost", "icon")} aria-label={t("teams.rename")} title={t("teams.rename")}><Pencil className={icon} /></button>}>
        <Form action={saveTeam}>
          <input type="hidden" name="id" value={team.id} />
          <FormField name="name" label={t("teams.name")} required><Input id="name" name="name" defaultValue={team.name} maxLength={60} required /></FormField>
        </Form>
      </Dialog>
      {team.isActive && <>
        <Dialog title={t("teams.setLeader")} description={t("teams.setLeaderHint")} size="sm" trigger={(open) => <button type="button" onClick={open} className={buttonClass("ghost", "icon")} aria-label={t("teams.setLeader")} title={t("teams.setLeader")}><Crown className={icon} /></button>}>
          <Form action={saveLeader}>
            <input type="hidden" name="teamId" value={team.id} />
            <FormField name="employeeId" label={t("teams.leader")}>
              <Select id="employeeId" name="employeeId" defaultValue={team.leaderId ?? ""}>
                <option value="">{t("teams.noLeader")}</option>
                {members.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </FormField>
          </Form>
        </Dialog>
        <Dialog title={t("teams.setDeputy")} description={t("teams.setDeputyHint")} size="sm" trigger={(open) => <button type="button" onClick={open} className={buttonClass("ghost", "icon")} aria-label={t("teams.setDeputy")} title={t("teams.setDeputy")}><UserCog className={icon} /></button>}>
          <Form action={saveDeputy}>
            <input type="hidden" name="teamId" value={team.id} />
            <FormField name="employeeId" label={t("teams.deputy")}>
              <Select id="employeeId" name="employeeId" defaultValue={team.deputyId ?? ""}>
                <option value="">{t("teams.noDeputy")}</option>
                {candidates.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
              </Select>
            </FormField>
            <div className="grid grid-cols-2 gap-3">
              <FormField name="from" label={t("common.from")}><Input id="from" name="from" type="date" defaultValue={team.deputyFrom ?? today} /></FormField>
              <FormField name="to" label={t("common.to")}><Input id="to" name="to" type="date" defaultValue={team.deputyTo ?? ""} /></FormField>
            </div>
          </Form>
        </Dialog>
      </>}
      <ActionDialog label="" icon={<Trash2 className={icon} />} variant="ghost" size="icon" title={t("teams.delete")}
        description={t("teams.deleteHint", { name: team.name })} action={removeTeam} hidden={{ teamId: team.id }}
        confirmLabel={t("teams.deleteConfirm")} confirmVariant="danger" />
      <ActionDialog label="" icon={<Power className={icon} />} variant="ghost" size="icon" title={team.isActive ? t("teams.deactivate") : t("teams.activate")}
        description={team.isActive ? t("teams.deactivateHint") : undefined} action={toggleTeam} hidden={{ teamId: team.id, active: String(!team.isActive) }}
        confirmLabel={team.isActive ? t("teams.deactivate") : t("teams.activate")} confirmVariant={team.isActive ? "danger" : "primary"} />
    </div>
  );
}
