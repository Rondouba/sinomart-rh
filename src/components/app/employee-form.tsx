"use client";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input, Select } from "@/components/ui/field";
import { LinkButton } from "@/components/ui/button";
import { saveEmployee } from "@/server/controllers/employees";

type Opt = { id: number; code: string; label: string };
type TeamOpt = { id: string; name: string; positionId: number };
export type EmployeeDefaults = Partial<{
  id: string; matricule: string; lastName: string; firstName: string; altName: string | null; sex: string | null; positionId: number;
  teamId: string | null; role: string; contractType: string; hireDate: string; phone: string; emergencyContact: string | null; status: string;
}>;

export function EmployeeForm({ positions, teams, defaults }: { positions: Opt[]; teams: TeamOpt[]; defaults?: EmployeeDefaults }) {
  const t = useTranslations();
  const [positionId, setPositionId] = useState<number>(defaults?.positionId ?? positions[0]?.id ?? 0);
  const teamOptions = useMemo(() => teams.filter((tm) => tm.positionId === positionId), [teams, positionId]);
  return (
    <ActionForm action={saveEmployee} className="grid gap-5 sm:grid-cols-2">
      {defaults?.id && <input type="hidden" name="id" value={defaults.id} />}
      <FormField name="matricule" label={t("employees.matricule")} required>
        <Input id="matricule" name="matricule" defaultValue={defaults?.matricule} required maxLength={30} autoCapitalize="characters" />
      </FormField>
      <FormField name="contractType" label={t("employees.contract")} required>
        <Select id="contractType" name="contractType" defaultValue={defaults?.contractType ?? "CDI"}>
          {["CDI", "CDD", "JOURNALIER", "STAGE"].map((c) => <option key={c} value={c}>{t(`contract.${c}`)}</option>)}
        </Select>
      </FormField>
      <FormField name="lastName" label={t("employees.lastName")} required>
        <Input id="lastName" name="lastName" defaultValue={defaults?.lastName} required maxLength={80} autoComplete="off" />
      </FormField>
      <FormField name="firstName" label={t("employees.firstName")} required>
        <Input id="firstName" name="firstName" defaultValue={defaults?.firstName} required maxLength={80} autoComplete="off" />
      </FormField>
      <FormField name="altName" label={t("employees.altName")} hint={t("employees.altNameHint")}>
        <Input id="altName" name="altName" defaultValue={defaults?.altName ?? ""} maxLength={120} />
      </FormField>
      <FormField name="sex" label={t("employees.sex")}>
        <Select id="sex" name="sex" defaultValue={defaults?.sex ?? ""}>
          <option value="">—</option><option value="F">{t("employees.female")}</option><option value="M">{t("employees.male")}</option>
        </Select>
      </FormField>
      <FormField name="positionId" label={t("common.position")} required>
        <Select id="positionId" name="positionId" value={positionId} onChange={(e) => setPositionId(Number(e.target.value))}>
          {positions.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
        </Select>
      </FormField>
      <FormField name="teamId" label={t("common.team")}>
        <Select id="teamId" name="teamId" key={positionId} defaultValue={teamOptions.some((x) => x.id === defaults?.teamId) ? defaults?.teamId ?? "" : ""}>
          <option value="">{t("employees.noTeam")}</option>
          {teamOptions.map((tm) => <option key={tm.id} value={tm.id}>{tm.name}</option>)}
        </Select>
      </FormField>
      <FormField name="role" label={t("common.role")} required hint={t("employees.roleHint")}>
        <Select id="role" name="role" defaultValue={defaults?.role ?? "MEMBER"}>
          <option value="MEMBER">{t("employeeRole.MEMBER")}</option><option value="LEADER">{t("employeeRole.LEADER")}</option>
        </Select>
      </FormField>
      <FormField name="hireDate" label={t("employees.hireDate")} required>
        <Input id="hireDate" name="hireDate" type="date" defaultValue={defaults?.hireDate} required />
      </FormField>
      <FormField name="phone" label={t("employees.phone")} required>
        <Input id="phone" name="phone" type="tel" defaultValue={defaults?.phone} required maxLength={40} placeholder="+235 66 00 00 00" />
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
