import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CalendarCheck, FilePlus2, MessagesSquare, Paperclip, Pencil, Phone, ShieldAlert, Inbox } from "lucide-react";
import { assertEmployeeAccess, isAdmin, requireUser, AppError } from "@/server/auth/rbac";
import { eq, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { getEmployee } from "@/server/services/employees";
import { employeeDossier } from "@/server/services/discipline";
import { employeeMonthBalance } from "@/server/services/requests";
import { getSettings } from "@/server/services/settings";
import { indicativeLeaveBalance, todayNdjamena } from "@/server/services/rules";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, Avatar, Empty, PageHeader, Tabs } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { ActionDialog } from "@/components/ui/action-dialog";
import { NewUserDialog, ResetPasswordButton, ShowTempPasswordButton } from "@/app/(app)/settings/settings-forms";
import { PresenceLabel } from "@/components/app/presence";
import { DeactivateDialog, DeleteEmployeeDialog, DisciplinaryDialog, UnjustifiedDialog } from "@/components/app/employee-actions";
import { absenceTone, positionLabel, requestTone, statusTone } from "@/components/app/labels";
import { reactivate } from "@/server/controllers/employees";
import { removeUnjustifiedAction } from "@/server/controllers/discipline";
import { fmtDate, fmtDateTime, fmtNum, initials } from "@/lib/utils";

const TABS = ["permissions", "unjustified", "warnings", "suspensions", "rest", "info"] as const;

export default async function EmployeePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  try { await assertEmployeeAccess(user, id); } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  const admin = isAdmin(user.role);
  const t = await getTranslations();
  const today = todayNdjamena();
  const [row, dossier, settings, month, [account]] = await Promise.all([
    getEmployee(id), employeeDossier(id, admin), getSettings(),
    employeeMonthBalance(id, Number(today.slice(0, 4)), Number(today.slice(5, 7))),
    db.select({ id: schema.users.id, role: schema.users.role, isActive: schema.users.isActive, email: schema.users.email,
      lastSeenAt: schema.users.lastSeenAt, presenceStatus: schema.users.presenceStatus, presenceNote: schema.users.presenceNote,
      mustChangePassword: schema.users.mustChangePassword, hasTemp: sql<boolean>`${schema.users.tempPasswordEnc} is not null`, lockedUntil: schema.users.lockedUntil })
      .from(schema.users).where(eq(schema.users.employeeId, id)),
  ]);
  if (!row) notFound();
  const e = row.e;
  // RG19 — solde indicatif sur l'année civile en cours.
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const leave = indicativeLeaveBalance(e.hireDate > yearStart ? e.hireDate : yearStart, today, dossier.leaveTaken);
  // RG25 : les éléments disciplinaires (avertissements, mises à pied, absences non justifiées) restent réservés aux administrateurs.
  const tabs = TABS.filter((k) => admin || (k !== "warnings" && k !== "suspensions" && k !== "unjustified"));
  const sp = await searchParams;
  const tab = (tabs as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "permissions";

  return (
    <>
      <PageHeader title={`${e.firstName} ${e.lastName}`}
        description={account?.isActive ? <PresenceLabel lastSeenAt={account.lastSeenAt} status={account.presenceStatus} note={account.presenceNote} /> : undefined}
        actions={<>
          {account?.isActive && account.id !== user.id && (
            <LinkButton href={`/messages?to=${account.id}`} size="sm" variant="secondary"><MessagesSquare className="h-4 w-4" />{t("messages.writeTo")}</LinkButton>
          )}
          {e.status !== "LEFT" && <LinkButton href={`/requests/new?employee=${e.id}`} size="sm" variant="soft"><FilePlus2 className="h-4 w-4" />{t("requests.new")}</LinkButton>}
          {admin && e.status !== "LEFT" && <>
            {/* Accès à l'application : créé ici pour une personne qui n'en a pas encore. */}
            {!account && <NewUserDialog employees={[]} dg={isAdmin(user.role)} variant="secondary"
              fixedEmployee={{ id: e.id, name: `${e.firstName} ${e.lastName}`, isLeader: e.role === "LEADER" }} />}
            <UnjustifiedDialog employeeId={e.id} today={today} />
            <DisciplinaryDialog employeeId={e.id} today={today} />
            <LinkButton href={`/employees/${e.id}/edit`} size="sm" variant="secondary"><Pencil className="h-4 w-4" />{t("common.edit")}</LinkButton>
            <DeactivateDialog id={e.id} today={today} />
          </>}
          {admin && e.status === "LEFT" && <ActionDialog label={t("employees.reactivate")} title={t("employees.reactivate")} description={t("employees.reactivateHint")}
            action={reactivate} hidden={{ id: e.id }} confirmLabel={t("employees.reactivate")} />}
          {admin && account?.id !== user.id && <DeleteEmployeeDialog id={e.id} matricule={e.matricule} name={`${e.firstName} ${e.lastName}`} />}
        </>} />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardBody className="flex items-start gap-4">
            <Avatar text={initials(e.firstName, e.lastName)} src={row.hasPhoto ? `/api/employees/${e.id}/photo` : null} className="h-20 w-20 text-base" />
            <div className="min-w-0 space-y-1.5">
              <p className="text-sm text-muted tabular">{e.matricule}{e.altName ? ` · ${e.altName}` : ""}</p>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone={statusTone[e.status]}>{t(`employeeStatus.${e.status}`)}</Badge>
                {e.role === "LEADER" && <Badge tone="primary">{t("employeeRole.LEADER")}</Badge>}
                {e.isDemo && <Badge>{t("common.demo")}</Badge>}
              </div>
              <p className="text-sm">{positionLabel(t, t.has, row.positionCode, row.positionName)} · {row.teamName ?? t("employees.noTeam")}</p>
              {e.phone && <p className="flex items-center gap-1.5 text-sm text-muted tabular"><Phone className="h-3.5 w-3.5" aria-hidden />{e.phone}</p>}
              {e.email && <p className="truncate text-sm text-muted">{e.email}</p>}
              <p className="text-sm text-muted">{t("employees.restWeekday")} : {e.restWeekday ? t(`weekday.${e.restWeekday}`) : "—"} · {t("employees.contract")} : {e.contractType ? t(`contract.${e.contractType}`) : t("employees.contractPending")}</p>
              {!row.hasPhoto && admin && <p className="text-xs text-warning">{t("employees.photoMissing")}</p>}
            </div>
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title={t("employees.thisMonth")} />
          <div className="grid grid-cols-2 divide-border sm:grid-cols-4 sm:divide-x rtl:sm:divide-x-reverse">
            {[
              [t("counters.quota"), month.quota], [t("counters.rest"), month.rest], [t("counters.absent"), fmtNum(month.absent)], [t("counters.balance"), fmtNum(month.balance)],
            ].map(([k, v]) => (
              <div key={String(k)} className="px-5 py-4"><p className="text-xs text-muted">{k}</p><p className="mt-1 text-2xl font-semibold tabular">{v}</p></div>
            ))}
          </div>
          <div className="grid gap-3 border-t border-border px-5 py-3 text-sm text-muted sm:grid-cols-2">
            <p>{t("counters.leave", { balance: leave.balance, acquired: leave.acquired, taken: fmtNum(leave.taken) })}</p>
            <p>{t("counters.family", { used: fmtNum(dossier.familyUsed), cap: settings.familyEventCapDays })}</p>
          </div>
        </Card>
      </div>

      {/* Accès à l'application : ce que l'administrateur remet à la personne (identifiant et mot de passe provisoire). */}
      {admin && account && e.status !== "LEFT" && (
        <Card className="mt-6">
          <CardHeader title={t("employees.accessTitle")} />
          <CardBody className="space-y-4">
            {account.mustChangePassword && account.isActive && <Alert tone="info">{t("employees.accessHint")}</Alert>}
            <dl className="grid gap-x-8 gap-y-3 text-sm sm:grid-cols-3">
              <div><dt className="text-muted">{t("employees.loginId")}</dt>
                <dd className="mt-0.5 font-mono text-base font-semibold tracking-wide select-all">{e.matricule}</dd>
                <dd className="text-xs text-muted">{t("employees.loginAlt", { email: account.email })}</dd></div>
              <div><dt className="text-muted">{t("employees.password")}</dt>
                <dd className="mt-0.5 font-medium">{!account.isActive ? t("employees.accountDisabled")
                  : account.mustChangePassword ? t("employees.passwordTemp") : t("employees.passwordPersonal")}</dd>
                {account.lockedUntil && account.lockedUntil > new Date() && <dd className="text-xs text-danger">{t("employees.accountLocked", { time: fmtDateTime(account.lockedUntil) })}</dd>}</div>
              <div><dt className="text-muted">{t("employees.accessRole")}</dt><dd className="mt-0.5 font-medium">{t(`roles.${account.role}`)}</dd></div>
            </dl>
            {account.isActive && account.id !== user.id && (
              <div className="flex flex-wrap gap-2">
                {account.mustChangePassword && account.hasTemp && <ShowTempPasswordButton id={account.id} name={`${e.firstName} ${e.lastName}`} />}
                <ResetPasswordButton id={account.id} name={`${e.firstName} ${e.lastName}`} />
              </div>
            )}
          </CardBody>
        </Card>
      )}

      <Card className="mt-6">
        <div className="px-3 pt-1">
          <Tabs label={t("common.tabs")} active={tab} items={tabs.map((k) => ({
            key: k, label: t(`employees.tab.${k}`), href: `/employees/${e.id}?tab=${k}`,
            count: k === "permissions" ? dossier.requests.length : k === "unjustified" ? dossier.unjustified.length : k === "warnings" ? dossier.warnings.length : k === "suspensions" ? dossier.suspensions.length : undefined,
          }))} />
        </div>
        {tab === "permissions" && (dossier.requests.length === 0 ? <Empty icon={Inbox} title={t("requests.empty")} /> : (
          <Table>
            <thead><tr><Th>{t("common.number")}</Th><Th>{t("common.type")}</Th><Th>{t("requests.period")}</Th><Th>{t("common.days")}</Th><Th>{t("common.status")}</Th><Th>{t("common.reason")}</Th></tr></thead>
            <tbody>{dossier.requests.map((r) => (
              <Tr key={r.id}>
                <Td className="tabular text-muted"><Link href={`/requests?focus=${r.id}`} className="hover:text-primary">{r.number}</Link></Td>
                <Td><Badge tone={absenceTone[r.type]}>{t(`absenceType.${r.type}`)}</Badge>{r.isRegularization && <Badge className="ms-1">{t("requests.regularization")}</Badge>}</Td>
                <Td className="tabular whitespace-nowrap">{fmtDate(r.startDate)}{r.endDate !== r.startDate && ` – ${fmtDate(r.endDate)}`}{r.halfDay && " (½)"}</Td>
                <Td className="tabular">{fmtNum(r.days)}</Td>
                <Td><Badge tone={requestTone[r.status]}>{t(`requestStatus.${r.status}`)}</Badge></Td>
                <Td className="max-w-xs truncate text-muted">{r.reason}{r.attachmentId && (admin || r.type !== "SICKNESS") && <a href={`/api/attachments/${r.attachmentId}`} className="ms-2 inline-flex items-center text-primary" target="_blank" rel="noopener" aria-label={t("requests.proof")}><Paperclip className="h-3.5 w-3.5" /></a>}</Td>
              </Tr>))}</tbody>
          </Table>
        ))}
        {tab === "unjustified" && (dossier.unjustified.length === 0 ? <Empty icon={CalendarCheck} title={t("discipline.noUnjustified")} /> : (
          <Table>
            <thead><tr><Th>{t("common.date")}</Th><Th>{t("discipline.note")}</Th><Th>{t("common.recordedOn")}</Th>{admin && <Th />}</tr></thead>
            <tbody>{dossier.unjustified.map((a) => (
              <Tr key={a.id}>
                <Td className="tabular">{fmtDate(a.date)}</Td><Td className="text-muted">{a.note ?? "—"}</Td><Td className="tabular text-muted">{fmtDateTime(a.createdAt)}</Td>
                {admin && <Td className="text-end"><ActionDialog label={t("common.remove")} title={t("discipline.removeTitle")} description={t("discipline.removeHint")}
                  action={removeUnjustifiedAction} hidden={{ id: a.id }} confirmLabel={t("common.remove")} confirmVariant="danger" variant="ghost" reason={{ label: t("common.reason"), required: true }} /></Td>}
              </Tr>))}</tbody>
          </Table>
        ))}
        {(tab === "warnings" || tab === "suspensions") && admin && (() => {
          const list = tab === "warnings" ? dossier.warnings : dossier.suspensions;
          return list.length === 0 ? <Empty icon={ShieldAlert} title={t("discipline.none")} /> : (
            <Table>
              <thead><tr><Th>{t("discipline.factsDate")}</Th>{tab === "suspensions" && <Th>{t("requests.period")}</Th>}<Th>{t("discipline.ruleArticle")}</Th><Th>{t("discipline.procedure")}</Th><Th>{t("common.reason")}</Th></tr></thead>
              <tbody>{list.map((d) => (
                <Tr key={d.id}>
                  <Td className="tabular">{fmtDate(d.factsDate)}</Td>
                  {tab === "suspensions" && <Td className="tabular whitespace-nowrap">{fmtDate(d.startDate)} – {fmtDate(d.endDate)}{d.conservatory && <Badge tone="warning" className="ms-1">{t("discipline.conservatoryShort")}</Badge>}</Td>}
                  <Td>{d.ruleArticle ?? "—"}</Td>
                  <Td className="text-xs text-muted tabular">{t("discipline.interview")}: {fmtDate(d.interviewDate)}<br />{t("discipline.notified")}: {fmtDate(d.notificationDate)}</Td>
                  <Td className="max-w-sm text-muted">{d.reason}{d.attachmentId && <a href={`/api/attachments/${d.attachmentId}`} className="ms-2 inline-flex items-center text-primary" target="_blank" rel="noopener" aria-label={t("discipline.letter")}><Paperclip className="h-3.5 w-3.5" /></a>}</Td>
                </Tr>))}</tbody>
            </Table>
          );
        })()}
        {tab === "rest" && (
          <CardBody>
            {dossier.restUpcoming.length === 0 ? <p className="text-sm text-muted">{t("employees.noRest")}</p> : (
              <ul className="flex flex-wrap gap-2">
                {dossier.restUpcoming.slice().reverse().map((d) => <li key={d}><Badge tone={d >= today ? "info" : "neutral"} className="tabular">{fmtDate(d)}</Badge></li>)}
              </ul>
            )}
            <p className="mt-4 text-xs text-muted">{t("employees.restHint")}</p>
          </CardBody>
        )}
        {tab === "info" && (
          <CardBody>
            <dl className="grid gap-x-8 gap-y-4 text-sm sm:grid-cols-2">
              {[
                [t("employees.hireDate"), fmtDate(e.hireDate)], [t("employees.contract"), t(`contract.${e.contractType}`)],
                [t("employees.sex"), e.sex === "F" ? t("employees.female") : e.sex === "M" ? t("employees.male") : "—"],
                [t("employees.emergency"), e.emergencyContact ?? "—"],
                ...(e.status === "LEFT" ? [[t("employees.exitDate"), fmtDate(e.exitDate)], [t("employees.exitReason"), e.exitReason ?? "—"]] : []),
                [t("common.updatedAt"), fmtDateTime(e.updatedAt)],
                ...(admin ? [[t("employees.access"), account
                  ? `${t(`roles.${account.role}`)} · ${t("employees.loginId")} : ${e.matricule} · ${account.isActive ? t("employees.accountActive") : t("employees.accountDisabled")}`
                  : t("employees.noAccess")]] : []),
              ].map(([k, v]) => <div key={k}><dt className="text-muted">{k}</dt><dd className="mt-0.5 font-medium">{v}</dd></div>)}
            </dl>
          </CardBody>
        )}
      </Card>
    </>
  );
}
