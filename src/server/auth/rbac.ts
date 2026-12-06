import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { and, eq, gte, lte, or } from "drizzle-orm";
import { db, schema } from "@/server/db";
import type { Role } from "@/server/db/schema";
import { getCurrentUser, type CurrentUser } from "./session";
import { todayNdjamena } from "@/server/services/rules";

export class AppError extends Error {
  constructor(public code: string) { super(code); }
}
export const forbidden = () => new AppError("errors.forbidden");

export const isAdmin = (role: Role) => role === "RESP_PERSONNEL" || role === "DIRECTEUR_GENERAL";
export const isDG = (role: Role) => role === "DIRECTEUR_GENERAL";

/** Pour les pages : redirige vers la connexion si nécessaire. */
export async function requireUser(opts: { allowMustChange?: boolean } = {}): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.mustChangePassword && !opts.allowMustChange) redirect("/change-password");
  return user;
}
/** Pages d'encadrement (personnel, planning) : un simple employé est renvoyé vers son espace. */
export async function requireManagerPage() {
  const user = await requireUser();
  if (user.role === "EMPLOYE") redirect("/dashboard");
  return user;
}
export const MANAGERS: Role[] = ["CHEF_EQUIPE", "RESP_PERSONNEL", "DIRECTEUR_GENERAL"];
export async function requireAdminPage() {
  const user = await requireUser();
  if (!isAdmin(user.role)) redirect("/access-denied");
  return user;
}

/** Pour les actions serveur : lève une erreur au lieu de rediriger. */
export async function actor(roles?: Role[]): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AppError("errors.sessionExpired");
  if (user.mustChangePassword) throw new AppError("errors.mustChangePassword");
  if (roles && !roles.includes(user.role)) throw forbidden();
  return user;
}
export const ADMINS: Role[] = ["RESP_PERSONNEL", "DIRECTEUR_GENERAL"];

export type Scope = { all: true } | { all: false; teamIds: string[] };

/** RG30 — périmètre de données : tout pour un administrateur, l'équipe (et la suppléance en cours) pour un chef. */
export const getScope = cache(async (user: CurrentUser): Promise<Scope> => {
  if (isAdmin(user.role)) return { all: true };
  if (!user.employeeId) return { all: false, teamIds: [] };
  const today = todayNdjamena();
  const rows = await db.select({ id: schema.teams.id }).from(schema.teams).where(and(
    eq(schema.teams.isActive, true),
    or(
      eq(schema.teams.leaderId, user.employeeId),
      and(eq(schema.teams.deputyId, user.employeeId), lte(schema.teams.deputyFrom, today), gte(schema.teams.deputyTo, today)),
    ),
  ));
  return { all: false, teamIds: rows.map((r) => r.id) };
});

export async function canAccessEmployee(user: CurrentUser, employeeId: string) {
  const scope = await getScope(user);
  if (scope.all) return true;
  if (user.employeeId === employeeId) return true;
  const [e] = await db.select({ teamId: schema.employees.teamId }).from(schema.employees).where(eq(schema.employees.id, employeeId));
  return Boolean(e?.teamId && scope.teamIds.includes(e.teamId));
}
export async function assertEmployeeAccess(user: CurrentUser, employeeId: string) {
  if (!(await canAccessEmployee(user, employeeId))) throw forbidden();
}
export async function canAccessTeam(user: CurrentUser, teamId: string) {
  const scope = await getScope(user);
  return scope.all || scope.teamIds.includes(teamId);
}
