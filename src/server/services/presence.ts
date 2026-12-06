import "server-only";
import { and, asc, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/server/db";
import type { CurrentUser } from "@/server/auth/session";
import { getScope, isAdmin } from "@/server/auth/rbac";
import type { PresenceStatus } from "@/lib/presence";
import { audit } from "./audit";
import { startConversation } from "./messaging";
import { teamLeaderUserIds } from "./notifications";

/**
 * Tableau de présence : la direction voit tout le personnel ; un chef voit ses équipes
 * (et l'encadrement, pour savoir qui joindre). Trié : en ligne d'abord.
 */
export async function listPresence(user: CurrentUser) {
  const u = schema.users, e = schema.employees;
  const rows = await db.select({
    id: u.id, name: u.displayName, role: u.role, lastSeenAt: u.lastSeenAt, lastLoginAt: u.lastLoginAt,
    status: u.presenceStatus, note: u.presenceNote, statusAt: u.presenceUpdatedAt,
    matricule: e.matricule, teamId: e.teamId, team: schema.teams.name,
  }).from(u)
    .leftJoin(e, eq(e.id, u.employeeId))
    .leftJoin(schema.teams, eq(schema.teams.id, e.teamId))
    .where(eq(u.isActive, true)).orderBy(asc(u.displayName));
  if (isAdmin(user.role)) return rows;
  const scope = await getScope(user);
  const teamIds = "teamIds" in scope ? scope.teamIds : [];
  return rows.filter((r) => r.role === "RESP_PERSONNEL" || r.role === "DIRECTEUR_GENERAL" || (r.teamId && teamIds.includes(r.teamId)));
}

/**
 * Statut déclaré (disponible, en réunion, en déplacement, absent) avec un message facultatif.
 * Sur demande, un message est envoyé au chef d'équipe et/ou à la direction, dans la messagerie.
 */
export async function setMyStatus(user: CurrentUser, input: { status: PresenceStatus; note: string | null; notifyLeader: boolean; notifyManagement: boolean; message: string }) {
  await db.update(schema.users).set({ presenceStatus: input.status, presenceNote: input.note, presenceUpdatedAt: new Date() })
    .where(eq(schema.users.id, user.id));
  await audit(db, user, { action: "presence.update", entity: "user", entityId: user.id, after: { status: input.status, note: input.note } });

  const recipients = new Set<string>();
  if (input.notifyLeader && user.employeeId) {
    const [emp] = await db.select({ teamId: schema.employees.teamId }).from(schema.employees).where(eq(schema.employees.id, user.employeeId));
    if (emp?.teamId) for (const id of await teamLeaderUserIds(db, emp.teamId)) recipients.add(id);
  }
  if (input.notifyManagement) {
    const mgmt = await db.select({ id: schema.users.id }).from(schema.users)
      .where(and(eq(schema.users.isActive, true), inArray(schema.users.role, ["RESP_PERSONNEL", "DIRECTEUR_GENERAL"])));
    for (const m of mgmt) recipients.add(m.id);
  }
  recipients.delete(user.id);
  // Une conversation par destinataire (la conversation existante est reprise), pour une réponse directe.
  for (const id of [...recipients].slice(0, 10)) await startConversation(user, [id], null, input.message);
  return recipients.size;
}
