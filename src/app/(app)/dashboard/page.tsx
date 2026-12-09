import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { AlertTriangle, CalendarOff, CheckCircle2, ClipboardList, UserCheck, UserX, Users, ChevronRight, PartyPopper } from "lucide-react";
import { requireUser, isAdmin } from "@/server/auth/rbac";
import { dashboardData } from "@/server/services/dashboard";
import { MySpace } from "./my-space";
import { Card, CardHeader } from "@/components/ui/card";
import { PageHeader, Stat, Empty, Alert } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { absenceTone, positionLabel } from "@/components/app/labels";
import { fmtDate } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("dashboard") };
}

export default async function DashboardPage() {
  const user = await requireUser();
  if (user.role === "EMPLOYE") return <MySpace user={user} />;
  const t = await getTranslations();
  const d = await dashboardData(user);
  const admin = isAdmin(user.role);
  const pos = (code: string | null, name: string | null) => positionLabel(t, t.has, code, name);
  return (
    <>
      <PageHeader
        title={t("dashboard.hello", { name: user.displayName.split(" ")[0] })}
        description={t("dashboard.subtitle", { date: fmtDate(d.today) })}
        actions={<>
          <LinkButton href="/requests/new">{t("requests.new")}</LinkButton>
          {admin && <LinkButton href="/approvals" variant="secondary">{t("nav.approvals")}</LinkButton>}
        </>}
      />
      {d.holiday && <div className="mb-6"><Alert tone="info" title={t("dashboard.holidayToday", { name: d.holiday.name })}><span className="inline-flex items-center gap-1.5"><PartyPopper className="h-4 w-4" />{d.holiday.isOff ? t("dashboard.holidayOff") : t("dashboard.holidayWorked")}</span></Alert></div>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        <Stat label={t("dashboard.totalStaff")} value={d.totals.total} hint={t("dashboard.totalStaffHint")} icon={Users} tone="primary" href="/employees" />
        <Stat label={t("dashboard.expected")} value={d.totals.expected} hint={t("dashboard.expectedHint", { total: d.totals.total })} icon={UserCheck} tone="success" />
        <Stat label={t("dashboard.resting")} value={d.totals.rest} icon={CalendarOff} tone="info" href="/planning" />
        <Stat label={t("dashboard.absent")} value={d.totals.absent} icon={UserX} tone="warning" />
        <Stat label={t("dashboard.pending")} value={d.totals.pending} icon={ClipboardList} tone="primary" href={admin ? "/approvals" : "/requests?status=PENDING"} />
      </div>

      {d.alerts.length > 0 && (
        <Card className="mt-6">
          <CardHeader title={t("dashboard.alerts")} />
          <ul className="divide-y divide-border">
            {d.alerts.map((a, i) => (
              <li key={i}>
                <Link href={a.href} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-surface-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-warning" aria-hidden />
                  <span className="flex-1">{t(`dashboard.alert.${a.kind}`, { ...a.params, position: a.params?.position ? pos(String(a.params.position), String(a.params.position)) : "" })}</span>
                  <ChevronRight className="h-4 w-4 text-muted rtl:rotate-180" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <Card className="xl:col-span-3">
          <CardHeader title={t("dashboard.byPosition")} description={t("dashboard.byPositionHint")} />
          <div className="divide-y divide-border">
            {d.byPosition.map((p) => {
              const pct = p.total ? Math.round((p.expected / p.total) * 100) : 0;
              return (
                <div key={p.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-medium">{pos(p.code, p.name)}</p>
                    <div className="flex items-center gap-2 text-sm">
                      {p.below && <Badge tone="danger">{t("dashboard.belowMin", { min: p.minStaff })}</Badge>}
                      <span className="tabular text-muted">{t("dashboard.expectedOf", { expected: p.expected, total: p.total })}</span>
                    </div>
                  </div>
                  <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={pos(p.code, p.name)}>
                    <div className={`h-full rounded-full ${p.below ? "bg-danger" : "bg-primary"}`} style={{ width: `${pct}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-muted tabular">{t("dashboard.restAbsent", { rest: p.rest, absent: p.absent })}</p>
                </div>
              );
            })}
            {d.byPosition.length === 0 && <Empty icon={Users} title={t("dashboard.noStaff")} />}
          </div>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title={t("dashboard.absencesToday")} />
          {d.absentList.length === 0 ? <Empty icon={CheckCircle2} title={t("dashboard.noAbsence")} /> : (
            <ul className="divide-y divide-border">
              {d.absentList.map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <div className="min-w-0">
                    <Link href={`/employees/${a.id}`} className="block truncate text-sm font-medium hover:text-primary">{a.firstName} {a.lastName}</Link>
                    <p className="truncate text-xs text-muted">{a.teamName ?? "—"}</p>
                  </div>
                  <Badge tone={absenceTone[a.type]}>{t(`absenceType.${a.type}`)}{a.amount < 1 ? ` · ½` : ""}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}
