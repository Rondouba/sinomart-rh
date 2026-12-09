import "server-only";
import { and, asc, between, eq, gte, inArray, lte, or, ne } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { daysInMonth, iso, monthlyQuota } from "./rules";
import { holidaysOffBetween } from "./calendar-data";
import { approvedOvertimeByEmployee } from "./overtime";

const TYPES = ["PERSONAL", "FAMILY_EVENT", "SICKNESS", "ANNUAL_LEAVE", "UNJUSTIFIED", "SUSPENSION"] as const;

/** M10 — état mensuel par poste et par équipe. */
export async function monthlyReport(y: number, m: number) {
  const first = iso(y, m, 1), last = iso(y, m, daysInMonth(y, m));
  const emps = await db.select({
    id: schema.employees.id, matricule: schema.employees.matricule, firstName: schema.employees.firstName, lastName: schema.employees.lastName,
    positionCode: schema.positions.code, positionName: schema.positions.name, teamName: schema.teams.name, hireDate: schema.employees.hireDate, exitDate: schema.employees.exitDate,
  }).from(schema.employees)
    .innerJoin(schema.positions, eq(schema.positions.id, schema.employees.positionId))
    .leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId))
    .where(and(lte(schema.employees.hireDate, last), or(ne(schema.employees.status, "LEFT"), gte(schema.employees.exitDate, first))))
    .orderBy(asc(schema.positions.id), asc(schema.teams.name), asc(schema.employees.lastName));
  const ids = emps.map((e) => e.id);
  const [rest, abs, off, ot] = await Promise.all([
    ids.length ? db.select().from(schema.restDays).where(and(inArray(schema.restDays.employeeId, ids), between(schema.restDays.date, first, last))) : [],
    ids.length ? db.select({ employeeId: schema.absences.employeeId, type: schema.absences.type, amount: schema.absences.amount }).from(schema.absences)
      .where(and(inArray(schema.absences.employeeId, ids), between(schema.absences.date, first, last))) : [],
    holidaysOffBetween(db, first, last),
    approvedOvertimeByEmployee(ids, first, last),
  ]);
  const rows = emps.map((e) => {
    const r = new Set(rest.filter((x) => x.employeeId === e.id).map((x) => x.date));
    const q = monthlyQuota(y, m, r, off, e.hireDate, e.exitDate);
    const byType = Object.fromEntries(TYPES.map((t) => [t, abs.filter((a) => a.employeeId === e.id && a.type === t).reduce((s, a) => s + Number(a.amount), 0)])) as Record<(typeof TYPES)[number], number>;
    const absent = Object.values(byType).reduce((s, v) => s + v, 0);
    return { ...e, rest: q.rest, holidays: q.holidays, quota: q.quota, byType, absent, worked: q.quota - absent, overtime: ot.get(e.id) ?? 0 };
  });
  return { y, m, rows, types: TYPES };
}
