"use client";
import { useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Camera } from "lucide-react";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input, Select } from "@/components/ui/field";
import { LinkButton } from "@/components/ui/button";
import { saveEmployee } from "@/server/controllers/employees";

type Opt = { id: number; code: string; label: string };
type TeamOpt = { id: string; name: string; positionId: number };
export type EmployeeDefaults = Partial<{
  id: string; matricule: string; lastName: string; firstName: string; altName: string | null; sex: string | null; positionId: number | null;
  teamId: string | null; role: string; contractType: string | null; hireDate: string; phone: string | null; email: string | null;
  restWeekday: number | null; emergencyContact: string | null; status: string; hasPhoto: boolean;
}>;

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/**
 * Fiche employé. Obligatoires (RG44) : nom, prénom, sexe, photo, date d'embauche, rôle.
 * Le matricule est attribué automatiquement s'il est laissé vide (RG28).
 */
export function EmployeeForm({ positions, teams, defaults }: { positions: Opt[]; teams: TeamOpt[]; defaults?: EmployeeDefaults }) {
  const t = useTranslations();
  const [positionId, setPositionId] = useState<number | null>(defaults?.positionId ?? null);
  const teamOptions = useMemo(() => (positionId ? teams.filter((tm) => tm.positionId === positionId) : teams), [teams, positionId]);
  const [preview, setPreview] = useState<string | null>(defaults?.id && defaults.hasPhoto ? `/api/employees/${defaults.id}/photo` : null);
  useEffect(() => () => { if (preview?.startsWith("blob:")) URL.revokeObjectURL(preview); }, [preview]);
  const photoRequired = !defaults?.hasPhoto;

  return (
    <ActionForm action={saveEmployee} className="grid gap-5 sm:grid-cols-2">
      {defaults?.id && <input type="hidden" name="id" value={defaults.id} />}

      <div className="flex items-center gap-4 sm:col-span-2">
        <div className="grid size-24 shrink-0 place-items-center overflow-hidden rounded-full border border-border bg-surface-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {preview ? <img src={preview} alt="" className="size-full object-cover" /> : <Camera className="size-8 text-muted" aria-hidden />}
        </div>
        <FormField name="photo" label={t("employees.photo")} required={photoRequired} hint={t("employees.photoHint")} className="flex-1">
          <Input id="photo" name="photo" type="file" accept="image/jpeg,image/png,image/webp" capture="user" required={photoRequired}
            onChange={(e) => { const f = e.target.files?.[0]; setPreview(f ? URL.createObjectURL(f) : defaults?.hasPhoto ? `/api/employees/${defaults.id}/photo` : null); }} />
        </FormField>
      </div>

      <FormField name="lastName" label={t("employees.lastName")} required>
        <Input id="lastName" name="lastName" defaultValue={defaults?.lastName} required maxLength={80} autoComplete="off" />
      </FormField>
      <FormField name="firstName" label={t("employees.firstName")} required>
        <Input id="firstName" name="firstName" defaultValue={defaults?.firstName} required maxLength={80} autoComplete="off" />
      </FormField>
      <FormField name="sex" label={t("employees.sex")} required>
        <Select id="sex" name="sex" defaultValue={defaults?.sex ?? ""} required>
          <option value="" disabled>—</option><option value="F">{t("employees.female")}</option><option value="M">{t("employees.male")}</option>
        </Select>
      </FormField>
      <FormField name="hireDate" label={t("employees.hireDate")} required>
        <Input id="hireDate" name="hireDate" type="date" defaultValue={defaults?.hireDate} required />
      </FormField>
      <FormField name="role" label={t("common.role")} required hint={t("employees.roleHint")}>
        <Select id="role" name="role" defaultValue={defaults?.role ?? "MEMBER"}>
          <option value="MEMBER">{t("employeeRole.MEMBER")}</option><option value="LEADER">{t("employeeRole.LEADER")}</option>
        </Select>
      </FormField>
      <FormField name="restWeekday" label={t("employees.restWeekday")} hint={t("employees.restWeekdayHint")}>
        <Select id="restWeekday" name="restWeekday" defaultValue={defaults?.restWeekday ? String(defaults.restWeekday) : ""}>
          <option value="">{t("employees.noRestWeekday")}</option>
          {WEEKDAYS.map((d) => <option key={d} value={d}>{t(`weekday.${d}`)}</option>)}
        </Select>
      </FormField>

      <p className="text-xs font-semibold uppercase tracking-wide text-muted sm:col-span-2">{t("employees.optionalFields")}</p>
      <FormField name="matricule" label={t("employees.matricule")} hint={defaults?.id ? undefined : t("employees.matriculeHint")}>
        <Input id="matricule" name="matricule" defaultValue={defaults?.matricule} maxLength={30} autoCapitalize="characters" />
      </FormField>
      <FormField name="contractType" label={t("employees.contract")}>
        <Select id="contractType" name="contractType" defaultValue={defaults?.contractType ?? ""}>
          <option value="">{t("employees.contractPending")}</option>
          {["CDI", "CDD", "JOURNALIER", "STAGE"].map((c) => <option key={c} value={c}>{t(`contract.${c}`)}</option>)}
        </Select>
      </FormField>
      <FormField name="positionId" label={t("common.position")}>
        <Select id="positionId" name="positionId" value={positionId ?? ""} onChange={(e) => setPositionId(e.target.value ? Number(e.target.value) : null)}>
          <option value="">{t("employees.noPosition")}</option>
          {positions.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>
      </FormField>
      <FormField name="teamId" label={t("common.team")} hint={positionId ? undefined : t("employees.teamSetsPosition")}>
        <Select id="teamId" name="teamId" key={positionId ?? "all"} defaultValue={teamOptions.some((x) => x.id === defaults?.teamId) ? defaults?.teamId ?? "" : ""}>
          <option value="">{t("employees.noTeam")}</option>
          {teamOptions.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
        </Select>
      </FormField>
      <FormField name="phone" label={t("employees.phone")}>
        <Input id="phone" name="phone" type="tel" defaultValue={defaults?.phone ?? ""} maxLength={40} placeholder="+235 66 00 00 00" />
      </FormField>
      <FormField name="email" label={t("employees.email")} hint={t("employees.emailHint")}>
        <Input id="email" name="email" type="email" defaultValue={defaults?.email ?? ""} maxLength={120} autoComplete="off" />
      </FormField>
      <FormField name="altName" label={t("employees.altName")} hint={t("employees.altNameHint")}>
        <Input id="altName" name="altName" defaultValue={defaults?.altName ?? ""} maxLength={120} />
      </FormField>
      <FormField name="emergencyContact" label={t("employees.emergency")}>
        <Input id="emergencyContact" name="emergencyContact" defaultValue={defaults?.emergencyContact ?? ""} maxLength={120} />
      </FormField>
      {defaults?.id && (
        <FormField name="status" label={t("common.status")}>
          <Select id="status" name="status" defaultValue={defaults.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE"}>
            <option value="ACTIVE">{t("employeeStatus.ACTIVE")}</option><option value="SUSPENDED">{t("employeeStatus.SUSPENDED")}</option>
          </Select>
        </FormField>
      )}
      <div className="flex justify-end gap-2 sm:col-span-2">
        <LinkButton href={defaults?.id ? `/employees/${defaults.id}` : "/employees"} variant="secondary">{t("common.cancel")}</LinkButton>
        <SubmitButton>{t("common.save")}</SubmitButton>
      </div>
    </ActionForm>
  );
}
