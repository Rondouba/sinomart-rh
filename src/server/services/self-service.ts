import "server-only";
import { and, asc, between, count, desc, eq, gte, inArray } from "drizzle-orm";
import { db, schema } from "@/server/db";
import type { CurrentUser } from "@/server/auth/session";
import { AppError, canAccessTeam } from "@/server/auth/rbac";
import { audit } from "./audit";
import { notifyUsers, teamLeaderUserIds } from "./notifications";
import { employeeMonthBalance } from "./requests";
import { addDays, diffDays, todayNdjamena, type ISODate } from "./rules";

/** Espace personnel d'un employé : solde du mois, prochains repos, demandes et souhaits récents. */
export async function myDashboard(user: CurrentUser) {
  const today = todayNdjamena();
  if (!user.employeeId) return { today, employee: null } as const;
  const empId = user.employeeId;
  const horizon = addDays(today, 13);
  const [[emp], balance, rest, requests, [{ pending }], wishes] = await Promise.all([
    db.select({ firstName: schema.employees.firstName, lastName: schema.employees.lastName, matricule: schema.employees.matricule, teamName: schema.teams.name })
      .from(schema.employees).leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId)).where(eq(schema.employees.id, empId)),
    employeeMonthBalance(empId, Number(today.slice(0, 4)), Number(today.slice(5, 7))),
    db.select({ date: schema.restDays.date }).from(schema.restDays)
      .where(and(eq(schema.restDays.employeeId, empId), between(schema.restDays.date, today, horizon))).orderBy(asc(schema.restDays.date)),
    db.select({ id: schema.requests.id, number: schema.requests.number, type: schema.requests.type, status: schema.requests.status,
      startDate: schema.requests.startDate, endDate: schema.requests.endDate })
      .from(schema.requests).where(eq(schema.requests.employeeId, empId)).orderBy(desc(schema.requests.createdAt)).limit(5),
    db.select({ pending: count() }).from(schema.requests).where(and(eq(schema.requests.employeeId, empId), eq(schema.requests.status, "PENDING"))),
    listMyWishes(empId),
  ]);
  return { today, employee: emp ?? null, balance, rest: rest.map((r) => r.date), requests, pending, wishes } as const;
}

export function listMyWishes(employeeId: string) {
  return db.select({ id: schema.restWishes.id, date: schema.restWishes.date, note: schema.restWishes.note, status: schema.restWishes.status })
    .from(schema.restWishes).where(and(eq(schema.restWishes.employeeId, employeeId), gte(schema.restWishes.date, addDays(todayNdjamena(), -31))))
    .orderBy(asc(schema.restWishes.date));
}

/** Souhait de jour de repos : uniquement pour soi, à venir, dans les 4 prochains mois. Le chef est prévenu. */
export async function addRestWish(user: CurrentUser, date: ISODate, note: string | null) {
  if (!user.employeeId) throw new AppError("errors.employeeRequired");
  const today = todayNdjamena();
  if (date <= today) throw new AppError("errors.pastDateLocked");
  if (diffDays(today, date) > 120) throw new AppError("errors.tooFarAhead");
  const empId = user.employeeId;
  await db.transaction(async (tx) => {
    const [emp] = await tx.select({ teamId: schema.employees.teamId, status: schema.employees.status, firstName: schema.employees.firstName, lastName: schema.employees.lastName })
      .from(schema.employees).where(eq(schema.employees.id, empId));
    if (!emp || emp.status === "LEFT") throw new AppError("errors.employeeLeft");
    const [{ n }] = await tx.select({ n: count() }).from(schema.restWishes)
      .where(and(eq(schema.restWishes.employeeId, empId), eq(schema.restWishes.status, "PENDING"), gte(schema.restWishes.date, today)));
    if (n >= 10) throw new AppError("errors.tooManyWishes");
    const [row] = await tx.insert(schema.restWishes).values({ employeeId: empId, date, note, createdBy: user.id })
      .onConflictDoUpdate({ target: [schema.restWishes.employeeId, schema.restWishes.date], set: { note, status: "PENDING", decidedBy: null, decidedAt: null } })
      .returning();
    if (emp.teamId) {
      const leaders = await teamLeaderUserIds(tx, emp.teamId);
      const month = date.slice(0, 7);
      await notifyUsers(tx, leaders.filter((id) => id !== user.id), "restWishCreated",
        { name: `${emp.firstName} ${emp.lastName}`, date: `${date.slice(8)}/${date.slice(5, 7)}/${date.slice(0, 4)}` },
        `/planning?team=${emp.teamId}&month=${month}`);
    }
    await audit(tx, user, { action: "restWish.create", entity: "restWish", entityId: row.id, employeeId: empId, after: { date, note } });
  });
}

export async function cancelRestWish(user: CurrentUser, id: string) {
  if (!user.employeeId) throw new AppError("errors.forbidden");
  const [row] = await db.delete(schema.restWishes)
    .where(and(eq(schema.restWishes.id, id), eq(schema.restWishes.employeeId, user.employeeId), eq(schema.restWishes.status, "PENDING"))).returning();
  if (!row) throw new AppError("errors.notFound");
  await audit(db, user, { action: "restWish.cancel", entity: "restWish", entityId: id, employeeId: row.employeeId });
}

/** Le chef (ou un administrateur) décline un souhait ; un souhait accepté l'est en posant le repos dans le planning. */
export async function declineRestWish(user: CurrentUser, id: string) {
  await db.transaction(async (tx) => {
    const [w] = await tx.select({ id: schema.restWishes.id, employeeId: schema.restWishes.employeeId, date: schema.restWishes.date, teamId: schema.employees.teamId })
      .from(schema.restWishes).innerJoin(schema.employees, eq(schema.employees.id, schema.restWishes.employeeId))
      .where(eq(schema.restWishes.id, id));
    if (!w || !w.teamId || !(await canAccessTeam(user, w.teamId))) throw new AppError("errors.notFound");
    await tx.update(schema.restWishes).set({ status: "DECLINED", decidedBy: user.id, decidedAt: new Date() }).where(eq(schema.restWishes.id, id));
    const owner = await tx.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.employeeId, w.employeeId));
    await notifyUsers(tx, owner.map((o) => o.id), "restWishDeclined", { date: `${w.date.slice(8)}/${w.date.slice(5, 7)}/${w.date.slice(0, 4)}` }, "/dashboard");
    await audit(tx, user, { action: "restWish.decline", entity: "restWish", entityId: id, employeeId: w.employeeId });
  });
}

/** Souhaits en attente pour un mois et une liste d'employés (affichés dans la grille du planning). */
export function wishesForPlanning(employeeIds: string[], from: ISODate, to: ISODate) {
  if (!employeeIds.length) return Promise.resolve([]);
  return db.select({ id: schema.restWishes.id, employeeId: schema.restWishes.employeeId, date: schema.restWishes.date, note: schema.restWishes.note, status: schema.restWishes.status })
    .from(schema.restWishes).where(and(inArray(schema.restWishes.employeeId, employeeIds), between(schema.restWishes.date, from, to)));
}
