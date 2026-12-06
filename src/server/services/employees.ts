import "server-only";
import { and, asc, eq, gt, ilike, inArray, isNull, ne, or, sql, type SQL } from "drizzle-orm";
import { db, schema, type Tx } from "@/server/db";
import { AppError, getScope, isDG } from "@/server/auth/rbac";
import type { CurrentUser } from "@/server/auth/session";
import type { EmployeeInput } from "@/server/validation";
import { audit } from "./audit";
import { todayNdjamena } from "./rules";

export type EmployeeFilters = { q?: string; positionId?: number; teamId?: string; status?: string };

export async function listEmployees(user: CurrentUser, f: EmployeeFilters) {
  const scope = await getScope(user);
  const where: SQL[] = [];
  if (!scope.all) {
    if (!scope.teamIds.length) return [];
    where.push(inArray(schema.employees.teamId, scope.teamIds));
  }
  if (f.q) {
    const like = `%${f.q.replace(/[%_\\]/g, (c) => "\\" + c)}%`;
    where.push(or(
      ilike(schema.employees.lastName, like), ilike(schema.employees.firstName, like),
      ilike(schema.employees.matricule, like), ilike(schema.employees.altName, like),
      ilike(sql`${schema.employees.firstName} || ' ' || ${schema.employees.lastName}`, like),
    )!);
  }
  if (f.positionId) where.push(eq(schema.employees.positionId, f.positionId));
  if (f.teamId) where.push(eq(schema.employees.teamId, f.teamId));
  if (f.status === "ACTIVE" || f.status === "SUSPENDED" || f.status === "LEFT") where.push(eq(schema.employees.status, f.status));
  else where.push(ne(schema.employees.status, "LEFT"));
  return db.select({
    id: schema.employees.id, matricule: schema.employees.matricule, firstName: schema.employees.firstName, lastName: schema.employees.lastName,
    altName: schema.employees.altName, role: schema.employees.role, status: schema.employees.status, phone: schema.employees.phone,
    positionCode: schema.positions.code, positionName: schema.positions.name, teamName: schema.teams.name, teamId: schema.employees.teamId,
    isDemo: schema.employees.isDemo,
  }).from(schema.employees)
    .innerJoin(schema.positions, eq(schema.positions.id, schema.employees.positionId))
    .leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId))
    .where(and(...where))
    .orderBy(asc(schema.employees.lastName), asc(schema.employees.firstName))
    .limit(1000);
}

export async function getEmployee(id: string) {
  const [row] = await db.select({ e: schema.employees, positionCode: schema.positions.code, positionName: schema.positions.name, teamName: schema.teams.name })
    .from(schema.employees)
    .innerJoin(schema.positions, eq(schema.positions.id, schema.employees.positionId))
    .leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId))
    .where(eq(schema.employees.id, id));
  return row ?? null;
}

/** Cohérence poste / équipe / chef : une équipe a un seul chef (chapitre 3). */
async function syncLeadership(tx: Tx, employeeId: string, teamId: string | null, role: "LEADER" | "MEMBER", prevTeamId: string | null) {
  if (prevTeamId && prevTeamId !== teamId) {
    await tx.update(schema.teams).set({ leaderId: null }).where(and(eq(schema.teams.id, prevTeamId), eq(schema.teams.leaderId, employeeId)));
  }
  if (!teamId) return;
  const [team] = await tx.select().from(schema.teams).where(eq(schema.teams.id, teamId));
  if (!team || !team.isActive) throw new AppError("errors.teamNotFound");
  if (role === "LEADER") {
    if (team.leaderId && team.leaderId !== employeeId) {
      await tx.update(schema.employees).set({ role: "MEMBER", updatedAt: new Date() }).where(eq(schema.employees.id, team.leaderId));
    }
    await tx.update(schema.teams).set({ leaderId: employeeId, updatedAt: new Date() }).where(eq(schema.teams.id, teamId));
  } else if (team.leaderId === employeeId) {
    await tx.update(schema.teams).set({ leaderId: null, updatedAt: new Date() }).where(eq(schema.teams.id, teamId));
  }
}

async function recordAssignment(tx: Tx, employeeId: string, teamId: string | null, role: "LEADER" | "MEMBER") {
  const today = todayNdjamena();
  await tx.update(schema.assignments).set({ toDate: today })
    .where(and(eq(schema.assignments.employeeId, employeeId), isNull(schema.assignments.toDate)));
  await tx.insert(schema.assignments).values({ employeeId, teamId, role, fromDate: today });
}

async function checkTeamPosition(tx: Tx, teamId: string | null, positionId: number) {
  if (!teamId) return;
  const [team] = await tx.select({ positionId: schema.teams.positionId }).from(schema.teams).where(eq(schema.teams.id, teamId));
  if (!team) throw new AppError("errors.teamNotFound");
  if (team.positionId !== positionId) throw new AppError("errors.teamPositionMismatch");
}

export async function createEmployee(user: CurrentUser, input: EmployeeInput) {
  return db.transaction(async (tx) => {
    await checkTeamPosition(tx, input.teamId, input.positionId);
    const [row] = await tx.insert(schema.employees).values({ ...input, matricule: input.matricule.toUpperCase() }).returning();
    await syncLeadership(tx, row.id, input.teamId, input.role, null);
    await recordAssignment(tx, row.id, input.teamId, input.role);
    await audit(tx, user, { action: "employee.create", entity: "employee", entityId: row.id, employeeId: row.id, after: row });
    return row;
  });
}

export async function updateEmployee(user: CurrentUser, id: string, input: EmployeeInput) {
  return db.transaction(async (tx) => {
    const [before] = await tx.select().from(schema.employees).where(eq(schema.employees.id, id)).for("update");
    if (!before) throw new AppError("errors.notFound");
    if (before.status === "LEFT") throw new AppError("errors.employeeLeft");
    await checkTeamPosition(tx, input.teamId, input.positionId);
    const [after] = await tx.update(schema.employees).set({ ...input, matricule: input.matricule.toUpperCase(), updatedAt: new Date() })
      .where(eq(schema.employees.id, id)).returning();
    if (before.teamId !== input.teamId || before.role !== input.role) {
      await syncLeadership(tx, id, input.teamId, input.role, before.teamId);
      await recordAssignment(tx, id, input.teamId, input.role);
    }
    await audit(tx, user, { action: "employee.update", entity: "employee", entityId: id, employeeId: id, before, after });
    return after;
  });
}

/** RG29 — désactivation, jamais de suppression ; le compte lié est bloqué le jour même. */
export async function deactivateEmployee(user: CurrentUser, id: string, exitDate: string, reason: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(schema.employees).where(eq(schema.employees.id, id)).for("update");
    if (!before) throw new AppError("errors.notFound");
    if (before.status === "LEFT") throw new AppError("errors.employeeLeft");
    // Les comptes liés à la fiche sont désactivés : on applique les mêmes garde-fous
    // que dans la gestion des comptes (pas soi-même, DG réservé au DG, jamais le dernier DG).
    const linked = await tx.select().from(schema.users).where(eq(schema.users.employeeId, id));
    for (const u of linked) {
      if (u.id === user.id) throw new AppError("errors.selfAction");
      if (u.role !== "CHEF_EQUIPE" && u.role !== "EMPLOYE" && !isDG(user.role)) throw new AppError("errors.forbidden");
      if (u.role === "DIRECTEUR_GENERAL") {
        const [{ n }] = await tx.select({ n: sql<number>`count(*)::int` }).from(schema.users)
          .where(and(eq(schema.users.role, "DIRECTEUR_GENERAL"), eq(schema.users.isActive, true), ne(schema.users.id, u.id)));
        if (n < 1) throw new AppError("errors.lastDG");
      }
    }
    await tx.update(schema.employees).set({ status: "LEFT", exitDate, exitReason: reason, updatedAt: new Date() }).where(eq(schema.employees.id, id));
    await tx.update(schema.teams).set({ leaderId: null }).where(eq(schema.teams.leaderId, id));
    await tx.update(schema.teams).set({ deputyId: null, deputyFrom: null, deputyTo: null }).where(eq(schema.teams.deputyId, id));
    await tx.update(schema.assignments).set({ toDate: exitDate }).where(and(eq(schema.assignments.employeeId, id), isNull(schema.assignments.toDate)));
    const accounts = await tx.update(schema.users).set({ isActive: false, updatedAt: new Date() }).where(eq(schema.users.employeeId, id)).returning({ id: schema.users.id });
    for (const a of accounts) await tx.delete(schema.sessions).where(eq(schema.sessions.userId, a.id));
    // Les demandes encore en attente sont annulées et les repos planifiés après la sortie retirés.
    await tx.update(schema.requests).set({ status: "CANCELLED", cancelledBy: user.id, cancelledAt: new Date(), cancelReason: reason, updatedAt: new Date() })
      .where(and(eq(schema.requests.employeeId, id), eq(schema.requests.status, "PENDING")));
    await tx.delete(schema.restDays).where(and(eq(schema.restDays.employeeId, id), gt(schema.restDays.date, exitDate)));
    await audit(tx, user, { action: "employee.deactivate", entity: "employee", entityId: id, employeeId: id, before, after: { status: "LEFT", exitDate, reason } });
  });
}

export async function reactivateEmployee(user: CurrentUser, id: string) {
  await db.transaction(async (tx) => {
    const [before] = await tx.select().from(schema.employees).where(eq(schema.employees.id, id));
    if (!before) throw new AppError("errors.notFound");
    if (before.status !== "LEFT") return;
    await tx.update(schema.employees).set({ status: "ACTIVE", exitDate: null, exitReason: null, teamId: null, role: "MEMBER", updatedAt: new Date() })
      .where(eq(schema.employees.id, id));
    await recordAssignment(tx, id, null, "MEMBER");
    await audit(tx, user, { action: "employee.reactivate", entity: "employee", entityId: id, employeeId: id, before });
  });
}

