"use client";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Check, Copy, Eye, KeyRound, Search, UserCog, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { ActionForm, FormField, SubmitButton } from "@/components/ui/action-form";
import { Input, Select } from "@/components/ui/field";
import { Button, buttonClass } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { addPosition, createAllAccess, exportPendingAccess, showTempPassword, newUser, resetPassword, saveAccess, restorePosition, removePosition, saveHoliday, savePosition, saveSettings } from "@/server/controllers/settings";
import { ActionDialog } from "@/components/ui/action-dialog";
import { cn } from "@/lib/utils";
import type { AccessCandidate } from "@/server/services/users";

function TempPassword({ password, login, name }: { password: string; login?: string; name?: string }) {
  const t = useTranslations("settings");
  const { close } = useDialog();
  return (
    <div className="space-y-4">
      <Alert tone="success" title={name ? t("tempTitle", { name }) : t("tempTitlePlain")}>{t("tempText")}</Alert>
      {login && <p className="text-sm">{t("loginIs")} <span className="font-mono text-base font-semibold select-all">{login}</span></p>}
      <div className="flex items-center gap-2">
        <code className="flex-1 rounded-lg border border-border bg-surface-2 px-3 py-2.5 text-center font-mono text-base tracking-wider select-all">{password}</code>
        <Button variant="secondary" size="icon" aria-label={t("copy")} onClick={async () => { await navigator.clipboard.writeText(password); toast.success(t("copied")); }}><Copy className="h-4 w-4" /></Button>
      </div>
      <div className="flex justify-end"><Button onClick={close}>{t("done")}</Button></div>
    </div>
  );
}

/**
 * Accès d'un employé à l'application, depuis les paramètres : on cherche la personne dans la liste du personnel,
 * on choisit son rôle ; l'identifiant (le matricule) et le mot de passe provisoire sont donnés par l'application.
 * Si la personne a déjà un accès, le même formulaire change son rôle, son e-mail ou son mot de passe.
 */
export function AccessDialog({ people, dg, preset, triggerClassName }: {
  people: AccessCandidate[]; dg: boolean;
  /** Depuis une ligne du tableau des comptes : l'accès de cette personne, sans recherche. */
  preset?: AccessCandidate; triggerClassName?: string;
}) {
  const t = useTranslations("settings");
  return (
    <Dialog title={preset ? t("accessEditTitle", { name: `${preset.firstName} ${preset.lastName}` }) : t("newAccount")} description={preset ? undefined : t("accessHint")}
      trigger={(open) => preset
        ? <button type="button" onClick={open} className={triggerClassName}><UserCog className="h-4 w-4" />{t("accessEdit")}</button>
        : <button type="button" onClick={open} className={buttonClass("primary")}><UserPlus className="h-4 w-4" />{t("newAccount")}</button>}>
      <AccessBody people={preset ? [preset] : people} dg={dg} preset={preset} />
    </Dialog>
  );
}
function AccessBody({ people, dg, preset }: { people: AccessCandidate[]; dg: boolean; preset?: AccessCandidate }) {
  const t = useTranslations();
  const { close } = useDialog();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<AccessCandidate | null>(preset ?? null);
  const [role, setRole] = useState<string>(preset?.userRole ?? "EMPLOYE");
  // Compte sans fiche employé (direction, prestataire) : même fenêtre, réservé au directeur général.
  const [withoutRecord, setWithoutRecord] = useState(false);
  const [result, setResult] = useState<{ password: string; login: string; name: string } | null>(null);
  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q ? people.filter((p) => `${p.lastName} ${p.firstName} ${p.firstName} ${p.matricule} ${p.team ?? ""}`.toLowerCase().includes(q)) : people;
    return list.slice(0, 80);
  }, [people, query]);
  if (result) return <TempPassword password={result.password} login={result.login} name={result.name} />;
  if (withoutRecord) return <NewUserBody employees={[]} dg={dg} />;
  const pick = (p: AccessCandidate) => { setSelected(p); setRole(p.userRole ?? (p.isLeader ? "CHEF_EQUIPE" : "EMPLOYE")); };
  // Un responsable du personnel ne peut ni créer ni modifier un compte de directeur (et inversement selon les règles du serveur).
  const roleLocked = Boolean(selected?.userRole && !dg && (selected.userRole === "DIRECTEUR_GENERAL" || selected.userRole === "RESP_PERSONNEL"));
  return (
    <ActionForm action={saveAccess as never} className="flex flex-col gap-4"
      onSuccess={(r) => { const d = r.data as { password: string | null; login: string }; if (d.password && selected) setResult({ password: d.password, login: d.login, name: `${selected.firstName} ${selected.lastName}` }); else close(); }}>
      {!preset && <div className="space-y-2">
        <label htmlFor="access-search" className="text-sm font-medium">{t("settings.accessWho")}<span className="text-danger"> *</span></label>
        <div className="relative">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden />
          <Input id="access-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("settings.accessSearch")} className="ps-9" autoComplete="off" />
        </div>
        <ul role="listbox" aria-label={t("settings.accessWho")} className="max-h-56 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {found.length === 0 && <li className="px-3 py-4 text-center text-sm text-muted">{t("settings.accessNone")}</li>}
          {found.map((p) => {
            const on = selected?.id === p.id;
            return (
              <li key={p.id} role="option" aria-selected={on}>
                <button type="button" onClick={() => pick(p)}
                  className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-start text-sm hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none", on && "bg-primary-soft")}>
                  <span className={cn("flex h-4 w-4 shrink-0 items-center justify-center rounded-full border", on ? "border-primary-solid bg-primary-solid text-primary-fg" : "border-border")}>
                    {on && <Check className="h-3 w-3" aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{p.lastName} {p.firstName}</span>
                    <span className="block truncate text-xs text-muted">{p.matricule}{p.team ? ` · ${p.team}` : ""}</span>
                  </span>
                  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs", p.userId ? (p.userActive ? "bg-surface-2 text-muted" : "bg-danger-soft text-danger") : "bg-warning-soft text-warning")}>
                    {p.userId ? (p.userActive ? t(`roles.${p.userRole}`) : t("settings.accessDisabled")) : t("settings.accessMissing")}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        {dg && (
          <button type="button" onClick={() => setWithoutRecord(true)} className="text-sm font-medium text-primary-soft-fg underline-offset-2 hover:underline">
            {t("settings.accountWithoutRecordLink")}
          </button>
        )}
      </div>}

      {selected && (
        <div className="space-y-4 rounded-lg border border-border bg-surface-2/50 p-3">
          <input type="hidden" name="employeeId" value={selected.id} />
          <p className="text-sm">{t("settings.loginIs")} <span className="font-mono text-base font-semibold">{selected.matricule}</span>
            <span className="block text-xs text-muted">{t("settings.loginHint")}</span></p>
          <FormField name="role" label={t("common.role")} required>
            <Select id="role" name="role" value={role} onChange={(e) => setRole(e.target.value)} disabled={roleLocked}>
              <option value="EMPLOYE">{t("roles.EMPLOYE")}</option>
              <option value="CHEF_EQUIPE">{t("roles.CHEF_EQUIPE")}</option>
              {(dg || role === "RESP_PERSONNEL") && <option value="RESP_PERSONNEL">{t("roles.RESP_PERSONNEL")}</option>}
              {(dg || role === "DIRECTEUR_GENERAL") && <option value="DIRECTEUR_GENERAL">{t("roles.DIRECTEUR_GENERAL")}</option>}
            </Select>
          </FormField>
          {roleLocked && <input type="hidden" name="role" value={role} />}
          <FormField name="email" label={t("settings.emailOptional")} hint={t("settings.emailOptionalHint")}>
            <Input key={selected.id} id="email" name="email" type="email" autoComplete="off" defaultValue={selected.email ?? ""} />
          </FormField>
          {selected.userId && (
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" name="newPassword" className="mt-0.5 h-4 w-4 accent-[var(--color-primary-solid)]" />
              <span>{t("settings.accessNewPassword")}<span className="block text-xs text-muted">{t("settings.accessNewPasswordHint")}</span></span>
            </label>
          )}
        </div>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={close}>{t("common.cancel")}</Button>
        <SubmitButton disabled={!selected}>{selected?.userId ? t("common.save") : t("settings.accessCreate")}</SubmitButton>
      </div>
    </ActionForm>
  );
}

export function NewUserDialog({ employees, dg, fixedEmployee, variant = "primary", label: customLabel }: {
  employees: { id: string; name: string }[]; dg: boolean; label?: string;
  /** Depuis la fiche d'un employé : le compte est créé pour lui, sans choix de fiche. */
  fixedEmployee?: { id: string; name: string; isLeader: boolean }; variant?: "primary" | "secondary";
}) {
  const t = useTranslations();
  const label = customLabel ?? (fixedEmployee ? t("settings.createAccess") : t("settings.newAccount"));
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
  // Sans liste d'employés (compte de direction sans fiche), seuls les rôles d'administration sont proposés.
  const [role, setRole] = useState(fixedEmployee?.isLeader ? "CHEF_EQUIPE" : !fixedEmployee && employees.length === 0 ? "RESP_PERSONNEL" : "EMPLOYE");
  const staff = role === "CHEF_EQUIPE" || role === "EMPLOYE";
  if (pwd) return <TempPassword password={pwd} />;
  return (
    <ActionForm action={newUser as never} onSuccess={(r) => setPwd((r.data as { password: string }).password)} className="flex flex-col gap-4">
      <FormField name="role" label={t("common.role")} required>
        <Select id="role" name="role" value={role} onChange={(e) => setRole(e.target.value)}>
          {(fixedEmployee || employees.length > 0) && <option value="EMPLOYE">{t("roles.EMPLOYE")}</option>}
          {(fixedEmployee || employees.length > 0) && <option value="CHEF_EQUIPE">{t("roles.CHEF_EQUIPE")}</option>}
          {dg && <option value="RESP_PERSONNEL">{t("roles.RESP_PERSONNEL")}</option>}
          {dg && <option value="DIRECTEUR_GENERAL">{t("roles.DIRECTEUR_GENERAL")}</option>}
        </Select>
      </FormField>
      {fixedEmployee ? <input type="hidden" name="employeeId" value={fixedEmployee.id} /> : employees.length === 0 ? null : (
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

export function ResetPasswordButton({ id, name, triggerClassName }: { id: string; name: string; triggerClassName?: string }) {
  const t = useTranslations();
  return (
    <Dialog title={t("settings.resetTitle", { name })} description={t("settings.resetHint")} size="sm"
      trigger={(open) => <button type="button" onClick={open} className={triggerClassName ?? buttonClass("ghost", "sm")}><KeyRound className="h-4 w-4" />{t("settings.reset")}</button>}>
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
export function ShowTempPasswordButton({ id, name, triggerClassName }: { id: string; name: string; triggerClassName?: string }) {
  const t = useTranslations();
  return (
    <Dialog size="sm" title={t("settings.tempTitle", { name })} description={t("settings.tempHint")}
      trigger={(open) => <button type="button" onClick={open} className={triggerClassName ?? buttonClass("ghost", "sm")}><Eye className="h-4 w-4" />{t("settings.tempShow")}</button>}>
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
