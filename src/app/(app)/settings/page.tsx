import { and, asc, isNull, ne, sql } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { KeyRound, Trash2, CalendarPlus } from "lucide-react";
import { db, schema } from "@/server/db";
import { isAdmin, requireAdminPage } from "@/server/auth/rbac";
import { accessCandidates, demoCount, listUsers, pendingResets, recentLogins } from "@/server/services/users";
import { getSettings } from "@/server/services/settings";
import { listPositions } from "@/server/services/teams";
import { todayNdjamena } from "@/server/services/rules";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, Empty, PageHeader, Tabs } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { ActionDialog } from "@/components/ui/action-dialog";
import { PresenceDot } from "@/components/app/presence";
import { AccessDialog, BulkAccessDialog, PendingAccessDialog, ShowTempPasswordButton, HolidayForm, NewPositionForm, NewUserDialog, PositionForm, ResetPasswordButton, SettingsForm } from "./settings-forms";
import { deleteHoliday, purgeDemoAction, toggleUser } from "@/server/controllers/settings";
import { positionLabel } from "@/components/app/labels";
import { fmtDate, fmtDateTime } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("settings") };
}
const TABS = ["accounts", "resets", "holidays", "positions", "parameters", "logins", "demo"] as const;

export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const user = await requireAdminPage();
  const t = await getTranslations();
  // RG34 : droits identiques pour le Responsable du personnel et le Directeur général.
  const dg = isAdmin(user.role);
  const sp = await searchParams;
  const tab = (TABS as readonly string[]).includes(sp.tab ?? "") ? sp.tab! : "accounts";
  const resets = await pendingResets();
  return (
    <>
      <PageHeader title={t("nav.settings")} description={t("settings.subtitle")} />
      <Card>
        <div className="px-3 pt-1"><Tabs label={t("common.tabs")} active={tab} items={TABS.map((k) => ({ key: k, label: t(`settings.tab.${k}`), href: `/settings?tab=${k}`, count: k === "resets" ? resets.length : undefined }))} /></div>
        {tab === "accounts" && await Accounts(user.id, dg)}
        {tab === "resets" && (resets.length === 0 ? <Empty icon={KeyRound} title={t("settings.noResets")} /> : (
          <Table><thead><tr><Th>{t("common.user")}</Th><Th>{t("settings.email")}</Th><Th>{t("common.date")}</Th><Th /></tr></thead>
            <tbody>{resets.map((r) => (
              <Tr key={r.id}><Td className="font-medium">{r.displayName ?? "—"}</Td><Td className="text-muted">{r.email}</Td><Td className="tabular text-muted">{fmtDateTime(r.createdAt)}</Td>
                <Td className="text-end">{r.userId && (dg || r.role === "CHEF_EQUIPE" || r.role === "EMPLOYE") && <ResetPasswordButton id={r.userId} name={r.displayName ?? r.email} />}</Td></Tr>
            ))}</tbody></Table>
        ))}
        {tab === "holidays" && await Holidays()}
        {tab === "positions" && await Positions(dg)}
        {tab === "parameters" && await Parameters(dg)}
        {tab === "logins" && await Logins()}
        {tab === "demo" && await Demo(dg)}
      </Card>
    </>
  );
}

async function Accounts(selfId: string, dg: boolean) {
  const t = await getTranslations();
  const [users, emps, people] = await Promise.all([
    listUsers(),
    db.select({ id: schema.employees.id, name: sql<string>`${schema.employees.lastName} || ' ' || ${schema.employees.firstName} || ' · ' || ${schema.employees.matricule}` })
      .from(schema.employees).leftJoin(schema.users, sql`${schema.users.employeeId} = ${schema.employees.id}`)
      .where(and(ne(schema.employees.status, "LEFT"), isNull(schema.users.id))).orderBy(asc(schema.employees.lastName)),
    accessCandidates(),
  ]);
  const now = new Date();
  return (
    <>
      <div className="flex flex-wrap justify-end gap-2 border-b border-border p-4">
        <PendingAccessDialog count={users.filter((u) => u.hasTemp && u.mustChangePassword && u.isActive && u.id !== selfId && (dg || u.role === "CHEF_EQUIPE" || u.role === "EMPLOYE")).length} />
        <BulkAccessDialog missing={emps.length} />
        {/* Compte sans fiche employé (direction, prestataire) : réservé au directeur général. */}
        {dg && <NewUserDialog employees={[]} dg={dg} variant="secondary" label={t("settings.accountWithoutRecord")} />}
        <AccessDialog people={people} dg={dg} />
      </div>
      <Table>
        <thead><tr><Th>{t("common.user")}</Th><Th>{t("common.role")}</Th><Th>{t("common.team")}</Th><Th>{t("settings.lastLogin")}</Th><Th>{t("common.status")}</Th><Th /></tr></thead>
        <tbody>{users.map((u) => {
          const manageable = u.id !== selfId && (dg || u.role === "CHEF_EQUIPE" || u.role === "EMPLOYE");
          return (
            <Tr key={u.id}>
              <Td>
                <span className="flex items-center gap-2 font-medium"><PresenceDot lastSeenAt={u.lastSeenAt} status={u.presenceStatus} />{u.displayName}</span>
                <span className="block text-xs text-muted">{t("settings.login")} : <span className="font-mono">{u.matricule ?? u.email}</span></span>
              </Td>
              <Td><Badge tone={u.role === "CHEF_EQUIPE" || u.role === "EMPLOYE" ? "neutral" : "primary"}>{t(`roles.${u.role}`)}</Badge></Td>
              <Td>{u.teamName ?? <span className="text-muted">—</span>}</Td>
              <Td className="tabular text-muted">{fmtDateTime(u.lastLoginAt)}</Td>
              <Td className="space-x-1 rtl:space-x-reverse">
                <Badge tone={u.isActive ? "success" : "neutral"}>{u.isActive ? t("common.active") : t("common.inactive")}</Badge>
                {u.lockedUntil && u.lockedUntil > now && <Badge tone="danger">{t("settings.locked")}</Badge>}
                {u.mustChangePassword && <Badge tone="warning">{t("settings.mustChange")}</Badge>}
              </Td>
              <Td className="text-end">{manageable && (
                <div className="flex justify-end gap-1">
                  {u.hasTemp && u.mustChangePassword && <ShowTempPasswordButton id={u.id} name={u.displayName} />}
                  <ResetPasswordButton id={u.id} name={u.displayName} />
                  <ActionDialog label={u.isActive ? t("settings.disable") : t("settings.enable")} title={u.isActive ? t("settings.disableTitle", { name: u.displayName }) : t("settings.enableTitle", { name: u.displayName })}
                    action={toggleUser} hidden={{ id: u.id, active: String(!u.isActive) }} confirmLabel={u.isActive ? t("settings.disable") : t("settings.enable")}
                    confirmVariant={u.isActive ? "danger" : "primary"} variant="ghost" size="sm" />
                </div>
              )}</Td>
            </Tr>
          );
        })}</tbody>
      </Table>
    </>
  );
}

async function Holidays() {
  const t = await getTranslations();
  const year = todayNdjamena().slice(0, 4);
  const rows = await db.select().from(schema.holidays).where(sql`${schema.holidays.date} >= ${`${Number(year) - 1}-01-01`}`).orderBy(asc(schema.holidays.date));
  return (
    <CardBody className="space-y-5">
      <Alert tone="info">{t("settings.holidaysHint")}</Alert>
      <HolidayForm icon={<CalendarPlus className="h-4 w-4" />} />
      <Table className="rounded-lg border border-border">
        <thead><tr><Th>{t("common.date")}</Th><Th>{t("settings.holidayName")}</Th><Th>{t("settings.holidayOff")}</Th><Th /></tr></thead>
        <tbody>{rows.map((h) => (
          <Tr key={h.date}><Td className="tabular">{fmtDate(h.date)}</Td><Td>{h.name}</Td><Td>{h.isOff ? <Badge tone="info">{t("common.yes")}</Badge> : <Badge>{t("common.no")}</Badge>}</Td>
            <Td className="text-end"><ActionDialog label="" icon={<Trash2 className="h-4 w-4" />} title={t("settings.deleteHoliday", { name: h.name })} action={deleteHoliday} hidden={{ date: h.date }}
              confirmLabel={t("common.remove")} confirmVariant="danger" variant="ghost" size="icon" /></Td></Tr>
        ))}</tbody>
      </Table>
    </CardBody>
  );
}

async function Positions(dg: boolean) {
  const t = await getTranslations();
  const rows = await listPositions();
  return (
    <CardBody className="space-y-3">
      <p className="text-sm text-muted">{t("settings.positionsHint")}</p>
      {rows.map((p) => <PositionForm key={p.id} id={p.id} code={p.code} label={positionLabel(t, t.has, p.code, p.name)} name={p.name} minStaff={p.minStaff} disabled={!dg} active={p.isActive} />)}
      {dg && <NewPositionForm />}
    </CardBody>
  );
}

async function Parameters(dg: boolean) {
  const t = await getTranslations();
  const s = await getSettings();
  return (
    <CardBody>
      <SettingsForm values={s} disabled={!dg} />
      {!dg && <div className="mt-4"><Alert tone="info">{t("settings.dgOnly")}</Alert></div>}
    </CardBody>
  );
}

async function Logins() {
  const t = await getTranslations();
  const rows = await recentLogins(100);
  return (
    <Table>
      <thead><tr><Th>{t("common.date")}</Th><Th>{t("settings.email")}</Th><Th>{t("settings.ip")}</Th><Th>{t("common.result")}</Th></tr></thead>
      <tbody>{rows.map((r) => (
        <Tr key={r.id}><Td className="tabular text-muted">{fmtDateTime(r.createdAt)}</Td><Td>{r.email}</Td><Td className="tabular text-muted">{r.ip ?? "—"}</Td>
          <Td><Badge tone={r.success ? "success" : "danger"}>{r.success ? t("settings.loginOk") : t("settings.loginFail")}</Badge></Td></Tr>
      ))}</tbody>
    </Table>
  );
}

async function Demo(dg: boolean) {
  const t = await getTranslations();
  const n = await demoCount();
  return (
    <CardBody className="space-y-4">
      <CardHeader className="border-0 px-0 pt-0" title={t("settings.demoTitle")} description={t("settings.demoText", { n })} />
      {n > 0 && dg && <ActionDialog label={t("settings.demoPurge")} title={t("settings.demoPurge")} description={t("settings.demoPurgeHint")} action={purgeDemoAction}
        hidden={{ confirm: "OK" }} confirmLabel={t("settings.demoPurge")} confirmVariant="danger" variant="danger" icon={<Trash2 className="h-4 w-4" />} />}
      {!dg && <Alert tone="info">{t("settings.dgOnly")}</Alert>}
    </CardBody>
  );
}
