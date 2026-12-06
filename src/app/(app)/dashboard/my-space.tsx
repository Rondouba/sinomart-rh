import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { CalendarCheck2, CalendarOff, ClipboardList, MessagesSquare, Scale } from "lucide-react";
import type { CurrentUser } from "@/server/auth/session";
import { myDashboard } from "@/server/services/self-service";
import { addDays } from "@/server/services/rules";
import { withdrawRestWish } from "@/server/controllers/self";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Alert, Empty, PageHeader, Stat } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { ActionDialog } from "@/components/ui/action-dialog";
import { requestTone, wishTone } from "@/components/app/labels";
import { fmtDate, fmtNum } from "@/lib/utils";
import { RestWishForm } from "./rest-wish-form";

/** Espace personnel d'un employé : son mois, ses repos à venir, ses demandes et ses souhaits de repos. */
export async function MySpace({ user }: { user: CurrentUser }) {
  const t = await getTranslations();
  const d = await myDashboard(user);
  if (!d.employee) {
    return (<><PageHeader title={t("dashboard.hello", { name: user.displayName.split(" ")[0] })} /><Alert tone="warning">{t("mySpace.noFile")}</Alert></>);
  }
  const fmtDay = new Intl.DateTimeFormat(await getLocale(), { weekday: "long", timeZone: "UTC" });
  const weekday = (iso: string) => { const w = fmtDay.format(new Date(`${iso}T12:00:00Z`)); return w.charAt(0).toUpperCase() + w.slice(1); };
  return (
    <>
      <PageHeader
        title={t("dashboard.hello", { name: d.employee.firstName })}
        description={`${d.employee.matricule}${d.employee.teamName ? ` · ${d.employee.teamName}` : ""} · ${fmtDate(d.today)}`}
        actions={<>
          <LinkButton href="/requests/new">{t("requests.new")}</LinkButton>
          <LinkButton href="/messages" variant="secondary"><MessagesSquare className="h-4 w-4" />{t("nav.messages")}</LinkButton>
        </>} />

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label={t("mySpace.quota")} value={fmtNum(d.balance.quota)} hint={t("mySpace.quotaHint")} icon={CalendarCheck2} />
        <Stat label={t("mySpace.rest")} value={fmtNum(d.balance.rest)} icon={CalendarOff} tone="info" />
        <Stat label={t("mySpace.balance")} value={fmtNum(d.balance.balance)} hint={t("mySpace.balanceHint")} icon={Scale} tone="success" />
        <Stat label={t("mySpace.pending")} value={d.pending} icon={ClipboardList} tone="warning" href="/requests?status=PENDING" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title={t("mySpace.nextRest")} description={t("mySpace.nextRestHint")} />
          {d.rest.length === 0 ? <Empty icon={CalendarOff} title={t("mySpace.noRest")} /> : (
            <ul className="divide-y divide-border">
              {d.rest.map((r) => <li key={r} className="flex items-center justify-between px-5 py-2.5 text-sm"><span className="font-medium">{weekday(r)}</span><span className="tabular text-muted">{fmtDate(r)}</span></li>)}
            </ul>
          )}
        </Card>

        <Card>
          <CardHeader title={t("mySpace.myRequests")} action={<Link href="/requests" className="text-sm font-medium text-primary hover:underline">{t("common.seeAll")}</Link>} />
          {d.requests.length === 0 ? <Empty icon={ClipboardList} title={t("requests.empty")} /> : (
            <ul className="divide-y divide-border">
              {d.requests.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-2.5 text-sm">
                  <span className="min-w-0"><span className="block truncate font-medium">{t(`absenceType.${r.type}`)}</span>
                    <span className="text-xs text-muted tabular">{fmtDate(r.startDate)}{r.endDate !== r.startDate ? ` – ${fmtDate(r.endDate)}` : ""}</span></span>
                  <Badge tone={requestTone[r.status]}>{t(`requestStatus.${r.status}`)}</Badge>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card className="mt-6">
        <CardHeader title={t("wishes.title")} description={t("wishes.hint")} />
        <CardBody><RestWishForm min={addDays(d.today, 1)} max={addDays(d.today, 120)} /></CardBody>
        {d.wishes.length > 0 && (
          <ul className="divide-y divide-border border-t border-border">
            {d.wishes.map((w) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5 text-sm">
                <span className="min-w-0"><span className="font-medium">{weekday(w.date)} {fmtDate(w.date)}</span>
                  {w.note && <span className="ms-2 text-muted">— {w.note}</span>}</span>
                <span className="flex items-center gap-2">
                  <Badge tone={wishTone[w.status]}>{t(`wishStatus.${w.status}`)}</Badge>
                  {w.status === "PENDING" && w.date > d.today && (
                    <ActionDialog label={t("wishes.withdraw")} title={t("wishes.withdraw")} action={withdrawRestWish} hidden={{ id: w.id }}
                      confirmLabel={t("wishes.withdraw")} variant="ghost" />
                  )}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  );
}
