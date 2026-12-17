import "server-only";
import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { AppError, isAdmin } from "@/server/auth/rbac";
import type { CurrentUser } from "@/server/auth/session";
import type { Role } from "@/server/db/schema";
import { hashPassword, temporaryPassword } from "@/server/auth/password";
import { open, seal } from "@/server/lib/secret-box";
import { audit } from "./audit";

export async function listUsers() {
  return db.select({
    id: schema.users.id, email: schema.users.email, role: schema.users.role, displayName: schema.users.displayName,
    isActive: schema.users.isActive, lastLoginAt: schema.users.lastLoginAt, lockedUntil: schema.users.lockedUntil,
    mustChangePassword: schema.users.mustChangePassword, employeeId: schema.users.employeeId, teamName: schema.teams.name,
    matricule: schema.employees.matricule, lastSeenAt: schema.users.lastSeenAt, presenceStatus: schema.users.presenceStatus,
    hasTemp: sql<boolean>`${schema.users.tempPasswordEnc} is not null`,
  }).from(schema.users)
    .leftJoin(schema.employees, eq(schema.employees.id, schema.users.employeeId))
    .leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId))
    .where(isNull(schema.users.deletedAt)) // comptes des fiches supprimées : gardés pour l'historique, plus listés
    .orderBy(asc(schema.users.role), asc(schema.users.displayName));
}

/**
 * RG34 — le Responsable du personnel et le Directeur général gèrent tous les comptes, y compris
 * l'un celui de l'autre. Personne ne modifie son propre compte ici.
 */
export function canManageRole(actorRole: Role, _targetRole: Role) {
  return isAdmin(actorRole);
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
    tempPasswordEnc: seal(temp),
  }).returning({ id: schema.users.id });
  await audit(db, actor, { action: "user.create", entity: "user", entityId: row.id, after: { email: input.email, role: input.role, employeeId: input.employeeId } });
  return temp;
}

/** Adresse technique d'un compte d'employé : la connexion se fait avec le matricule. */
export const staffEmail = (matricule: string) => `${matricule.toLowerCase().replace(/[^a-z0-9._-]/g, "")}@personnel.sinomart.td`;
const isTechnicalEmail = (email: string) => /@(personnel|demo|supprime)\.sinomart\.td$/.test(email);

/** Employés actifs et leur accès éventuel, pour le formulaire « Accès d'un employé » des paramètres. */
export async function accessCandidates() {
  const rows = await db.select({
    id: schema.employees.id, matricule: schema.employees.matricule, firstName: schema.employees.firstName, lastName: schema.employees.lastName,
    isLeader: sql<boolean>`${schema.employees.role} = 'LEADER'`, team: schema.teams.name,
    userId: schema.users.id, userRole: schema.users.role, email: schema.users.email, userActive: schema.users.isActive,
  }).from(schema.employees)
    .leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId))
    .leftJoin(schema.users, and(eq(schema.users.employeeId, schema.employees.id), isNull(schema.users.deletedAt)))
    .where(ne(schema.employees.status, "LEFT"))
    .orderBy(asc(schema.employees.lastName), asc(schema.employees.firstName));
  return rows.map((r) => ({ ...r, email: r.email && !isTechnicalEmail(r.email) ? r.email : null }));
}
export type AccessCandidate = Awaited<ReturnType<typeof accessCandidates>>[number];

/**
 * Accès d'un employé, créé ou mis à jour depuis un seul formulaire : l'administrateur choisit la personne,
 * son rôle, et peut indiquer une adresse e-mail (facultative : la connexion se fait avec le matricule).
 * Un mot de passe provisoire est renvoyé à la création, ou quand l'administrateur en demande un nouveau.
 */
export async function grantAccess(actor: CurrentUser, input: { employeeId: string; role: Role; email: string | null; newPassword: boolean }) {
  assertCanManage(actor, input.role);
  const [emp] = await db.select().from(schema.employees).where(eq(schema.employees.id, input.employeeId));
  if (!emp || emp.status === "LEFT") throw new AppError("errors.notFound");
  const [existing] = await db.select().from(schema.users)
    .where(and(eq(schema.users.employeeId, emp.id), isNull(schema.users.deletedAt)));
  const email = input.email ?? (existing && !isTechnicalEmail(existing.email) ? existing.email : staffEmail(emp.matricule));
  const [taken] = await db.select({ id: schema.users.id }).from(schema.users)
    .where(and(eq(schema.users.email, email), existing ? ne(schema.users.id, existing.id) : undefined));
  if (taken) throw new AppError("errors.emailTaken");

  if (!existing) {
    const temp = temporaryPassword();
    const [row] = await db.insert(schema.users).values({
      email, role: input.role, employeeId: emp.id, displayName: `${emp.firstName} ${emp.lastName}`,
      passwordHash: await hashPassword(temp), mustChangePassword: true, tempPasswordEnc: seal(temp),
    }).returning({ id: schema.users.id });
    await audit(db, actor, { action: "user.create", entity: "user", entityId: row.id, employeeId: emp.id, after: { role: input.role, employeeId: emp.id } });
    return { created: true, password: temp, login: emp.matricule };
  }

  assertCanManage(actor, existing.role, existing.id);
  const temp = input.newPassword ? temporaryPassword() : null;
  await db.transaction(async (tx) => {
    const wasAdmin = existing.isActive && (existing.role === "DIRECTEUR_GENERAL" || existing.role === "RESP_PERSONNEL");
    if (wasAdmin && input.role !== "DIRECTEUR_GENERAL" && input.role !== "RESP_PERSONNEL") {
      const admins = await tx.select({ id: schema.users.id }).from(schema.users)
        .where(and(inArray(schema.users.role, ["DIRECTEUR_GENERAL", "RESP_PERSONNEL"]), eq(schema.users.isActive, true))).for("update");
      if (admins.filter((a) => a.id !== existing.id).length < 1) throw new AppError("errors.lastAdmin");
    }
    await tx.update(schema.users).set({
      role: input.role, email, updatedAt: new Date(),
      ...(temp ? { passwordHash: await hashPassword(temp), mustChangePassword: true, tempPasswordEnc: seal(temp), failedAttempts: 0, lockedUntil: null } : {}),
    }).where(eq(schema.users.id, existing.id));
    // Un changement de rôle ou de mot de passe referme les sessions ouvertes : les droits suivent tout de suite.
    if (temp || existing.role !== input.role) await tx.delete(schema.sessions).where(eq(schema.sessions.userId, existing.id));
    await audit(tx, actor, { action: "user.update", entity: "user", entityId: existing.id, employeeId: emp.id,
      before: { role: existing.role }, after: { role: input.role, emailChanged: email !== existing.email, passwordReset: Boolean(temp) } });
  });
  return { created: false, password: temp, login: emp.matricule };
}

export type CreatedAccess = { matricule: string; name: string; team: string | null; role: string; login: string; password: string };

/**
 * Crée d'un coup un compte pour chaque employé actif qui n'en a pas : rôle « Chef d'équipe »
 * pour les chefs, « Employé » pour les autres. Connexion par matricule, mot de passe provisoire
 * à changer à la première connexion. Les mots de passe ne sont renvoyés qu'une seule fois.
 */
export async function createMissingAccounts(actor: CurrentUser | null, onlyEmployeeIds?: string[]): Promise<CreatedAccess[]> {
  const pending = await db.select({ id: schema.employees.id, matricule: schema.employees.matricule, firstName: schema.employees.firstName,
    lastName: schema.employees.lastName, role: schema.employees.role, team: schema.teams.name })
    .from(schema.employees)
    .leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId))
    .leftJoin(schema.users, eq(schema.users.employeeId, schema.employees.id))
    .where(and(ne(schema.employees.status, "LEFT"), isNull(schema.users.id),
      onlyEmployeeIds ? inArray(schema.employees.id, onlyEmployeeIds.length ? onlyEmployeeIds : ["00000000-0000-0000-0000-000000000000"]) : undefined))
    .orderBy(schema.employees.matricule).limit(300);
  if (!pending.length) return [];
  // Hachage par lots : bcrypt (coût 12) est volontairement lent.
  const rows: (CreatedAccess & { employeeId: string; email: string; hash: string })[] = [];
  for (let i = 0; i < pending.length; i += 8) {
    const batch = pending.slice(i, i + 8);
    rows.push(...await Promise.all(batch.map(async (e) => {
      const password = temporaryPassword();
      const email = staffEmail(e.matricule);
      return { employeeId: e.id, email, hash: await hashPassword(password), matricule: e.matricule, name: `${e.firstName} ${e.lastName}`,
        team: e.team, role: e.role === "LEADER" ? "CHEF_EQUIPE" : "EMPLOYE", login: e.matricule, password };
    })));
  }
  await db.transaction(async (tx) => {
    await tx.insert(schema.users).values(rows.map((r) => ({
      email: r.email, role: r.role as Role, employeeId: r.employeeId, displayName: r.name, passwordHash: r.hash, mustChangePassword: true,
      tempPasswordEnc: seal(r.password),
    }))).onConflictDoNothing();
    await audit(tx, actor, { action: "user.bulkCreate", entity: "user", entityId: null, after: { count: rows.length, matricules: rows.map((r) => r.matricule) } });
  });
  return rows.map(({ matricule, name, team, role, login, password }) => ({ matricule, name, team, role, login, password }));
}

export async function resetUserPassword(actor: CurrentUser, userId: string) {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!u) throw new AppError("errors.notFound");
  assertCanManage(actor, u.role, u.id);
  const temp = temporaryPassword();
  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ passwordHash: await hashPassword(temp), mustChangePassword: true, failedAttempts: 0, lockedUntil: null,
      tempPasswordEnc: seal(temp), updatedAt: new Date() })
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
    if (!active && (u.role === "DIRECTEUR_GENERAL" || u.role === "RESP_PERSONNEL")) {
      // Comptes administrateurs actifs verrouillés : deux désactivations simultanées ne peuvent pas laisser zéro administrateur.
      const admins = await tx.select({ id: schema.users.id }).from(schema.users)
        .where(and(inArray(schema.users.role, ["DIRECTEUR_GENERAL", "RESP_PERSONNEL"]), eq(schema.users.isActive, true))).for("update");
      if (admins.filter((d) => d.id !== u.id).length < 1) throw new AppError("errors.lastAdmin");
    }
    await tx.update(schema.users).set({ isActive: active, failedAttempts: 0, lockedUntil: null, updatedAt: new Date() }).where(eq(schema.users.id, userId));
    if (!active) await tx.delete(schema.sessions).where(eq(schema.sessions.userId, userId));
    await audit(tx, actor, { action: active ? "user.activate" : "user.deactivate", entity: "user", entityId: userId });
  });
}

/**
 * Supprime un compte (l'accès à l'application) sans toucher à la fiche employé : la personne apparaît alors
 * « sans accès » et peut en recevoir un nouveau. Le compte est gardé anonymisé pour que les messages et le
 * journal d'audit restent lisibles, mais il n'est plus listé et ne peut plus se connecter.
 */
export async function deleteAccount(actor: CurrentUser, userId: string) {
  const [u] = await db.select().from(schema.users).where(and(eq(schema.users.id, userId), isNull(schema.users.deletedAt)));
  if (!u) throw new AppError("errors.notFound");
  assertCanManage(actor, u.role, u.id);
  await db.transaction(async (tx) => {
    if (u.isActive && (u.role === "DIRECTEUR_GENERAL" || u.role === "RESP_PERSONNEL")) {
      const admins = await tx.select({ id: schema.users.id }).from(schema.users)
        .where(and(inArray(schema.users.role, ["DIRECTEUR_GENERAL", "RESP_PERSONNEL"]), eq(schema.users.isActive, true))).for("update");
      if (admins.filter((a) => a.id !== u.id).length < 1) throw new AppError("errors.lastAdmin");
    }
    await tx.update(schema.users).set({
      isActive: false, employeeId: null, deletedAt: new Date(), updatedAt: new Date(),
      email: `supprime-${u.id}@supprime.sinomart.td`, tempPasswordEnc: null, mustChangePassword: false,
    }).where(eq(schema.users.id, u.id));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, u.id));
    await tx.delete(schema.notifications).where(eq(schema.notifications.userId, u.id));
    await tx.update(schema.passwordResetRequests).set({ handledAt: new Date(), handledBy: actor.id })
      .where(and(eq(schema.passwordResetRequests.userId, u.id), isNull(schema.passwordResetRequests.handledAt)));
    await audit(tx, actor, { action: "user.delete", entity: "user", entityId: u.id, employeeId: u.employeeId,
      before: { role: u.role, displayName: u.displayName, employeeId: u.employeeId } });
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
  if (!isAdmin(actor.role)) throw new AppError("errors.forbidden");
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

/** Mot de passe provisoire encore valable (la personne ne l'a pas changé), pour le remettre à l'intéressé. */
export async function revealTempPassword(actor: CurrentUser, userId: string) {
  const [u] = await db.select().from(schema.users).where(eq(schema.users.id, userId));
  if (!u) throw new AppError("errors.notFound");
  assertCanManage(actor, u.role, u.id);
  if (!u.mustChangePassword || !u.tempPasswordEnc) throw new AppError("errors.noTempPassword");
  const password = open(u.tempPasswordEnc);
  if (!password) throw new AppError("errors.noTempPassword");
  await audit(db, actor, { action: "user.tempPasswordViewed", entity: "user", entityId: u.id });
  return password;
}

/** Identifiants encore provisoires (jamais changés) des comptes que l'administrateur peut gérer, pour les remettre. */
export async function pendingAccessList(actor: CurrentUser): Promise<CreatedAccess[]> {
  const rows = await db.select({ id: schema.users.id, role: schema.users.role, email: schema.users.email, name: schema.users.displayName,
    enc: schema.users.tempPasswordEnc, matricule: schema.employees.matricule, team: schema.teams.name })
    .from(schema.users)
    .leftJoin(schema.employees, eq(schema.employees.id, schema.users.employeeId))
    .leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId))
    .where(and(eq(schema.users.isActive, true), eq(schema.users.mustChangePassword, true), sql`${schema.users.tempPasswordEnc} is not null`))
    .orderBy(asc(schema.employees.matricule));
  const list = rows.filter((r) => r.id !== actor.id && canManageRole(actor.role, r.role))
    .map((r) => ({ matricule: r.matricule ?? "", name: r.name, team: r.team, role: r.role, login: r.matricule ?? r.email, password: open(r.enc) ?? "" }))
    .filter((r) => r.password);
  await audit(db, actor, { action: "user.tempPasswordsExported", entity: "user", entityId: null, after: { count: list.length } });
  return list;
}

export type HierarchyPerson = {
  employeeId: string | null; matricule: string | null; name: string; phone: string | null;
  position: { code: string; name: string } | null; teamId: string | null; teamName: string | null; isLeader: boolean;
  role: Role | null; login: string | null; tempPassword: string | null; passwordChanged: boolean; accountActive: boolean;
};

/**
 * Organigramme et accès de tout le personnel en activité, pour impression et remise au client.
 * Les mots de passe provisoires ne sont lus que sur demande, pour les comptes que l'auteur peut gérer, et la lecture est tracée.
 */
export async function hierarchySheet(actor: CurrentUser, withPasswords: boolean): Promise<HierarchyPerson[]> {
  const e = schema.employees, u = schema.users, t = schema.teams, p = schema.positions;
  const [staff, accountsWithoutEmployee] = await Promise.all([
    db.select({ id: e.id, matricule: e.matricule, first: e.firstName, last: e.lastName, phone: e.phone, role: e.role,
      teamId: e.teamId, teamName: t.name, leaderId: t.leaderId, posCode: p.code, posName: p.name,
      userId: u.id, userRole: u.role, email: u.email, active: u.isActive, must: u.mustChangePassword, enc: u.tempPasswordEnc })
      .from(e).innerJoin(p, eq(p.id, e.positionId)).leftJoin(t, eq(t.id, e.teamId)).leftJoin(u, eq(u.employeeId, e.id))
      .where(and(ne(e.status, "LEFT"), eq(e.isDemo, false))).orderBy(asc(e.lastName), asc(e.firstName)),
    db.select({ id: u.id, role: u.role, email: u.email, name: u.displayName, active: u.isActive, must: u.mustChangePassword, enc: u.tempPasswordEnc })
      .from(u).where(and(isNull(u.employeeId), eq(u.isActive, true))).orderBy(asc(u.displayName)),
  ]);
  let revealed = 0;
  const pw = (userId: string | null, role: Role | null, must: boolean | null, enc: string | null) => {
    if (!withPasswords || !userId || !role || !must || !enc || userId === actor.id || !canManageRole(actor.role, role)) return null;
    const v = open(enc);
    if (v) revealed++;
    return v;
  };
  const list: HierarchyPerson[] = [
    ...accountsWithoutEmployee.filter((a) => !a.email.endsWith("@demo.sinomart.td")).map((a) => ({
      employeeId: null, matricule: null, name: a.name, phone: null, position: null, teamId: null, teamName: null, isLeader: false,
      role: a.role, login: a.email, tempPassword: pw(a.id, a.role, a.must, a.enc), passwordChanged: !a.must, accountActive: a.active,
    })),
    ...staff.map((s) => ({
      employeeId: s.id, matricule: s.matricule, name: `${s.first} ${s.last}`, phone: s.phone,
      position: { code: s.posCode, name: s.posName }, teamId: s.teamId, teamName: s.teamName,
      isLeader: s.role === "LEADER" || (!!s.leaderId && s.leaderId === s.id),
      role: s.userRole, login: s.userId ? s.matricule : null, tempPassword: pw(s.userId, s.userRole, s.must, s.enc),
      passwordChanged: s.userId ? !s.must : false, accountActive: !!s.active,
    })),
  ];
  if (withPasswords) await audit(db, actor, { action: "user.hierarchyPrinted", entity: "user", entityId: null, after: { revealed } });
  return list;
}
