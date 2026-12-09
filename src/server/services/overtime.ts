import "server-only";
import { and, asc, between, desc, eq, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/server/db";
import type { CurrentUser } from "@/server/auth/session";
import { AppError, canAccessEmployee, getScope, isAdmin, isDG } from "@/server/auth/rbac";
import { audit } from "./audit";
import { notifyAdmins, notifyUsers } from "./notifications";
import { addDays, daysInMonth, iso, todayNdjamena, type ISODate } from "./rules";

/** RG50 — bornes d'une saisie : 0,5 h à 12 h par saisie, 12 h au plus par employé et par jour, au plus 31 jours en arrière. */
export const OVERTIME_MIN = 0.5;
export const OVERTIME_MAX_PER_DAY = 12;
export const OVERTIME_LOOKBACK_DAYS = 31;

const fmt = (d: ISODate) => `${d.slice(8)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
const hoursText = (h: number) => String(h).replace(".", ",");

/** Saisie d'heures supplémentaires déjà effectuées. Un administrateur les enregistre validées ; un chef les soumet pour validation. */
export async function createOvertime(user: CurrentUser, input: { employeeId: string; date: ISODate; hours: number; reason: string }) {
  if (user.role === "EMPLOYE") throw new AppError("errors.forbidden");
  const today = todayNdjamena();
  if (input.date > today) throw new AppError("errors.futureDate");
  if (input.date < addDays(today, -OVERTIME_LOOKBACK_DAYS)) throw new AppError("errors.tooOld");
  if (input.hours < OVERTIME_MIN || input.hours > OVERTIME_MAX_PER_DAY || (input.hours * 2) % 1 !== 0) throw new AppError("errors.invalidHours");
  if (!(await canAccessEmployee(user, input.employeeId))) throw new AppError("errors.notFound");
  const admin = isAdmin(user.role);
  await db.transaction(async (tx) => {
    // Verrou sur l'employé : deux saisies simultanées ne peuvent pas dépasser ensemble le plafond journalier.
    const [emp] = await tx.select({ status: schema.employees.status, firstName: schema.employees.firstName, lastName: schema.employees.lastName })
      .from(schema.employees).where(eq(schema.employees.id, input.employeeId)).for("update");
    if (!emp || emp.status === "LEFT") throw new AppError("errors.employeeLeft");
    const [{ used }] = await tx.select({ used: sql<string>`coalesce(sum(${schema.overtime.hours}), 0)` }).from(schema.overtime)
      .where(and(eq(schema.overtime.employeeId, input.employeeId), eq(schema.overtime.date, input.date), inArray(schema.overtime.status, ["PENDING", "APPROVED"])));
    if (Number(used) + input.hours > OVERTIME_MAX_PER_DAY) throw new AppError("errors.overtimeDayCap");
    // Séparation des tâches : un responsable du personnel ne valide pas ses propres heures (le DG le peut).
    const selfEntry = user.employeeId === input.employeeId;
    const autoApprove = admin && (!selfEntry || isDG(user.role));
    const [row] = await tx.insert(schema.overtime).values({
      employeeId: input.employeeId, date: input.date, hours: String(input.hours), reason: input.reason, requestedBy: user.id,
      ...(autoApprove ? { status: "APPROVED" as const, decidedBy: user.id, decidedAt: new Date() } : {}),
    }).returning();
    const name = `${emp.firstName} ${emp.lastName}`;
    if (!autoApprove) await notifyAdmins(tx, "overtimeCreated", { name, date: fmt(input.date), hours: hoursText(input.hours) }, `/overtime?month=${input.date.slice(0, 7)}&status=PENDING`, user.id);
    await audit(tx, user, { action: autoApprove ? "overtime.record" : "overtime.create", entity: "overtime", entityId: row.id, employeeId: input.employeeId,
      after: { date: input.date, hours: input.hours, reason: input.reason } });
  });
}

/** Décision d'un administrateur. La première décision clôt la saisie (même principe que RG14). */
export async function decideOvertime(user: CurrentUser, id: string, approve: boolean, comment: string | null) {
  if (!isAdmin(user.role)) throw new AppError("errors.forbidden");
  if (!approve && !comment) throw new AppError("errors.reasonRequired");
  await db.transaction(async (tx) => {
    const [target] = await tx.select({ employeeId: schema.overtime.employeeId, requestedBy: schema.overtime.requestedBy }).from(schema.overtime).where(eq(schema.overtime.id, id));
    if (!target) throw new AppError("errors.notFound");
    if (!isDG(user.role) && (target.requestedBy === user.id || (user.employeeId && target.employeeId === user.employeeId))) throw new AppError("errors.ownRequest");
    const [row] = await tx.update(schema.overtime).set({ status: approve ? "APPROVED" : "REJECTED", decidedBy: user.id, decidedAt: new Date(), decisionComment: comment })
      .where(and(eq(schema.overtime.id, id), eq(schema.overtime.status, "PENDING"))).returning();
    if (!row) throw new AppError("errors.alreadyDecided");
    const owner = await tx.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.employeeId, row.employeeId));
    await notifyUsers(tx, [row.requestedBy, ...owner.map((o) => o.id)], approve ? "overtimeApproved" : "overtimeRejected",
      { date: fmt(row.date), hours: hoursText(Number(row.hours)) }, `/overtime?month=${row.date.slice(0, 7)}`);
    await audit(tx, user, { action: approve ? "overtime.approve" : "overtime.reject", entity: "overtime", entityId: id, employeeId: row.employeeId, after: { comment } });
  });
}

/** Annulation : l'auteur tant que la saisie est en attente ; un administrateur après validation, avec motif. */
export async function cancelOvertime(user: CurrentUser, id: string, reason: string | null) {
  const admin = isAdmin(user.role);
  await db.transaction(async (tx) => {
    const [row] = await tx.select().from(schema.overtime).where(eq(schema.overtime.id, id)).for("update");
    if (!row || !(await canAccessEmployee(user, row.employeeId))) throw new AppError("errors.notFound");
    if (row.status === "PENDING") {
      if (!admin && row.requestedBy !== user.id) throw new AppError("errors.forbidden");
    } else if (row.status === "APPROVED") {
      if (!admin) throw new AppError("errors.forbidden");
      if (!reason) throw new AppError("errors.reasonRequired");
    } else throw new AppError("errors.alreadyDecided");
    await tx.update(schema.overtime).set({ status: "CANCELLED", decisionComment: reason ?? row.decisionComment }).where(eq(schema.overtime.id, id));
    if (row.requestedBy !== user.id) await notifyUsers(tx, [row.requestedBy], "overtimeCancelled", { date: fmt(row.date), hours: hoursText(Number(row.hours)) }, `/overtime?month=${row.date.slice(0, 7)}`);
    await audit(tx, user, { action: "overtime.cancel", entity: "overtime", entityId: id, employeeId: row.employeeId, before: { status: row.status }, after: { reason } });
  });
}

const requester = alias(schema.users, "ot_requester");
const decider = alias(schema.users, "ot_decider");

/** Saisies d'un mois dans le périmètre de l'utilisateur (un employé ne voit que les siennes). */
export async function listOvertime(user: CurrentUser, y: number, m: number, status?: string) {
  const first = iso(y, m, 1), last = iso(y, m, daysInMonth(y, m));
  const scope = await getScope(user);
  const conds = [between(schema.overtime.date, first, last)];
  if (status && ["PENDING", "APPROVED", "REJECTED", "CANCELLED"].includes(status)) conds.push(eq(schema.overtime.status, status as "PENDING"));
  if (!scope.all) {
    const own = user.employeeId ? [eq(schema.overtime.employeeId, user.employeeId)] : [];
    const team = scope.teamIds.length ? [inArray(schema.employees.teamId, scope.teamIds)] : [];
    if (!own.length && !team.length) return [];
    conds.push(user.role === "EMPLOYE" ? own[0] : sql`(${sql.join([...own, ...team], sql` or `)})`);
  }
  return db.select({
    id: schema.overtime.id, employeeId: schema.overtime.employeeId, date: schema.overtime.date, hours: schema.overtime.hours, reason: schema.overtime.reason,
    status: schema.overtime.status, requestedBy: schema.overtime.requestedBy, decidedAt: schema.overtime.decidedAt, decisionComment: schema.overtime.decisionComment,
    createdAt: schema.overtime.createdAt, firstName: schema.employees.firstName, lastName: schema.employees.lastName, matricule: schema.employees.matricule,
    teamName: schema.teams.name, requesterName: requester.displayName, deciderName: decider.displayName,
  }).from(schema.overtime)
    .innerJoin(schema.employees, eq(schema.employees.id, schema.overtime.employeeId))
    .leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId))
    .innerJoin(requester, eq(requester.id, schema.overtime.requestedBy))
    .leftJoin(decider, eq(decider.id, schema.overtime.decidedBy))
    .where(and(...conds)).orderBy(desc(schema.overtime.date), asc(schema.employees.lastName));
}

/** Total des heures validées par employé sur un mois (récapitulatif M10). */
export async function approvedOvertimeByEmployee(employeeIds: string[], first: ISODate, last: ISODate) {
  if (!employeeIds.length) return new Map<string, number>();
  const rows = await db.select({ employeeId: schema.overtime.employeeId, total: sql<string>`sum(${schema.overtime.hours})` }).from(schema.overtime)
    .where(and(inArray(schema.overtime.employeeId, employeeIds), between(schema.overtime.date, first, last), eq(schema.overtime.status, "APPROVED")))
    .groupBy(schema.overtime.employeeId);
  return new Map(rows.map((r) => [r.employeeId, Number(r.total)]));
}
