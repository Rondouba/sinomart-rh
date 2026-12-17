import "server-only";
import { fmtDate } from "@/lib/utils";
import { and, asc, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db, schema } from "@/server/db";
import { AppError, isAdmin } from "@/server/auth/rbac";
import type { CurrentUser } from "@/server/auth/session";
import { audit } from "./audit";
import { notifyUsers } from "./notifications";
import { todayNdjamena } from "./rules";

const leader = alias(schema.employees, "leader");
const deputy = alias(schema.employees, "deputy");

export async function listTeams(opts: { includeInactive?: boolean } = {}) {
  const members = db.select({ teamId: schema.employees.teamId, n: count().as("n") }).from(schema.employees)
    .where(ne(schema.employees.status, "LEFT")).groupBy(schema.employees.teamId).as("members");
  return db.select({
    id: schema.teams.id, name: schema.teams.name, isActive: schema.teams.isActive, positionId: schema.teams.positionId,
    positionCode: schema.positions.code, positionName: schema.positions.name,
    leaderId: schema.teams.leaderId, leaderName: sql<string | null>`${leader.firstName} || ' ' || ${leader.lastName}`,
    deputyId: schema.teams.deputyId, deputyName: sql<string | null>`${deputy.firstName} || ' ' || ${deputy.lastName}`,
    deputyFrom: schema.teams.deputyFrom, deputyTo: schema.teams.deputyTo,
    members: sql<number>`coalesce(${members.n}, 0)::int`,
  }).from(schema.teams)
    .innerJoin(schema.positions, eq(schema.positions.id, schema.teams.positionId))
    .leftJoin(leader, eq(leader.id, schema.teams.leaderId))
    .leftJoin(deputy, eq(deputy.id, schema.teams.deputyId))
    .leftJoin(members, eq(members.teamId, schema.teams.id))
    .where(opts.includeInactive ? undefined : eq(schema.teams.isActive, true))
    .orderBy(asc(schema.positions.id), asc(schema.teams.name));
}

export async function createTeam(user: CurrentUser, name: string, positionId: number) {
  const [row] = await db.insert(schema.teams).values({ name, positionId }).returning();
  await audit(db, user, { action: "team.create", entity: "team", entityId: row.id, after: row });
}

export async function renameTeam(user: CurrentUser, id: string, name: string) {
  const [before] = await db.select().from(schema.teams).where(eq(schema.teams.id, id));
  if (!before) throw new AppError("errors.notFound");
  await db.update(schema.teams).set({ name, updatedAt: new Date() }).where(eq(schema.teams.id, id));
  await audit(db, user, { action: "team.update", entity: "team", entityId: id, before: { name: before.name }, after: { name } });
}

/** F402 — désignation du chef ; l'ancien chef redevient membre. */
export async function setLeader(user: CurrentUser, teamId: string, employeeId: string | null) {
  await db.transaction(async (tx) => {
    const [team] = await tx.select().from(schema.teams).where(eq(schema.teams.id, teamId)).for("update");
    if (!team) throw new AppError("errors.notFound");
    if (employeeId) {
      const [emp] = await tx.select().from(schema.employees).where(eq(schema.employees.id, employeeId));
      if (!emp || emp.status === "LEFT") throw new AppError("errors.notFound");
      if (emp.teamId !== teamId) throw new AppError("errors.leaderNotInTeam");
      const [other] = await tx.select({ id: schema.teams.id }).from(schema.teams)
        .where(and(eq(schema.teams.leaderId, employeeId), ne(schema.teams.id, teamId)));
      if (other) throw new AppError("errors.alreadyLeader");
      await tx.update(schema.employees).set({ role: "LEADER", updatedAt: new Date() }).where(eq(schema.employees.id, employeeId));
      // Le compte « Employé » du nouveau chef reçoit les droits de chef d'équipe.
      await tx.update(schema.users).set({ role: "CHEF_EQUIPE", updatedAt: new Date() })
        .where(and(eq(schema.users.employeeId, employeeId), eq(schema.users.role, "EMPLOYE")));
    }
    if (team.leaderId && team.leaderId !== employeeId) {
      await tx.update(schema.employees).set({ role: "MEMBER", updatedAt: new Date() }).where(eq(schema.employees.id, team.leaderId));
      // L'ancien chef garde son accès, avec les droits d'un employé (sauf s'il est suppléant ailleurs).
      const [stillDeputy] = await tx.select({ id: schema.teams.id }).from(schema.teams).where(eq(schema.teams.deputyId, team.leaderId));
      if (!stillDeputy) {
        await tx.update(schema.users).set({ role: "EMPLOYE", updatedAt: new Date() })
          .where(and(eq(schema.users.employeeId, team.leaderId), eq(schema.users.role, "CHEF_EQUIPE")));
      }
    }
    await tx.update(schema.teams).set({ leaderId: employeeId, updatedAt: new Date() }).where(eq(schema.teams.id, teamId));
    await audit(tx, user, { action: "team.leader", entity: "team", entityId: teamId, before: { leaderId: team.leaderId }, after: { leaderId: employeeId } });
  });
}

/** F404 / chapitre 2.3 — suppléance datée par un autre chef d'équipe. */
export async function setDeputy(user: CurrentUser, teamId: string, employeeId: string | null, from: string | null, to: string | null) {
  await db.transaction(async (tx) => {
    const [team] = await tx.select().from(schema.teams).where(eq(schema.teams.id, teamId));
    if (!team) throw new AppError("errors.notFound");
    if (employeeId) {
      if (!from || !to || to < from) throw new AppError("errors.invalidRange");
      if (employeeId === team.leaderId) throw new AppError("errors.deputyIsLeader");
      const [account] = await tx.select({ id: schema.users.id }).from(schema.users)
        .where(and(eq(schema.users.employeeId, employeeId), eq(schema.users.role, "CHEF_EQUIPE"), eq(schema.users.isActive, true)));
      if (!account) throw new AppError("errors.deputyNeedsAccount");
      await notifyUsers(tx, [account.id], "deputyAssigned", { team: team.name, from: fmtDate(from), to: fmtDate(to) }, "/planning");
    }
    await tx.update(schema.teams).set({ deputyId: employeeId, deputyFrom: employeeId ? from : null, deputyTo: employeeId ? to : null, updatedAt: new Date() })
      .where(eq(schema.teams.id, teamId));
    await audit(tx, user, { action: "team.deputy", entity: "team", entityId: teamId,
      before: { deputyId: team.deputyId, from: team.deputyFrom, to: team.deputyTo }, after: { deputyId: employeeId, from, to } });
  });
}

export async function setTeamActive(user: CurrentUser, teamId: string, active: boolean) {
  if (!active) {
    const [{ n }] = await db.select({ n: count() }).from(schema.employees)
      .where(and(eq(schema.employees.teamId, teamId), ne(schema.employees.status, "LEFT")));
    if (n > 0) throw new AppError("errors.teamNotEmpty");
  }
  await db.update(schema.teams).set({ isActive: active, updatedAt: new Date() }).where(eq(schema.teams.id, teamId));
  await audit(db, user, { action: active ? "team.activate" : "team.deactivate", entity: "team", entityId: teamId });
}

/** Chefs d'équipe disposant d'un compte actif : candidats à une suppléance. */
export async function leaderCandidates() {
  return db.select({ id: schema.employees.id, name: sql<string>`${schema.employees.firstName} || ' ' || ${schema.employees.lastName}` })
    .from(schema.users).innerJoin(schema.employees, eq(schema.employees.id, schema.users.employeeId))
    .where(and(eq(schema.users.role, "CHEF_EQUIPE"), eq(schema.users.isActive, true), ne(schema.employees.status, "LEFT")))
    .orderBy(asc(schema.employees.lastName));
}

export const listPositions = () => db.select().from(schema.positions).orderBy(asc(schema.positions.id));

/**
 * Suppression définitive d'une équipe, réservée aux administrateurs. Ses membres restent dans le personnel,
 * « sans équipe », et leurs repos restent posés ; les plannings de l'équipe sont supprimés.
 * L'historique des affectations garde la trace du passage dans l'équipe, sans le lien vers elle.
 */
export async function deleteTeam(user: CurrentUser, teamId: string) {
  if (!isAdmin(user.role)) throw new AppError("errors.forbidden");
  await db.transaction(async (tx) => {
    const [team] = await tx.select().from(schema.teams).where(eq(schema.teams.id, teamId)).for("update");
    if (!team) throw new AppError("errors.notFound");
    const members = await tx.update(schema.employees).set({ teamId: null, role: "MEMBER", updatedAt: new Date() })
      .where(eq(schema.employees.teamId, teamId)).returning({ id: schema.employees.id, status: schema.employees.status });
    const today = todayNdjamena();
    await tx.update(schema.assignments).set({ toDate: today }).where(and(eq(schema.assignments.teamId, teamId), isNull(schema.assignments.toDate)));
    await tx.update(schema.assignments).set({ teamId: null }).where(eq(schema.assignments.teamId, teamId));
    for (const m of members.filter((x) => x.status !== "LEFT")) {
      await tx.insert(schema.assignments).values({ employeeId: m.id, teamId: null, role: "MEMBER", fromDate: today });
    }
    // Le chef de l'équipe supprimée redevient employé dans l'application, sauf s'il est suppléant ailleurs.
    const deputies = (await tx.select({ id: schema.teams.deputyId }).from(schema.teams).where(ne(schema.teams.id, teamId)))
      .map((r) => r.id).filter((x): x is string => Boolean(x));
    const memberIds = members.map((m) => m.id).filter((x) => !deputies.includes(x));
    if (memberIds.length) {
      await tx.update(schema.users).set({ role: "EMPLOYE", updatedAt: new Date() })
        .where(and(inArray(schema.users.employeeId, memberIds), eq(schema.users.role, "CHEF_EQUIPE")));
    }
    await tx.delete(schema.schedules).where(eq(schema.schedules.teamId, teamId));
    await tx.delete(schema.teams).where(eq(schema.teams.id, teamId));
    await audit(tx, user, { action: "team.delete", entity: "team", entityId: teamId, before: { name: team.name }, after: { members: members.length } });
  });
}
