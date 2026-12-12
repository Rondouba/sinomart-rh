import { getTranslations } from "next-intl/server";
import { CalendarDays, Eraser } from "lucide-react";
import { isAdmin, requireManagerPage } from "@/server/auth/rbac";
import { getPlanning, teamsForPlanning } from "@/server/services/planning";
import { shiftMonth, todayNdjamena } from "@/server/services/rules";
import { Card } from "@/components/ui/card";
import { Empty, PageHeader } from "@/components/ui/misc";
import { PlanningGrid } from "./planning-grid";
import { PlanningNav } from "./planning-nav";
import { positionLabel } from "@/components/app/labels";
import { ActionDialog } from "@/components/ui/action-dialog";
import { resetPlanningAction } from "@/server/controllers/planning";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("planning") };
}

export default async function PlanningPage({ searchParams }: { searchParams: Promise<{ team?: string; month?: string }> }) {
  const user = await requireManagerPage();
  const t = await getTranslations();
  const sp = await searchParams;
  const teams = await teamsForPlanning(user);
  const today = todayNdjamena();
  let y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7));
  const mm = sp.month?.match(/^(\d{4})-(\d{2})$/);
  if (mm && Number(mm[2]) >= 1 && Number(mm[2]) <= 12) { y = Number(mm[1]); m = Number(mm[2]); }
  const teamId = teams.find((x) => x.id === sp.team)?.id ?? teams[0]?.id;
  const pos = (c: string, n: string) => positionLabel(t, t.has, c, n);
  if (!teamId) {
    return (<><PageHeader title={t("nav.planning")} /><Card><Empty icon={CalendarDays} title={t("planning.noTeam")} description={t("planning.noTeamHint")} /></Card></>);
  }
  const data = await getPlanning(user, teamId, y, m);
  const prev = shiftMonth(y, m, -1), next = shiftMonth(y, m, 1);
  const monthParam = (yy: number, mo: number) => `${yy}-${String(mo).padStart(2, "0")}`;
  return (
    <>
      <PageHeader title={t("nav.planning")} description={t("planning.subtitle")}
        actions={isAdmin(user.role) && `${y}-${String(m).padStart(2, "0")}` >= today.slice(0, 7)
          ? <ActionDialog label={t("planning.reset")} title={t("planning.resetTitle", { month: `${t(`months.m${m}`)} ${y}` })}
              description={t("planning.resetHint")} action={resetPlanningAction} hidden={{ year: String(y), month: String(m) }}
              confirmLabel={t("planning.resetConfirm")} confirmVariant="danger" variant="ghost" icon={<Eraser className="h-4 w-4" />} />
          : undefined} />
      <PlanningNav teams={teams.map((x) => ({ id: x.id, label: `${x.name} · ${pos(x.positionCode, x.positionName)}` }))} teamId={teamId}
        monthLabel={`${t(`months.m${m}`)} ${y}`} prevHref={`/planning?team=${teamId}&month=${monthParam(prev.y, prev.m)}`}
        nextHref={`/planning?team=${teamId}&month=${monthParam(next.y, next.m)}`} month={monthParam(y, m)} />
      <PlanningGrid key={`${teamId}-${y}-${m}-${data.schedule?.updatedAt?.toISOString() ?? "new"}-${data.rows.map((r) => r.id).join(".")}`} data={JSON.parse(JSON.stringify(data))} admin={isAdmin(user.role)} />
    </>
  );
}
