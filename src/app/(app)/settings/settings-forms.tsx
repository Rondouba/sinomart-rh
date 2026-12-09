"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Copy, Eye, KeyRound, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input, Select } from "@/components/ui/field";
import { Button, buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { addPosition, createAllAccess, exportPendingAccess, showTempPassword, newUser, resetPassword, restorePosition, removePosition, saveHoliday, savePosition, saveSettings } from "@/server/controllers/settings";
import { ActionDialog } from "@/components/ui/action-dialog";

function TempPassword({ password }: { password: string }) {
  const t = useTranslations("settings");
  const { close } = useDialog();
  return (
    <div className="space-y-4">
      <Alert tone="success" title={t("tempTitle")}>{t("tempText")}</Alert>
      <div className="flex items-center gap-2">
        <code className="flex-1 rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-center font-mono text-base tracking-wider select-all">{password}</code>
        <Button variant="secondary" size="icon" aria-label={t("copy")} onClick={async () => { await navigator.clipboard.writeText(password); toast.success(t("copied")); }}><Copy className="h-4 w-4" /></Button>
      </div>
      <div className="flex justify-end"><Button onClick={close}>{t("done")}</Button></div>
    </div>
  );
}

export function NewUserDialog({ employees, dg, fixedEmployee, variant = "primary" }: {
  employees: { id: string; name: string }[]; dg: boolean;
  /** Depuis la fiche d'un employé : le compte est créé pour lui, sans choix de fiche. */
  fixedEmployee?: { id: string; name: string; isLeader: boolean }; variant?: "primary" | "secondary";
}) {
  const t = useTranslations();
  const label = fixedEmployee ? t("settings.createAccess") : t("settings.newAccount");
  return (
    <Dialog title={fixedEmployee ? t("settings.createAccessFor", { name: fixedEmployee.name }) : t("settings.newAccount")} description={t("settings.newAccountHint")}
      trigger={(open) => <button type="button" onClick={open} className={buttonClass(variant)}><UserPlus className="h-4 w-4" />{label}</button>}>
      <NewUserBody employees={employees} dg={dg} fixedEmployee={fixedEmployee} />
    </Dialog>
  );
}
function NewUserBody({ employees, dg, fixedEmployee }: { employees: { id: string; name: string }[]; dg: boolean; fixedEmployee?: { id: string; name: string; isLeader: boolean } }) {
  const t = useTranslations();
  const { close } = useDialog();
  const [pwd, setPwd] = useState<string | null>(null);
  const [role, setRole] = useState(fixedEmployee?.isLeader ? "CHEF_EQUIPE" : "EMPLOYE");
  const staff = role === "CHEF_EQUIPE" || role === "EMPLOYE";
  if (pwd) return <TempPassword password={pwd} />;
  return (
    <ActionForm action={newUser as never} onSuccess={(r) => setPwd((r.data as { password: string }).password)} className="flex flex-col gap-4">
      <FormField name="role" label={t("common.role")} required>
        <Select id="role" name="role" value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="EMPLOYE">{t("roles.EMPLOYE")}</option>
          <option value="CHEF_EQUIPE">{t("roles.CHEF_EQUIPE")}</option>
          {dg && <option value="RESP_PERSONNEL">{t("roles.RESP_PERSONNEL")}</option>}
          {dg && <option value="DIRECTEUR_GENERAL">{t("roles.DIRECTEUR_GENERAL")}</option>}
        </Select>
      </FormField>
      {fixedEmployee ? <input type="hidden" name="employeeId" value={fixedEmployee.id} /> : (
        <FormField name="employeeId" label={t("settings.linkedEmployee")} required={staff} hint={t("settings.linkedEmployeeHint")}>
          <Select id="employeeId" name="employeeId" defaultValue="">
            <option value="">{staff ? t("settings.chooseEmployee") : t("settings.noEmployee")}</option>
            {employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </Select>
        </FormField>
      )}
      {!staff && !fixedEmployee && <FormField name="displayName" label={t("settings.displayName")}><Input id="displayName" name="displayName" maxLength={80} /></FormField>}
      <FormField name="email" label={t("settings.email")} required><Input id="email" name="email" type="email" required autoComplete="off" /></FormField>
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>{t("common.cancel")}</Button><SubmitButton>{t("common.create")}</SubmitButton></div>
    </ActionForm>
  );
}

export function ResetPasswordButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations();
  return (
    <Dialog title={t("settings.resetTitle", { name })} description={t("settings.resetHint")} size="sm"
      trigger={(open) => <button type="button" onClick={open} className={buttonClass("ghost", "sm")}><KeyRound className="h-4 w-4" />{t("settings.reset")}</button>}>
      <ResetBody id={id} />
    </Dialog>
  );
}
function ResetBody({ id }: { id: string }) {
  const t = useTranslations();
  const { close } = useDialog();
  const [pwd, setPwd] = useState<string | null>(null);
  if (pwd) return <TempPassword password={pwd} />;
  return (
    <ActionForm action={resetPassword as never} onSuccess={(r) => setPwd((r.data as { password: string }).password)} className="flex justify-end gap-2">
      <input type="hidden" name="id" value={id} />
      <Button variant="secondary" onClick={close}>{t("common.cancel")}</Button><SubmitButton variant="danger">{t("settings.reset")}</SubmitButton>
    </ActionForm>
  );
}

export function HolidayForm({ icon }: { icon: React.ReactNode }) {
  const t = useTranslations();
  return (
    <ActionForm action={saveHoliday} resetOnSuccess className="flex flex-wrap items-end gap-3">
      <FormField name="date" label={t("common.date")} required><Input id="date" name="date" type="date" required /></FormField>
      <FormField name="name" label={t("settings.holidayName")} required className="min-w-[220px] flex-1"><Input id="name" name="name" maxLength={80} required /></FormField>
      <label className="flex h-10 items-center gap-2 text-sm"><input type="checkbox" name="isOff" defaultChecked className="h-4 w-4 accent-[var(--primary)]" />{t("settings.holidayOff")}</label>
      <SubmitButton>{icon}{t("common.add")}</SubmitButton>
    </ActionForm>
  );
}

export function NewPositionForm() {
  const t = useTranslations();
  return (
    <ActionForm action={addPosition} resetOnSuccess className="flex flex-wrap items-end gap-3 rounded-lg border border-dashed border-border p-3">
      <div className="min-w-[120px] pb-2.5 text-sm font-semibold">{t("settings.newPosition")}</div>
      <FormField name="name" label={t("settings.positionName")} required className="min-w-[180px] flex-1"><Input id="new-position-name" name="name" maxLength={60} required /></FormField>
      <FormField name="minStaff" label={t("settings.minStaff")} className="w-32"><Input id="new-position-min" name="minStaff" type="number" min={0} max={500} defaultValue={0} /></FormField>
      <SubmitButton>{t("common.add")}</SubmitButton>
    </ActionForm>
  );
}

export function PositionForm({ id, code, label, name, minStaff, disabled, active = true }: { id: number; code: string; label: string; name: string; minStaff: number; disabled: boolean; active?: boolean }) {
  const t = useTranslations();
  if (!active) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface-2 p-3 text-sm">
        <span><span className="font-semibold">{label}</span> <span className="text-muted">({code}) · {t("common.inactive")}</span></span>
        {!disabled && <ActionDialog label={t("settings.restorePosition")} title={t("settings.restorePositionTitle", { name: label })} action={restorePosition} hidden={{ id: String(id) }} confirmLabel={t("settings.restorePosition")} />}
      </div>
    );
  }
  return (
    <ActionForm action={savePosition} className="flex flex-wrap items-end gap-3 rounded-lg border border-border p-3">
      <input type="hidden" name="id" value={id} />
      <div className="min-w-[120px] pb-2.5 text-sm font-semibold">{label} <span className="text-xs font-normal text-muted">({code})</span></div>
      <FormField name="name" label={t("settings.positionName")} className="min-w-[180px] flex-1"><Input id={`name-${id}`} name="name" defaultValue={name} maxLength={60} disabled={disabled} /></FormField>
      <FormField name="minStaff" label={t("settings.minStaff")} className="w-32"><Input id={`min-${id}`} name="minStaff" type="number" min={0} max={500} defaultValue={minStaff} disabled={disabled} /></FormField>
      {!disabled && <SubmitButton variant="secondary">{t("common.save")}</SubmitButton>}
      {!disabled && <ActionDialog label={t("common.delete")} title={t("settings.deletePositionTitle", { name: label })} description={t("settings.deletePositionHint")}
        action={removePosition} hidden={{ id: String(id) }} confirmLabel={t("common.delete")} confirmVariant="danger" variant="ghost" />}
    </ActionForm>
  );
}

const PARAMS = ["restDaysPerMonth", "regularizationHours", "idleMinutes", "familyEventCapDays", "pendingAlertHours"] as const;
export function SettingsForm({ values, disabled }: { values: Record<string, number>; disabled: boolean }) {
  const t = useTranslations("settings");
  return (
    <ActionForm action={saveSettings} className="grid gap-5 sm:grid-cols-2">
      {PARAMS.map((k) => (
        <FormField key={k} name={k} label={t(`param.${k}`)} hint={t(`paramHint.${k}`)}>
          <Input id={k} name={k} type="number" defaultValue={values[k]} disabled={disabled} />
        </FormField>
      ))}
      {!disabled && <div className="flex justify-end sm:col-span-2"><SubmitButton>{t("save")}</SubmitButton></div>}
    </ActionForm>
  );
}

type Access = { matricule: string; name: string; team: string | null; role: string; login: string; password: string };

/** Création en un clic des comptes de tout le personnel qui n'en a pas encore. */
export function BulkAccessDialog({ missing }: { missing: number }) {
  const t = useTranslations();
  return (
    <Dialog size="lg" title={t("settings.bulkTitle")} description={t("settings.bulkHint", { n: missing })}
      trigger={(open) => <button type="button" onClick={open} disabled={missing === 0} className={buttonClass("secondary")}><UserPlus className="h-4 w-4" />{t("settings.bulkButton", { n: missing })}</button>}>
      <BulkAccessBody />
    </Dialog>
  );
}

function BulkAccessBody() {
  const t = useTranslations();
  const { close } = useDialog();
  const [rows, setRows] = useState<Access[] | null>(null);
  if (rows) return <AccessList rows={rows} />;
  return (
    <ActionForm action={createAllAccess} onSuccess={(r) => setRows(((r as { data?: Access[] }).data) ?? [])} className="flex flex-col gap-4">
      <p className="text-sm text-muted">{t("settings.bulkExplain")}</p>
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={close}>{t("common.cancel")}</Button>
        <SubmitButton>{t("settings.bulkConfirm")}</SubmitButton>
      </div>
    </ActionForm>
  );
}

function AccessList({ rows }: { rows: Access[] }) {
  const t = useTranslations();
  const { close } = useDialog();
  {
    // Liste affichée une fois (création groupée ou identifiants en attente).
    // Fichier CSV (séparateur « ; » et BOM UTF-8) : s'ouvre directement dans Excel avec les accents.
    const download = () => {
      const head = [t("employees.matricule"), t("common.name"), t("common.team"), t("settings.role"), t("settings.login"), t("settings.tempPassword")];
      const esc = (v: string) => `"${v.replace(/"/g, '""')}"`;
      const csv = "\uFEFF" + [head, ...rows.map((r) => [r.matricule, r.name, r.team ?? "", t(`roles.${r.role}`), r.login, r.password])]
        .map((l) => l.map(esc).join(";")).join("\r\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
      a.download = `acces-personnel-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click(); URL.revokeObjectURL(a.href);
    };
    return (
      <div className="flex flex-col gap-4">
        <Alert tone="warning" title={t("settings.bulkOnce")}>{t("settings.bulkOnceHint")}</Alert>
        <div className="max-h-[50dvh] overflow-auto rounded-md border border-border print:max-h-none" tabIndex={0}>
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface-2 text-start text-xs text-muted">
              <tr><th className="px-3 py-2 text-start">{t("common.name")}</th><th className="px-3 py-2 text-start">{t("settings.login")}</th><th className="px-3 py-2 text-start">{t("settings.tempPassword")}</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.login}>
                  <td className="px-3 py-2"><span className="font-medium">{r.name}</span><span className="block text-xs text-muted">{t(`roles.${r.role}`)}{r.team ? ` · ${r.team}` : ""}</span></td>
                  <td className="px-3 py-2 font-mono text-xs">{r.login}</td>
                  <td className="px-3 py-2 font-mono text-xs">{r.password}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" onClick={() => window.print()}>{t("settings.print")}</Button>
          <Button variant="secondary" onClick={download}>{t("settings.downloadList")}</Button>
          <Button onClick={close}>{t("common.close")}</Button>
        </div>
      </div>
    );
  }
}

/** Liste à remettre : identifiants et mots de passe provisoires des comptes qui ne les ont pas encore changés. */
export function PendingAccessDialog({ count }: { count: number }) {
  const t = useTranslations();
  return (
    <Dialog size="lg" title={t("settings.pendingTitle")} description={t("settings.pendingHint")}
      trigger={(open) => <button type="button" onClick={open} disabled={count === 0} className={buttonClass("secondary")}><KeyRound className="h-4 w-4" />{t("settings.pendingButton", { n: count })}</button>}>
      <PendingBody />
    </Dialog>
  );
}
function PendingBody() {
  const t = useTranslations();
  const { close } = useDialog();
  const [rows, setRows] = useState<Access[] | null>(null);
  if (rows) return <AccessList rows={rows} />;
  return (
    <ActionForm action={exportPendingAccess} onSuccess={(r) => setRows(((r as { data?: Access[] }).data) ?? [])} className="flex flex-col gap-4" silent>
      <p className="text-sm text-muted">{t("settings.pendingExplain")}</p>
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>{t("common.cancel")}</Button><SubmitButton>{t("settings.pendingShow")}</SubmitButton></div>
    </ActionForm>
  );
}

/** Mot de passe provisoire d'un compte, tant que la personne ne l'a pas changé. */
export function ShowTempPasswordButton({ id, name }: { id: string; name: string }) {
  const t = useTranslations();
  return (
    <Dialog size="sm" title={t("settings.tempTitle", { name })} description={t("settings.tempHint")}
      trigger={(open) => <button type="button" onClick={open} className={buttonClass("ghost", "sm")}><Eye className="h-4 w-4" />{t("settings.tempShow")}</button>}>
      <TempBody id={id} />
    </Dialog>
  );
}
function TempBody({ id }: { id: string }) {
  const t = useTranslations();
  const { close } = useDialog();
  const [pwd, setPwd] = useState<string | null>(null);
  if (pwd) return <TempPassword password={pwd} />;
  return (
    <ActionForm action={showTempPassword} onSuccess={(r) => setPwd((r as { data?: string }).data ?? null)} className="flex justify-end gap-2" silent>
      <input type="hidden" name="id" value={id} />
      <Button variant="secondary" onClick={close}>{t("common.cancel")}</Button><SubmitButton>{t("settings.tempShow")}</SubmitButton>
    </ActionForm>
  );
}
