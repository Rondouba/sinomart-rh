import { NextResponse } from "next/server";
import { getTranslations } from "next-intl/server";
import { getCurrentUser } from "@/server/auth/session";
import { isAdmin } from "@/server/auth/rbac";
import { monthlyReport } from "@/server/services/reports";
import { db } from "@/server/db";
import { audit } from "@/server/services/audit";
import { buildXlsx } from "@/server/lib/xlsx";

export async function GET(req: Request) {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword || !isAdmin(user.role)) return new NextResponse(null, { status: 403 });
  const m = new URL(req.url).searchParams.get("month")?.match(/^(\d{4})-(\d{2})$/);
  if (!m || Number(m[2]) < 1 || Number(m[2]) > 12) return new NextResponse(null, { status: 400 });
  const y = Number(m[1]), mo = Number(m[2]);
  const t = await getTranslations();
  const r = await monthlyReport(y, mo);
  const header = [t("employees.matricule"), t("employees.lastName"), t("employees.firstName"), t("common.position"), t("common.team"),
    t("counters.rest"), t("reports.holidays"), t("counters.quota"), ...r.types.map((ty) => t(`absenceType.${ty}`)), t("reports.worked"), t("reports.overtimeHours")];
  const rows = r.rows.map((x) => [x.matricule, x.lastName, x.firstName, t.has(`positions.${x.positionCode}`) ? t(`positions.${x.positionCode}`) : x.positionName, x.teamName ?? "",
    x.rest, x.holidays, x.quota, ...r.types.map((ty) => x.byType[ty]), x.worked, x.overtime]);
  const buf = buildXlsx({
    sheetName: `${String(mo).padStart(2, "0")}-${y}`,
    rows: [header, ...rows],
    widths: header.map((_, i) => (i < 5 ? 18 : 12)),
  });
  await audit(db, user, { action: "report.export", entity: "report", entityId: `${y}-${mo}` });
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="sinomart-recapitulatif-${y}-${String(mo).padStart(2, "0")}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
