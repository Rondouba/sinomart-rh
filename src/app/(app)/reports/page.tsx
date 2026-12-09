import { Fragment } from "react";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ChevronLeft, ChevronRight, FileSpreadsheet, Printer } from "lucide-react";
import { requireAdminPage } from "@/server/auth/rbac";
import { monthlyReport } from "@/server/services/reports";
import { shiftMonth, todayNdjamena } from "@/server/services/rules";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { buttonClass } from "@/components/ui/button";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { PrintButton } from "./print-button";
import { positionLabel } from "@/components/app/labels";
import { fmtNum } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("reports") };
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ month?: string }> }) {
  await requireAdminPage();
  const t = await getTranslations();
  const sp = await searchParams;
  const today = todayNdjamena();
  const def = shiftMonth(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 0);
  const mm = sp.month?.match(/^(\d{4})-(\d{2})$/);
  const y = mm ? Number(mm[1]) : def.y, m = mm && Number(mm[2]) >= 1 && Number(mm[2]) <= 12 ? Number(mm[2]) : def.m;
  const r = await monthlyReport(y, m);
  const prev = shiftMonth(y, m, -1), next = shiftMonth(y, m, 1);
  const mp = (a: { y: number; m: number }) => `${a.y}-${String(a.m).padStart(2, "0")}`;
  const groups = new Map<string, typeof r.rows>();
  for (const row of r.rows) {
    const k = `${positionLabel(t, t.has, row.positionCode, row.positionName)} · ${row.teamName ?? t("employees.noTeam")}`;
    groups.set(k, [...(groups.get(k) ?? []), row]);
  }
  const sum = (rows: typeof r.rows, f: (x: (typeof r.rows)[number]) => number) => fmtNum(rows.reduce((s, x) => s + f(x), 0));
  return (
    <>
      <PageHeader title={t("reports.title", { month: `${t(`months.m${m}`)} ${y}` })} description={t("reports.subtitle")}
        actions={<>
          <div className="flex items-center gap-1 rounded-lg border border-border bg-surface p-1">
            <Link href={`/reports?month=${mp(prev)}`} className={buttonClass("ghost", "icon")} aria-label={t("common.previous")}><ChevronLeft className="h-4 w-4 rtl:rotate-180" /></Link>
            <Link href={`/reports?month=${mp(next)}`} className={buttonClass("ghost", "icon")} aria-label={t("common.next")}><ChevronRight className="h-4 w-4 rtl:rotate-180" /></Link>
          </div>
          <a href={`/api/reports/monthly?month=${mp({ y, m })}`} className={buttonClass("secondary")}><FileSpreadsheet className="h-4 w-4" />Excel</a>
          <PrintButton label={t("reports.pdf")} icon={<Printer className="h-4 w-4" />} />
        </>} />
      <Card>
        <Table>
          <thead><tr>
            <Th>{t("common.employee")}</Th><Th className="text-center">{t("counters.rest")}</Th><Th className="text-center">{t("reports.holidays")}</Th><Th className="text-center">{t("counters.quota")}</Th>
            {r.types.map((ty) => <Th key={ty} className="text-center">{t(`absenceTypeShort.${ty}`)}</Th>)}
            <Th className="text-center">{t("reports.worked")}</Th><Th className="text-center">{t("reports.overtimeShort")}</Th>
          </tr></thead>
          <tbody>
            {[...groups.entries()].map(([g, rows]) => (
              <Fragment key={g}>
                <tr><td colSpan={6 + r.types.length} className="bg-surface-2 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-muted">{g}</td></tr>
                {rows.map((x) => (
                  <Tr key={x.id}>
                    <Td><span className="font-medium">{x.lastName} {x.firstName}</span> <span className="text-xs text-muted tabular">{x.matricule}</span></Td>
                    <Td className="text-center tabular">{x.rest}</Td><Td className="text-center tabular">{x.holidays}</Td><Td className="text-center tabular">{x.quota}</Td>
                    {r.types.map((ty) => <Td key={ty} className={`text-center tabular ${x.byType[ty] ? "font-semibold" : "text-muted"}`}>{fmtNum(x.byType[ty])}</Td>)}
                    <Td className="text-center font-semibold tabular">{fmtNum(x.worked)}</Td>
                    <Td className={`text-center tabular ${x.overtime ? "font-semibold" : "text-muted"}`}>{fmtNum(x.overtime)}</Td>
                  </Tr>
                ))}
                <tr className="text-xs font-semibold">
                  <td className="border-b border-border px-4 py-2 text-muted">{t("common.total")}</td>
                  <td className="border-b border-border text-center tabular">{sum(rows, (x) => x.rest)}</td><td className="border-b border-border text-center tabular">{sum(rows, (x) => x.holidays)}</td>
                  <td className="border-b border-border text-center tabular">{sum(rows, (x) => x.quota)}</td>
                  {r.types.map((ty) => <td key={ty} className="border-b border-border text-center tabular">{sum(rows, (x) => x.byType[ty])}</td>)}
                  <td className="border-b border-border text-center tabular">{sum(rows, (x) => x.worked)}</td>
                  <td className="border-b border-border text-center tabular">{sum(rows, (x) => x.overtime)}</td>
                </tr>
              </Fragment>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
