import "server-only";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { AppError, isDG } from "@/server/auth/rbac";
import type { CurrentUser } from "@/server/auth/session";
import type { Role } from "@/server/db/schema";
import { hashPassword, temporaryPassword } from "@/server/auth/password";
import { audit } from "./audit";

export async function listUsers() {
  return db.select({
    id: schema.users.id, email: schema.users.email, role: schema.users.role, displayName: schema.users.displayName,
    isActive: schema.users.isActive, lastLoginAt: schema.users.lastLoginAt, lockedUntil: schema.users.lockedUntil,
    mustChangePassword: schema.users.mustChangePassword, employeeId: schema.users.employeeId, teamName: schema.teams.name,
  }).from(schema.users)
    .leftJoin(schema.employees, eq(schema.employees.id, schema.users.employeeId))
    .leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId))
    .orderBy(asc(schema.users.role), asc(schema.users.displayName));
}

/**
 * Le responsable du personnel gère les comptes de chef d'équipe et d'employé ; les comptes
 * d'administrateur (responsable du personnel, Directeur général) relèvent du Directeur général.
 * Personne ne modifie son propre compte ici.
 */
export function canManageRole(actorRole: Role, targetRole: Role) {
  return targetRole === "CHEF_EQUIPE" || targetRole === "EMPLOYE" || isDG(actorRole);
}
function assertCanManage(actor: CurrentUser, targetRole: Role, targetId?: string) {
  if (targetId && targetId === actor.id) throw new AppError("errors.selfAction");
  if (!canManageRole(actor.role, targetRole)) throw new AppError("errors.forbidden");
}

export async function createUser(actor: CurrentUser, input: { email: string; role: Role; employeeId: string | null; displayName: string | null }) {
  assertCanManage(actor, input.role);
  if ((input.role === "CHEF_EQUIPE" || input.role === "EMPLOYE") && !input.employeeId) throw new AppError("errors.employeeRequired");
  let displayName = input.displayName;
  if (input.employeeId) {
    const [emp] = await db.select().from(schema.employees).where(eq(schema.employees.id, input.employeeId));
    if (!emp || emp.status === "LEFT") throw new AppError("errors.notFound");
    const [existing] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.employeeId, input.employeeId));
    if (existing) throw new AppError("errors.employeeHasAccount");
    displayName = displayName || `${emp.firstName} ${emp.lastName}`;
  }
  if (!displayName) throw new AppError("errors.required");
  const temp = temporaryPassword();
  const [row] = await db.insert(schema.users).values({
    email: input.email, role: input.role, employeeId: input.employeeId, displayName, passwordHash: await hashPassword(temp), mustChangePassword: true,
  }).returning({ id: schema.users.id });
  await audit(db, actor, { action: "user.create", entity: "user", entityId: row.id, after: { email: input.email, role: input.role, employeeId: input.employeeId } });
  return temp;
}

export async function resetUserPassword(actor: CurrentUser, userId: string) {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!u) throw new AppError("errors.notFound");
  assertCanManage(actor, u.role, u.id);
  const temp = temporaryPassword();
  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ passwordHash: await hashPassword(temp), mustChangePassword: true, failedAttempts: 0, lockedUntil: null, updatedAt: new Date() })
      .where(eq(schema.users.id, userId));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
    await tx.update(schema.passwordResetRequests).set({ handledAt: new Date(), handledBy: actor.id })
      .where(and(eq(schema.passwordResetRequests.userId, userId), isNull(schema.passwordResetRequests.handledAt)));
    await audit(tx, actor, { action: "user.passwordReset", entity: "user", entityId: userId });
  });
  return temp;
}

export async function setUserActive(actor: CurrentUser, userId: string, active: boolean) {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!u) throw new AppError("errors.notFound");
  assertCanManage(actor, u.role, u.id);
  await db.transaction(async (tx) => {
    if (!active && u.role === "DIRECTEUR_GENERAL") {
      // Les comptes DG actifs sont verrouillés : deux désactivations simultanées ne peuvent pas laisser zéro DG.
      const dgs = await tx.select({ id: schema.users.id }).from(schema.users)
        .where(and(eq(schema.users.role, "DIRECTEUR_GENERAL"), eq(schema.users.isActive, true))).for("update");
      if (dgs.filter((d) => d.id !== u.id).length < 1) throw new AppError("errors.lastDG");
    }
    await tx.update(schema.users).set({ isActive: active, failedAttempts: 0, lockedUntil: null, updatedAt: new Date() }).where(eq(schema.users.id, userId));
    if (!active) await tx.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
    await audit(tx, actor, { action: active ? "user.activate" : "user.deactivate", entity: "user", entityId: userId });
  });
}

export async function pendingResets() {
  return db.select({ id: schema.passwordResetRequests.id, email: schema.passwordResetRequests.email, userId: schema.passwordResetRequests.userId,
    createdAt: schema.passwordResetRequests.createdAt, displayName: schema.users.displayName, role: schema.users.role })
    .from(schema.passwordResetRequests).leftJoin(schema.users, eq(schema.users.id, schema.passwordResetRequests.userId))
    .where(isNull(schema.passwordResetRequests.handledAt)).orderBy(desc(schema.passwordResetRequests.createdAt));
}

export async function recentLogins(limit = 50) {
  return db.select().from(schema.loginAttempts).orderBy(desc(schema.loginAttempts.createdAt)).limit(limit);
}

/** Suppression des données fictives de démonstration (Directeur général uniquement). */
export async function purgeDemo(actor: CurrentUser) {
  if (!isDG(actor.role)) throw new AppError("errors.forbidden");
  await db.transaction(async (tx) => {
    const emps = await tx.select({ id: schema.employees.id }).from(schema.employees).where(eq(schema.employees.isDemo, true));
    const ids = emps.map((e) => e.id);
    const demoUsers = await tx.select({ id: schema.users.id }).from(schema.users)
      .where(sql`${schema.users.email} like '%@demo.sinomart.td' or ${ids.length ? inArray(schema.users.employeeId, ids) : sql`false`}`);
    const uids = demoUsers.map((u) => u.id);
    if (uids.length) {
      await tx.update(schema.users).set({ isActive: false, employeeId: null }).where(inArray(schema.users.id, uids));
      await tx.delete(schema.sessions).where(inArray(schema.sessions.userId, uids));
      await tx.delete(schema.notifications).where(inArray(schema.notifications.userId, uids));
    }
    if (ids.length) {
      await tx.delete(schema.absences).where(inArray(schema.absences.employeeId, ids));
      await tx.delete(schema.requests).where(inArray(schema.requests.employeeId, ids));
      await tx.delete(schema.disciplinary).where(inArray(schema.disciplinary.employeeId, ids));
      await tx.delete(schema.attachments).where(inArray(schema.attachments.employeeId, ids));
      await tx.delete(schema.restDays).where(inArray(schema.restDays.employeeId, ids));
      await tx.delete(schema.assignments).where(inArray(schema.assignments.employeeId, ids));
      await tx.update(schema.teams).set({ leaderId: null, deputyId: null }).where(eq(schema.teams.isDemo, true));
      // Une équipe réelle peut avoir eu un employé fictif comme chef ou suppléant.
      await tx.update(schema.teams).set({ leaderId: null }).where(inArray(schema.teams.leaderId, ids));
      await tx.update(schema.teams).set({ deputyId: null, deputyFrom: null, deputyTo: null }).where(inArray(schema.teams.deputyId, ids));
      await tx.delete(schema.employees).where(inArray(schema.employees.id, ids));
    }
    const teams = await tx.select({ id: schema.teams.id }).from(schema.teams).where(eq(schema.teams.isDemo, true));
    if (teams.length) {
      // Des employés réels ont pu être affectés un temps à une équipe fictive : on détache ces références.
      const demoTeamIds = teams.map((t) => t.id);
      await tx.update(schema.assignments).set({ teamId: null }).where(inArray(schema.assignments.teamId, demoTeamIds));
      await tx.update(schema.employees).set({ teamId: null, role: "MEMBER" }).where(inArray(schema.employees.teamId, demoTeamIds));
      await tx.delete(schema.schedules).where(inArray(schema.schedules.teamId, teams.map((t) => t.id)));
      await tx.delete(schema.teams).where(eq(schema.teams.isDemo, true));
    }
    await audit(tx, actor, { action: "demo.purge", entity: "system", after: { employees: ids.length, users: uids.length, teams: teams.length } });
  });
}

export const demoCount = async () =>
  (await db.select({ n: sql<number>`count(*)::int` }).from(schema.employees).where(eq(schema.employees.isDemo, true)))[0].n;
