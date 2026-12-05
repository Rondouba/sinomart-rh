import "server-only";
import { eq, inArray } from "drizzle-orm";
import { db, schema, type Tx } from "@/server/db";

export async function notifyUsers(tx: Tx | typeof db, userIds: string[], kind: string, params: Record<string, string | number>, link?: string) {
  const ids = [...new Set(userIds)].filter(Boolean);
  if (!ids.length) return;
  await tx.insert(schema.notifications).values(ids.map((userId) => ({ userId, kind, params, link: link ?? null })));
}

export async function notifyAdmins(tx: Tx | typeof db, kind: string, params: Record<string, string | number>, link?: string, exceptUserId?: string) {
  const admins = await tx.select({ id: schema.users.id }).from(schema.users)
    .where(inArray(schema.users.role, ["RESP_PERSONNEL", "DIRECTEUR_GENERAL"]));
  await notifyUsers(tx, admins.map((a) => a.id).filter((id) => id !== exceptUserId), kind, params, link);
}

/** Comptes chefs (titulaire et suppléant) liés à une équipe. */
export async function teamLeaderUserIds(tx: Tx | typeof db, teamId: string) {
  const [team] = await tx.select().from(schema.teams).where(eq(schema.teams.id, teamId));
  if (!team) return [];
  const empIds = [team.leaderId, team.deputyId].filter((x): x is string => Boolean(x));
  if (!empIds.length) return [];
  const rows = await tx.select({ id: schema.users.id }).from(schema.users).where(inArray(schema.users.employeeId, empIds));
  return rows.map((r) => r.id);
}
