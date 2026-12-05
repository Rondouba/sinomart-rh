import "server-only";
import { and, desc, eq, gte, inArray, lte, ne, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema, type Tx } from "@/server/db";
import { AppError, assertEmployeeAccess, getScope, isAdmin } from "@/server/auth/rbac";
import type { CurrentUser } from "@/server/auth/session";
import type { AbsenceType } from "@/server/db/schema";
import { audit } from "./audit";
import { notifyAdmins, notifyUsers } from "./notifications";
import { getSettings } from "./settings";
import { saveAttachment } from "./attachments";
import { holidaysOffBetween, restDaysFor } from "./calendar-data";
import { countRequestDays, diffDays, regularizationAllowed, todayNdjamena, type ISODate } from "./rules";

export type NewRequest = {
  employeeId: string; type: AbsenceType; startDate: ISODate; endDate: ISODate; halfDay: boolean; reason: string; file: FormDataEntryValue | null;
};
const NEEDS_PROOF: AbsenceType[] = ["FAMILY_EVENT", "SICKNESS"];

async function nextNumber(tx: Tx, year: number) {
  const [row] = await tx.insert(schema.requestSequences).values({ year, last: 1 })
    .onConflictDoUpdate({ target: schema.requestSequences.year, set: { last: sql`${schema.requestSequences.last} + 1` } })
    .returning({ last: schema.requestSequences.last });
  return `${year}-${String(row.last).padStart(4, "0")}`;
}

async function computeDays(q: Tx | typeof db, employeeId: string, start: ISODate, end: ISODate, halfDay: boolean) {
  const [rest, off] = await Promise.all([restDaysFor(q, [employeeId], start, end), holidaysOffBetween(q, start, end)]);
  return countRequestDays(start, end, halfDay, rest.get(employeeId)!, off);
}

/** RG18 — plafond annuel des permissions pour événement familial. */
async function familyDaysUsed(q: Tx | typeof db, employeeId: string, year: number) {
  const [{ n }] = await q.select({ n: sql<string>`coalesce(sum(${schema.absences.amount}), 0)` }).from(schema.absences)
    .where(and(eq(schema.absences.employeeId, employeeId), eq(schema.absences.type, "FAMILY_EVENT"),
      gte(schema.absences.date, `${year}-01-01`), lte(schema.absences.date, `${year}-12-31`)));
  const [{ p }] = await q.select({ p: sql<string>`coalesce(sum(${schema.requests.days}), 0)` }).from(schema.requests)
    .where(and(eq(schema.requests.employeeId, employeeId), eq(schema.requests.type, "FAMILY_EVENT"), eq(schema.requests.status, "PENDING"),
      gte(schema.requests.startDate, `${year}-01-01`), lte(schema.requests.startDate, `${year}-12-31`)));
  return Number(n) + Number(p);
}

export async function createRequest(user: CurrentUser, input: NewRequest) {
  await assertEmployeeAccess(user, input.employeeId);
  const admin = isAdmin(user.role);
  const settings = await getSettings();
  const today = todayNdjamena();
  if (input.endDate < input.startDate) throw new AppError("errors.invalidRange");
  if (diffDays(input.startDate, input.endDate) > 92) throw new AppError("errors.rangeTooLong");
  if (input.halfDay && input.startDate !== input.endDate) throw new AppError("errors.halfDaySingle");
  const isRegularization = input.startDate <= today;
  if (isRegularization && !admin && !regularizationAllowed(input.startDate, Date.now(), settings.regularizationHours)) {
    throw new AppError("errors.regularizationLate");
  }
  const hasFile = input.file && typeof input.file !== "string" && input.file.size > 0;
  if (NEEDS_PROOF.includes(input.type) && !hasFile) throw new AppError("errors.proofRequired");

  return db.transaction(async (tx) => {
    const [emp] = await tx.select().from(schema.employees).where(eq(schema.employees.id, input.employeeId));
    if (!emp || emp.status === "LEFT") throw new AppError("errors.notFound");
    const count = await computeDays(tx, input.employeeId, input.startDate, input.endDate, input.halfDay);
    if (count.total === 0) throw new AppError("errors.noWorkingDays");

    // RG12 — pas de chevauchement avec une absence ou une demande en attente.
    const dates = count.perDate.map((p) => p.date);
    const [clash] = await tx.select({ d: schema.absences.date }).from(schema.absences)
      .where(and(eq(schema.absences.employeeId, input.employeeId), inArray(schema.absences.date, dates))).limit(1);
    const [pending] = await tx.select({ id: schema.requests.id }).from(schema.requests)
      .where(and(eq(schema.requests.employeeId, input.employeeId), eq(schema.requests.status, "PENDING"),
        lte(schema.requests.startDate, input.endDate), gte(schema.requests.endDate, input.startDate))).limit(1);
    if (clash || pending) throw new AppError("errors.overlap");

    if (input.type === "FAMILY_EVENT") {
      const years = [...new Set(dates.map((d) => Number(d.slice(0, 4))))];
      for (const yr of years) {
        const thisYear = count.perDate.filter((p) => p.date.startsWith(String(yr))).reduce((s, p) => s + p.amount, 0);
        if ((await familyDaysUsed(tx, input.employeeId, yr)) + thisYear > settings.familyEventCapDays) throw new AppError("errors.familyCapExceeded");
      }
    }
    const attachmentId = await saveAttachment(tx, input.file, input.employeeId, user.id, input.type === "SICKNESS");
    const number = await nextNumber(tx, Number(today.slice(0, 4)));
    const [row] = await tx.insert(schema.requests).values({
      number, employeeId: input.employeeId, requestedBy: user.id, type: input.type, startDate: input.startDate, endDate: input.endDate,
      halfDay: input.halfDay, days: String(count.total), reason: input.reason, isRegularization, attachmentId,
    }).returning();
    await notifyAdmins(tx, isRegularization ? "regularizationCreated" : "requestCreated",
      { number, name: `${emp.firstName} ${emp.lastName}` }, "/approvals", user.id);
    await audit(tx, user, { action: "request.create", entity: "request", entityId: row.id, employeeId: emp.id, after: row });
    return row;
  });
}

/** RG13, RG14, RG16 — la première décision enregistrée clôt la demande ; l'accord met à jour les compteurs. */
export async function decideRequest(user: CurrentUser, id: string, approve: boolean, comment: string | null) {
  if (!isAdmin(user.role)) throw new AppError("errors.forbidden");
  if (!approve && !comment) throw new AppError("errors.reasonRequired");
  await db.transaction(async (tx) => {
    const [row] = await tx.update(schema.requests).set({
      status: approve ? "APPROVED" : "REJECTED", decidedBy: user.id, decidedAt: new Date(), decisionComment: comment, updatedAt: new Date(),
    }).where(and(eq(schema.requests.id, id), eq(schema.requests.status, "PENDING"))).returning();
    if (!row) {
      const [cur] = await tx.select({ status: schema.requests.status }).from(schema.requests).where(eq(schema.requests.id, id));
      throw new AppError(cur ? "errors.alreadyDecided" : "errors.notFound");
    }
    if (approve) {
      const count = await computeDays(tx, row.employeeId, row.startDate, row.endDate, row.halfDay);
      if (count.total === 0) throw new AppError("errors.noWorkingDays");
      const dates = count.perDate.map((p) => p.date);
      const [clash] = await tx.select({ d: schema.absences.date }).from(schema.absences)
        .where(and(eq(schema.absences.employeeId, row.employeeId), inArray(schema.absences.date, dates))).limit(1);
      if (clash) throw new AppError("errors.overlap");
      await tx.insert(schema.absences).values(count.perDate.map((p) => ({
        employeeId: row.employeeId, date: p.date, type: row.type, amount: String(p.amount), requestId: row.id, createdBy: user.id,
      })));
      if (String(count.total) !== String(Number(row.days))) {
        await tx.update(schema.requests).set({ days: String(count.total) }).where(eq(schema.requests.id, row.id));
      }
    }
    await notifyUsers(tx, [row.requestedBy], approve ? "requestApproved" : "requestRejected", { number: row.number }, `/requests?focus=${row.id}`);
    await audit(tx, user, { action: approve ? "request.approve" : "request.reject", entity: "request", entityId: row.id, employeeId: row.employeeId, after: { comment } });
  });
}

/** RG17 — annulation : chef tant qu'en attente ; administrateur après accord, avec motif. */
export async function cancelRequest(user: CurrentUser, id: string, reason: string | null) {
  const admin = isAdmin(user.role);
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(schema.requests).where(eq(schema.requests.id, id)).for("update");
    if (!row) throw new AppError("errors.notFound");
    await assertEmployeeAccess(user, row.employeeId);
    if (row.status === "PENDING") {
      if (!admin && row.requestedBy !== user.id) throw new AppError("errors.forbidden");
    } else if (row.status === "APPROVED") {
      if (!admin) throw new AppError("errors.forbidden");
      if (!reason) throw new AppError("errors.reasonRequired");
      await tx.delete(schema.absences).where(eq(schema.absences.requestId, row.id));
    } else throw new AppError("errors.alreadyDecided");
    await tx.update(schema.requests).set({ status: "CANCELLED", cancelledBy: user.id, cancelledAt: new Date(), cancelReason: reason, updatedAt: new Date() })
      .where(eq(schema.requests.id, row.id));
    if (row.requestedBy !== user.id) await notifyUsers(tx, [row.requestedBy], "requestCancelled", { number: row.number }, `/requests?focus=${row.id}`);
    await audit(tx, user, { action: "request.cancel", entity: "request", entityId: row.id, employeeId: row.employeeId, before: { status: row.status }, after: { reason } });
  });
}

const requester = alias(schema.users, "requester");
const decider = alias(schema.users, "decider");

export async function listRequests(user: CurrentUser, f: { status?: string; employeeId?: string; from?: string; to?: string; limit?: number }) {
  const scope = await getScope(user);
  const where: SQL[] = [];
  if (!scope.all) {
    const ors: SQL[] = [eq(schema.requests.requestedBy, user.id)];
    if (scope.teamIds.length) ors.push(inArray(schema.employees.teamId, scope.teamIds));
    where.push(or(...ors)!);
  }
  if (f.status && ["PENDING", "APPROVED", "REJECTED", "CANCELLED"].includes(f.status)) where.push(eq(schema.requests.status, f.status as "PENDING"));
  if (f.employeeId) where.push(eq(schema.requests.employeeId, f.employeeId));
  if (f.from) where.push(gte(schema.requests.endDate, f.from));
  if (f.to) where.push(lte(schema.requests.startDate, f.to));
  return db.select({
    id: schema.requests.id, number: schema.requests.number, type: schema.requests.type, status: schema.requests.status,
    startDate: schema.requests.startDate, endDate: schema.requests.endDate, halfDay: schema.requests.halfDay, days: schema.requests.days,
    reason: schema.requests.reason, isRegularization: schema.requests.isRegularization, attachmentId: schema.requests.attachmentId,
    createdAt: schema.requests.createdAt, decidedAt: schema.requests.decidedAt, decisionComment: schema.requests.decisionComment,
    cancelReason: schema.requests.cancelReason, requestedBy: schema.requests.requestedBy,
    employeeId: schema.employees.id, firstName: schema.employees.firstName, lastName: schema.employees.lastName, matricule: schema.employees.matricule,
    teamName: schema.teams.name, requesterName: requester.displayName, deciderName: decider.displayName,
  }).from(schema.requests)
    .innerJoin(schema.employees, eq(schema.employees.id, schema.requests.employeeId))
    .leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId))
    .innerJoin(requester, eq(requester.id, schema.requests.requestedBy))
    .leftJoin(decider, eq(decider.id, schema.requests.decidedBy))
    .where(where.length ? and(...where) : undefined)
    .orderBy(f.status === "PENDING" ? schema.requests.startDate : desc(schema.requests.createdAt))
    .limit(f.limit ?? 300);
}

/** Solde du mois et compteurs utiles à la décision (F701). */
export async function employeeMonthBalance(employeeId: string, y: number, m: number) {
  const { monthlyQuota, iso, daysInMonth } = await import("./rules");
  const first = iso(y, m, 1), last = iso(y, m, daysInMonth(y, m));
  const [rest, off, abs] = await Promise.all([
    restDaysFor(db, [employeeId], first, last), holidaysOffBetween(db, first, last),
    db.select({ amount: schema.absences.amount }).from(schema.absences).where(and(eq(schema.absences.employeeId, employeeId), gte(schema.absences.date, first), lte(schema.absences.date, last))),
  ]);
  const q = monthlyQuota(y, m, rest.get(employeeId)!, off);
  const absent = abs.reduce((s, a) => s + Number(a.amount), 0);
  return { quota: q.quota, rest: q.rest, absent, balance: q.quota - absent };
}

export const pendingCount = async () =>
  (await db.select({ n: sql<number>`count(*)::int` }).from(schema.requests).where(eq(schema.requests.status, "PENDING")))[0].n;
void ne;
