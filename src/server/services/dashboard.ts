import "server-only";
import { and, asc, count, eq, gte, inArray, isNull, lt, lte, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { getScope, isAdmin } from "@/server/auth/rbac";
import type { CurrentUser } from "@/server/auth/session";
import { getSettings } from "./settings";
import { shiftMonth, todayNdjamena, visibleAbsenceType } from "./rules";

export async function dashboardData(user: CurrentUser) {
  const today = todayNdjamena();
  const [scope, settings] = await Promise.all([getScope(user), getSettings()]);
  const admin = isAdmin(user.role);
  const empWhere = and(
    ne(schema.employees.status, "LEFT"),
    lte(schema.employees.hireDate, today),
    scope.all ? undefined : scope.teamIds.length ? inArray(schema.employees.teamId, scope.teamIds) : sql`false`,
  );
  const emps = await db.select({ id: schema.employees.id, positionId: schema.employees.positionId, firstName: schema.employees.firstName, lastName: schema.employees.lastName, teamName: schema.teams.name })
    .from(schema.employees).leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId)).where(empWhere);
  const ids = emps.map((e) => e.id);
  const [positions, restToday, absToday, holiday] = await Promise.all([
    db.select().from(schema.positions).where(eq(schema.positions.isActive, true)).orderBy(asc(schema.positions.id)),
    ids.length ? db.select({ employeeId: schema.restDays.employeeId }).from(schema.restDays).where(and(eq(schema.restDays.date, today), inArray(schema.restDays.employeeId, ids))) : [],
    ids.length ? db.select({ employeeId: schema.absences.employeeId, type: schema.absences.type, amount: schema.absences.amount }).from(schema.absences).where(and(eq(schema.absences.date, today), inArray(schema.absences.employeeId, ids))) : [],
    db.select().from(schema.holidays).where(eq(schema.holidays.date, today)),
  ]);
  const resting = new Set(restToday.map((r) => r.employeeId));
  const absentFull = new Set(absToday.filter((a) => Number(a.amount) >= 1).map((a) => a.employeeId));
  type PositionLine = { id: number; code: string | null; name: string | null; minStaff: number; total: number; rest: number; absent: number; expected: number; below: boolean };
  const byPosition: PositionLine[] = positions.map((p) => {
    const list = emps.filter((e) => e.positionId === p.id);
    const rest = list.filter((e) => resting.has(e.id)).length;
    const absent = list.filter((e) => absentFull.has(e.id)).length;
    const expected = list.length - rest - absent;
    return { id: p.id, code: p.code, name: p.name, minStaff: p.minStaff, total: list.length, rest, absent, expected, below: p.minStaff > 0 && expected < p.minStaff && !holiday[0]?.isOff };
  }).filter((p) => p.total > 0 || admin);
  // Employés enregistrés sans poste (le poste est facultatif, RG44).
  const unassigned = emps.filter((e) => e.positionId === null);
  if (unassigned.length) {
    const rest = unassigned.filter((e) => resting.has(e.id)).length, absent = unassigned.filter((e) => absentFull.has(e.id)).length;
    byPosition.push({ id: 0, code: null, name: null, minStaff: 0, total: unassigned.length, rest, absent, expected: unassigned.length - rest - absent, below: false });
  }
  const absentList = absToday.map((a) => ({ ...emps.find((e) => e.id === a.employeeId)!, type: visibleAbsenceType(a.type, admin), amount: Number(a.amount) }))
    .sort((a, b) => a.lastName.localeCompare(b.lastName));

  const reqWhere = scope.all ? eq(schema.requests.status, "PENDING")
    : and(eq(schema.requests.status, "PENDING"), or(eq(schema.requests.requestedBy, user.id), scope.teamIds.length ? inArray(schema.employees.teamId, scope.teamIds) : sql`false`));
  const [[{ pending }]] = await Promise.all([
    db.select({ pending: count() }).from(schema.requests).innerJoin(schema.employees, eq(schema.employees.id, schema.requests.employeeId)).where(reqWhere),
  ]);

  const alerts: { kind: string; params?: Record<string, string | number>; href: string }[] = [];
  for (const p of byPosition) if (p.below) alerts.push({ kind: "understaffed", params: { position: p.code ?? "", expected: p.expected, min: p.minStaff }, href: "/planning" });
  if (admin) {
    const old = new Date(Date.now() - settings.pendingAlertHours * 3600000);
    const [[{ late }], [{ resets }]] = await Promise.all([
      db.select({ late: count() }).from(schema.requests).where(and(eq(schema.requests.status, "PENDING"), lt(schema.requests.createdAt, old))),
      db.select({ resets: count() }).from(schema.passwordResetRequests).where(isNull(schema.passwordResetRequests.handledAt)),
    ]);
    if (late) alerts.push({ kind: "pendingLate", params: { n: late, h: settings.pendingAlertHours }, href: "/approvals" });
    if (resets) alerts.push({ kind: "passwordResets", params: { n: resets }, href: "/settings?tab=resets" });
    const day = Number(today.slice(8, 10));
    if (day >= 20) {
      const next = shiftMonth(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1);
      // Trois comptages indépendants : lancés ensemble plutôt qu'à la suite.
      const [teams, validated, submitted] = await Promise.all([
        db.select({ id: schema.teams.id }).from(schema.teams).where(eq(schema.teams.isActive, true)),
        db.select({ teamId: schema.schedules.teamId }).from(schema.schedules)
          .where(and(eq(schema.schedules.year, next.y), eq(schema.schedules.month, next.m), eq(schema.schedules.status, "VALIDATED"))),
        db.select({ n: count() }).from(schema.schedules).where(eq(schema.schedules.status, "SUBMITTED")),
      ]);
      const missing = teams.length - validated.length;
      if (missing > 0) alerts.push({ kind: "nextMonthNotValidated", params: { n: missing }, href: "/planning" });
      if (submitted[0].n) alerts.push({ kind: "schedulesToValidate", params: { n: submitted[0].n }, href: "/planning" });
    }
  }
  return {
    today, holiday: holiday[0] ?? null, totals: {
      total: emps.length, rest: emps.filter((e) => resting.has(e.id)).length,
      absent: absentFull.size, expected: emps.length - emps.filter((e) => resting.has(e.id) || absentFull.has(e.id)).length, pending,
    }, byPosition, absentList, alerts,
  };
}
void gte;
