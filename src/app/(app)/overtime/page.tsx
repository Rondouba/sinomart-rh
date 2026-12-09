import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Check, ChevronLeft, ChevronRight, Clock } from "lucide-react";
import { isAdmin, requireUser } from "@/server/auth/rbac";
import { listOvertime, OVERTIME_LOOKBACK_DAYS } from "@/server/services/overtime";
import { listEmployees } from "@/server/services/employees";
import { addDays, shiftMonth, todayNdjamena } from "@/server/services/rules";
import { Card, CardBody } from "@/components/ui/card";
import { Empty, PageHeader, Tabs } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { buttonClass } from "@/components/ui/button";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { ActionDialog } from "@/components/ui/action-dialog";
import { requestTone } from "@/components/app/labels";
import { approveOvertime, cancelOvertimeEntry, rejectOvertime } from "@/server/controllers/overtime";
import { fmtDate, fmtDateTime, fmtNum } from "@/lib/utils";
import { OvertimeForm } from "./overtime-form";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("overtime") };
}
const STATUSES = ["ALL", "PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const;

export default async function OvertimePage({ searchParams }: { searchParams: Promise<{ month?: string; status?: string }> }) {
  const user = await requireUser();
  const [t, locale] = await Promise.all([getTranslations(), getLocale()]);
  const sp = await searchParams;
  const today = todayNdjamena();
  const mm = sp.month?.match(/^(\d{4})-(\d{2})$/);
  const y = mm ? Number(mm[1]) : Number(today.slice(0, 4));
  const m = mm && Number(mm[2]) >= 1 && Number(mm[2]) <= 12 ? Number(mm[2]) : Number(today.slice(5, 7));
  const status = (STATUSES as readonly string[]).includes(sp.status ?? "") ? sp.status! : "ALL";
  const mp = (a: { y: number; m: number }) => `${a.y}-${String(a.m).padStart(2, "0")}`;
  const admin = isAdmin(user.role);
  const employee = user.role === "EMPLOYE";
  const [rows, all, staff] = await Promise.all([
    listOvertime(user, y, m, status === "ALL" ? undefined : status),
    status === "ALL" ? Promise.resolve(null) : listOvertime(user, y, m),
    employee ? Promise.resolve([]) : listEmployees(user, {}),
  ]);
  const monthRows = all ?? rows;
  // Total validé par employé sur le mois.
  const totals = new Map<string, { name: string; team: string | null; hours: number }>();
  for (const r of monthRows) if (r.status === "APPROVED") {
    const cur = totals.get(r.employeeId) ?? { name: `${r.lastName} ${r.firstName}`, team: r.teamName, hours: 0 };
    cur.hours += Number(r.hours); totals.set(r.employeeId, cur);
  }
  const pending = monthRows.filter((r) => r.status === "PENDING").reduce((s, r) => s + Number(r.hours), 0);
  const approved = [...totals.values()].reduce((s, v) => s + v.hours, 0);
  const choices = staff.filter((e) => e.status !== "LEFT").map((e) => ({ id: e.id, label: `${e.lastName} ${e.firstName} · ${e.matricule}` }));
  const monthLabel = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, 1)));
  const h = (n: number) => `${fmtNum(n)} h`;

  return (
    <>
      <PageHeader title={employee ? t("overtime.myTitle") : t("nav.overtime")} description={t("overtime.subtitle")}
        actions={<div className="flex items-center gap-1 rounded-lg border border-border bg-surface p-1">
          <Link href={`/overtime?month=${mp(shiftMonth(y, m, -1))}&status=${status}`} className={buttonClass("ghost", "icon")} aria-label={t("common.previous")}><ChevronLeft className="h-4 w-4 rtl:rotate-180" /></Link>
          <span className="px-2 text-sm font-medium capitalize">{monthLabel}</span>
          <Link href={`/overtime?month=${mp(shiftMonth(y, m, 1))}&status=${status}`} className={buttonClass("ghost", "icon")} aria-label={t("common.next")}><ChevronRight className="h-4 w-4 rtl:rotate-180" /></Link>
        </div>} />

      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <Card><CardBody><p className="text-sm text-muted">{t("overtime.approvedTotal")}</p><p className="text-2xl font-semibold tabular">{h(approved)}</p></CardBody></Card>
        <Card><CardBody><p className="text-sm text-muted">{t("overtime.pendingTotal")}</p><p className="text-2xl font-semibold tabular">{h(pending)}</p></CardBody></Card>
      </div>

      {!employee && (
        <Card className="mb-4"><CardBody>
          <h2 className="mb-1 font-semibold">{t("overtime.new")}</h2>
          <p className="mb-3 text-sm text-muted">{admin ? t("overtime.newHintAdmin") : t("overtime.newHint", { days: OVERTIME_LOOKBACK_DAYS })}</p>
          <OvertimeForm employees={choices} min={addDays(today, -OVERTIME_LOOKBACK_DAYS)} max={today} />
        </CardBody></Card>
      )}

      <Card>
        <div className="px-3 pt-1"><Tabs label={t("common.tabs")} active={status} items={STATUSES.map((s) => ({ key: s, label: s === "ALL" ? t("common.all") : t(`overtime.status.${s}`), href: `/overtime?month=${mp({ y, m })}&status=${s}` }))} /></div>
        {rows.length === 0 ? <Empty icon={Clock} title={t("overtime.empty")} description={t("overtime.emptyHint")} /> : (
          <Table>
            <thead><tr><Th>{t("overtime.date")}</Th><Th>{t("common.employee")}</Th><Th className="text-center">{t("overtime.hours")}</Th><Th>{t("overtime.reason")}</Th><Th>{t("common.status")}</Th><Th>{t("requests.decision")}</Th><Th /></tr></thead>
            <tbody>{rows.map((r) => {
              const canCancel = (r.status === "PENDING" && (admin || r.requestedBy === user.id)) || (r.status === "APPROVED" && admin);
              return (
                <Tr key={r.id}>
                  <Td className="tabular whitespace-nowrap">{fmtDate(r.date)}</Td>
                  <Td><span className="font-medium">{r.lastName} {r.firstName}</span><span className="block text-xs text-muted">{r.matricule} · {r.teamName ?? "—"}</span></Td>
                  <Td className="text-center font-semibold tabular">{h(Number(r.hours))}</Td>
                  <Td><p className="max-w-[260px] truncate text-sm" title={r.reason}>{r.reason}</p></Td>
                  <Td><Badge tone={requestTone[r.status]}>{t(`overtime.status.${r.status}`)}</Badge></Td>
                  <Td className="text-xs text-muted">
                    {r.decidedAt ? <>{r.deciderName}<br /><span className="tabular">{fmtDateTime(r.decidedAt)}</span></> : <>{t("requests.by", { name: r.requesterName })}<br /><span className="tabular">{fmtDateTime(r.createdAt)}</span></>}
                    {r.decisionComment && <span className="block max-w-[200px] truncate" title={r.decisionComment}>« {r.decisionComment} »</span>}
                  </Td>
                  <Td className="text-end"><div className="flex justify-end gap-1">
                    {admin && r.status === "PENDING" && <>
                      <ActionDialog label={t("approvals.reject")} title={t("overtime.rejectTitle")} action={rejectOvertime} hidden={{ id: r.id }}
                        confirmLabel={t("approvals.reject")} confirmVariant="danger" variant="ghost" size="sm" reason={{ label: t("common.reason"), required: true }} />
                      <ActionDialog label={t("approvals.approve")} title={t("overtime.approveTitle")} description={t("overtime.approveHint", { name: `${r.firstName} ${r.lastName}`, hours: fmtNum(Number(r.hours)), date: fmtDate(r.date) })}
                        action={approveOvertime} hidden={{ id: r.id }} confirmLabel={t("approvals.approve")} confirmVariant="success" variant="success" size="sm" icon={<Check className="h-4 w-4" />} />
                    </>}
                    {canCancel && <ActionDialog label={t("requests.cancel")} title={t("overtime.cancelTitle")} action={cancelOvertimeEntry} hidden={{ id: r.id }}
                      confirmLabel={t("requests.cancel")} confirmVariant="danger" variant="ghost" size="sm" reason={r.status === "APPROVED" ? { label: t("common.reason"), required: true } : undefined} />}
                  </div></Td>
                </Tr>
              );
            })}</tbody>
          </Table>
        )}
      </Card>

      {!employee && totals.size > 0 && (
        <Card className="mt-4">
          <CardBody className="pb-0"><h2 className="font-semibold">{t("overtime.byEmployee")}</h2></CardBody>
          <Table>
            <thead><tr><Th>{t("common.employee")}</Th><Th>{t("common.team")}</Th><Th className="text-center">{t("overtime.approvedHours")}</Th></tr></thead>
            <tbody>{[...totals.values()].sort((a, b) => b.hours - a.hours).map((v) => (
              <Tr key={v.name}><Td className="font-medium">{v.name}</Td><Td>{v.team ?? "—"}</Td><Td className="text-center font-semibold tabular">{h(v.hours)}</Td></Tr>
            ))}</tbody>
          </Table>
        </Card>
      )}
    </>
  );
}
