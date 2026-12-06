import "server-only";
import { fmtDate } from "@/lib/utils";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { AppError, isAdmin } from "@/server/auth/rbac";
import type { CurrentUser } from "@/server/auth/session";
import { audit } from "./audit";
import { notifyUsers, teamLeaderUserIds } from "./notifications";
import { saveAttachment } from "./attachments";
import { holidaysOffBetween, restDaysFor } from "./calendar-data";
import { addDays, countRequestDays, diffDays, eachDay, todayNdjamena, type ISODate } from "./rules";

/** RG20, RG21 — absence non justifiée saisie par un administrateur sur des jours de travail prévus. */
export async function addUnjustified(user: CurrentUser, employeeId: string, from: ISODate, to: ISODate, note: string | null) {
  if (!isAdmin(user.role)) throw new AppError("errors.forbidden");
  if (to < from) throw new AppError("errors.invalidRange");
  if (diffDays(from, to) > 31) throw new AppError("errors.rangeTooLong");
  if (from > todayNdjamena()) throw new AppError("errors.futureDate");
  await db.transaction(async (tx) => {
    const [emp] = await tx.select().from(schema.employees).where(eq(schema.employees.id, employeeId));
    if (!emp) throw new AppError("errors.notFound");
    const [rest, off] = await Promise.all([restDaysFor(tx, [employeeId], from, to), holidaysOffBetween(tx, from, to)]);
    const { perDate } = countRequestDays(from, to, false, rest.get(employeeId)!, off);
    if (!perDate.length) throw new AppError("errors.noWorkingDays");
    const [clash] = await tx.select({ d: schema.absences.date }).from(schema.absences)
      .where(and(eq(schema.absences.employeeId, employeeId), inArray(schema.absences.date, perDate.map((p) => p.date)))).limit(1);
    if (clash) throw new AppError("errors.overlap");
    await tx.insert(schema.absences).values(perDate.map((p) => ({ employeeId, date: p.date, type: "UNJUSTIFIED" as const, amount: "1", note, createdBy: user.id })));
    await audit(tx, user, { action: "absence.unjustified", entity: "absence", entityId: employeeId, employeeId, after: { from, to, note, days: perDate.length } });
  });
}

/** Correction d'une absence non justifiée (régularisée après coup), avec motif tracé. */
export async function removeUnjustified(user: CurrentUser, absenceId: string, reason: string) {
  if (!isAdmin(user.role)) throw new AppError("errors.forbidden");
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(schema.absences).where(and(eq(schema.absences.id, absenceId), eq(schema.absences.type, "UNJUSTIFIED")));
    if (!row) throw new AppError("errors.notFound");
    await tx.delete(schema.absences).where(eq(schema.absences.id, absenceId));
    await audit(tx, user, { action: "absence.unjustifiedRemoved", entity: "absence", entityId: absenceId, employeeId: row.employeeId, before: row, after: { reason } });
  });
}

export type DisciplinaryInput = {
  employeeId: string; kind: "WARNING" | "SUSPENSION"; conservatory: boolean; factsDate: ISODate; interviewDate: ISODate | null;
  notificationDate: ISODate | null; startDate: ISODate | null; endDate: ISODate | null; ruleArticle: string | null; reason: string;
  file: FormDataEntryValue | null;
};

/** RG22 à RG25 — enregistrement d'une sanction ; l'application consigne, elle ne décide pas. */
export async function addDisciplinary(user: CurrentUser, input: DisciplinaryInput) {
  if (!isAdmin(user.role)) throw new AppError("errors.forbidden");
  const warnings: string[] = [];
  const today = todayNdjamena();
  if (input.factsDate > today) throw new AppError("errors.futureDate");
  if (diffDays(input.factsDate, today) > 31) warnings.push("late"); // RG23 (art. 90)
  if (input.kind === "SUSPENSION") {
    if (!input.startDate || !input.endDate || input.endDate < input.startDate) throw new AppError("errors.invalidRange");
    if (diffDays(input.startDate, input.endDate) > 60) throw new AppError("errors.rangeTooLong");
    if (input.conservatory && diffDays(input.startDate, input.endDate) + 1 > 8) warnings.push("conservatory"); // RG24 (art. 98)
  }
  await db.transaction(async (tx) => {
    const [emp] = await tx.select().from(schema.employees).where(eq(schema.employees.id, input.employeeId));
    if (!emp) throw new AppError("errors.notFound");
    const attachmentId = await saveAttachment(tx, input.file, input.employeeId, user.id, true);
    const [row] = await tx.insert(schema.disciplinary).values({
      employeeId: input.employeeId, kind: input.kind, conservatory: input.kind === "SUSPENSION" && input.conservatory,
      factsDate: input.factsDate, interviewDate: input.interviewDate, notificationDate: input.notificationDate,
      startDate: input.kind === "SUSPENSION" ? input.startDate : null, endDate: input.kind === "SUSPENSION" ? input.endDate : null,
      ruleArticle: input.ruleArticle, reason: input.reason, attachmentId, createdBy: user.id,
    }).returning();
    if (input.kind === "SUSPENSION") {
      const [rest, off] = await Promise.all([restDaysFor(tx, [emp.id], input.startDate!, input.endDate!), holidaysOffBetween(tx, input.startDate!, input.endDate!)]);
      const { perDate } = countRequestDays(input.startDate!, input.endDate!, false, rest.get(emp.id)!, off);
      if (perDate.length) {
        const [clash] = await tx.select({ d: schema.absences.date }).from(schema.absences)
          .where(and(eq(schema.absences.employeeId, emp.id), inArray(schema.absences.date, perDate.map((p) => p.date)))).limit(1);
        if (clash) throw new AppError("errors.overlap");
        await tx.insert(schema.absences).values(perDate.map((p) => ({
          employeeId: emp.id, date: p.date, type: "SUSPENSION" as const, amount: "1", disciplinaryId: row.id, createdBy: user.id,
        })));
      }
      // RG25 — le chef est informé de l'indisponibilité, sans le motif.
      if (emp.teamId) await notifyUsers(tx, await teamLeaderUserIds(tx, emp.teamId), "employeeUnavailable",
        { name: `${emp.firstName} ${emp.lastName}`, from: fmtDate(input.startDate!), to: fmtDate(input.endDate!) }, "/planning");
    }
    await audit(tx, user, { action: `disciplinary.${input.kind.toLowerCase()}`, entity: "disciplinary", entityId: row.id, employeeId: emp.id,
      after: { ...row, warnings } });
  });
  return warnings;
}

export async function employeeDossier(employeeId: string, admin: boolean) {
  const today = todayNdjamena();
  const year = today.slice(0, 4);
  const [requests, unjustified, disciplinaryRows, restUpcoming, leaveTaken, familyUsed] = await Promise.all([
    db.select().from(schema.requests).where(eq(schema.requests.employeeId, employeeId)).orderBy(desc(schema.requests.startDate)).limit(200),
    db.select().from(schema.absences).where(and(eq(schema.absences.employeeId, employeeId), eq(schema.absences.type, "UNJUSTIFIED"))).orderBy(desc(schema.absences.date)).limit(200),
    admin ? db.select().from(schema.disciplinary).where(eq(schema.disciplinary.employeeId, employeeId)).orderBy(desc(schema.disciplinary.factsDate)) : Promise.resolve([]),
    db.select().from(schema.restDays).where(and(eq(schema.restDays.employeeId, employeeId), gte(schema.restDays.date, addDays(today, -62)), lte(schema.restDays.date, addDays(today, 62)))).orderBy(desc(schema.restDays.date)),
    db.select({ n: sql<string>`coalesce(sum(${schema.absences.amount}),0)` }).from(schema.absences).where(and(eq(schema.absences.employeeId, employeeId), eq(schema.absences.type, "ANNUAL_LEAVE"), gte(schema.absences.date, `${year}-01-01`), lte(schema.absences.date, `${year}-12-31`))),
    db.select({ n: sql<string>`coalesce(sum(${schema.absences.amount}),0)` }).from(schema.absences).where(and(eq(schema.absences.employeeId, employeeId), eq(schema.absences.type, "FAMILY_EVENT"), gte(schema.absences.date, `${year}-01-01`), lte(schema.absences.date, `${year}-12-31`))),
  ]);
  return {
    requests, unjustified, restUpcoming: restUpcoming.map((r) => r.date),
    warnings: disciplinaryRows.filter((d) => d.kind === "WARNING"),
    suspensions: disciplinaryRows.filter((d) => d.kind === "SUSPENSION"),
    leaveTaken: Number(leaveTaken[0].n), familyUsed: Number(familyUsed[0].n),
  };
}
void eachDay;
