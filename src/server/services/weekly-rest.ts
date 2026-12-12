import "server-only";
import { and, eq, gte, inArray, isNotNull, lte, ne, or, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/server/db";
import { AppError, isAdmin } from "@/server/auth/rbac";
import type { CurrentUser } from "@/server/auth/session";
import { audit } from "./audit";
import { horizonEnd, iso, todayNdjamena, weekday, weeklyRestDates, type ISODate } from "./rules";

type Emp = { id: string; restWeekday: number | null; hireDate: ISODate; exitDate: ISODate | null };

/**
 * Reporte le jour de repos de la fiche dans le planning (RG05) : à partir d'aujourd'hui (ou de l'embauche),
 * sur REST_HORIZON_MONTHS mois. Si le jour a changé, les repos à venir posés sur l'ancien jour sont retirés,
 * sauf à l'intérieur d'un congé accordé. Les jours déjà couverts par une absence ne reçoivent pas de repos.
 */
export async function applyWeeklyRest(tx: Tx, user: CurrentUser | null, emp: Emp, previousWeekday: number | null, reason = "employee.restWeekday") {
  const today = todayNdjamena();
  const from = emp.hireDate > today ? emp.hireDate : today;
  let to = horizonEnd(today);
  if (emp.exitDate && emp.exitDate < to) to = emp.exitDate;
  if (from > to) return { added: 0, removed: 0 };

  let removed: ISODate[] = [];
  if (previousWeekday && previousWeekday !== emp.restWeekday) {
    const future = await tx.select({ date: schema.restDays.date }).from(schema.restDays)
      .where(and(eq(schema.restDays.employeeId, emp.id), gte(schema.restDays.date, today)));
    const approved = await tx.select({ s: schema.requests.startDate, e: schema.requests.endDate }).from(schema.requests)
      .where(and(eq(schema.requests.employeeId, emp.id), eq(schema.requests.status, "APPROVED"), gte(schema.requests.endDate, today)));
    removed = future.map((r) => r.date)
      .filter((d) => weekday(d) + 1 === previousWeekday && !approved.some((q) => d >= q.s && d <= q.e));
    if (removed.length) {
      await tx.delete(schema.restDays).where(and(eq(schema.restDays.employeeId, emp.id), inArray(schema.restDays.date, removed)));
      await tx.update(schema.restWishes).set({ status: "PENDING", decidedBy: null, decidedAt: null })
        .where(and(eq(schema.restWishes.employeeId, emp.id), inArray(schema.restWishes.date, removed), eq(schema.restWishes.status, "ACCEPTED")));
    }
  }

  let added: ISODate[] = [];
  if (emp.restWeekday) {
    const abs = await tx.select({ date: schema.absences.date }).from(schema.absences)
      .where(and(eq(schema.absences.employeeId, emp.id), gte(schema.absences.date, from), lte(schema.absences.date, to)));
    const dates = weeklyRestDates(emp.restWeekday, from, to, new Set(abs.map((a) => a.date)));
    if (dates.length) {
      added = (await tx.insert(schema.restDays).values(dates.map((date) => ({ employeeId: emp.id, date })))
        .onConflictDoNothing().returning({ date: schema.restDays.date })).map((r) => r.date);
    }
  }

  if (added.length || removed.length) {
    await audit(tx, user, { action: "schedule.restDays", entity: "employee", entityId: emp.id, employeeId: emp.id,
      after: { added: added.length, removed: removed.length, from, to, reason } });
  }
  return { added: added.length, removed: removed.length };
}

/**
 * Remet le planning à blanc à partir du mois (y, m), pour toutes les équipes : repos supprimés, plannings repassés
 * en brouillon, souhaits acceptés remis en attente. Le jour de repos de chaque fiche est ensuite reposé.
 * Réservé aux administrateurs ; les mois passés ne sont pas touchés.
 */
export async function resetPlanning(user: CurrentUser, y: number, m: number) {
  if (!isAdmin(user.role)) throw new AppError("errors.forbidden");
  const today = todayNdjamena();
  const from = iso(y, m, 1);
  if (from.slice(0, 7) < today.slice(0, 7)) throw new AppError("errors.pastDateLocked");
  return db.transaction(async (tx) => {
    const deleted = await tx.delete(schema.restDays).where(gte(schema.restDays.date, from)).returning({ id: schema.restDays.employeeId });
    await tx.update(schema.schedules)
      .set({ status: "DRAFT", comment: null, submittedBy: null, submittedAt: null, validatedBy: null, validatedAt: null, updatedAt: new Date() })
      .where(or(sql`${schema.schedules.year} > ${y}`, and(eq(schema.schedules.year, y), gte(schema.schedules.month, m))));
    await tx.update(schema.restWishes).set({ status: "PENDING", decidedBy: null, decidedAt: null })
      .where(and(gte(schema.restWishes.date, from), eq(schema.restWishes.status, "ACCEPTED")));
    const emps = await tx.select({ id: schema.employees.id, restWeekday: schema.employees.restWeekday, hireDate: schema.employees.hireDate, exitDate: schema.employees.exitDate })
      .from(schema.employees).where(and(ne(schema.employees.status, "LEFT"), isNotNull(schema.employees.restWeekday)));
    let added = 0;
    for (const e of emps) added += (await applyWeeklyRest(tx, user, { ...e, hireDate: e.hireDate > from ? e.hireDate : from }, null, "planning.reset")).added;
    await audit(tx, user, { action: "schedule.reset", entity: "schedule", entityId: from, after: { from, removed: deleted.length, added, employees: emps.length } });
    return { removed: deleted.length, added };
  });
}
