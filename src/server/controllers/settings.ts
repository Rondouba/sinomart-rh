"use server";
import { invalidateSettings } from "@/server/services/settings";
import { and, eq, isNotNull, sql } from "drizzle-orm";
import { AppError } from "@/server/auth/rbac";
import { z } from "zod";
import { db, schema } from "@/server/db";
import { ADMINS, actor } from "@/server/auth/rbac";
import { isoDate, reqText, uuid } from "@/server/validation";
import { audit } from "@/server/services/audit";
import { createMissingAccounts, pendingAccessList, revealTempPassword, createUser, deleteAccount, grantAccess, purgeDemo, resetUserPassword, setUserActive, type CreatedAccess } from "@/server/services/users";
import { DEFAULT_SETTINGS } from "@/server/services/settings";
import { run, str } from "./run";
import type { ActionResult } from "./result";

export async function newUser(_: ActionResult | null, fd: FormData): Promise<ActionResult<{ password: string }>> {
  return run(async () => {
    const user = await actor(ADMINS);
    const v = z.object({
      email: z.string().trim().toLowerCase().email("errors.invalidEmail").max(200),
      role: z.enum(["EMPLOYE", "CHEF_EQUIPE", "RESP_PERSONNEL", "DIRECTEUR_GENERAL"]),
      employeeId: z.union([z.literal(""), uuid]).transform((x) => x || null),
      displayName: z.string().trim().max(80).transform((x) => x || null),
    }).parse({ email: fd.get("email"), role: fd.get("role"), employeeId: fd.get("employeeId") ?? "", displayName: fd.get("displayName") ?? "" });
    const password = await createUser(user, v);
    return { ok: true, message: "success.accountCreated", data: { password } };
  });
}

/** Accès d'un employé : création, ou changement de rôle, d'e-mail ou de mot de passe s'il existe déjà. */
export async function saveAccess(_: ActionResult | null, fd: FormData): Promise<ActionResult<{ password: string | null; login: string; created: boolean }>> {
  return run(async () => {
    const user = await actor(ADMINS);
    const v = z.object({
      employeeId: uuid,
      role: z.enum(["EMPLOYE", "CHEF_EQUIPE", "RESP_PERSONNEL", "DIRECTEUR_GENERAL"]),
      email: z.union([z.literal(""), z.string().trim().toLowerCase().email("errors.invalidEmail").max(200)]).transform((x) => x || null),
      newPassword: z.boolean(),
    }).parse({ employeeId: fd.get("employeeId") ?? "", role: fd.get("role"), email: fd.get("email") ?? "", newPassword: fd.get("newPassword") === "on" });
    const r = await grantAccess(user, v);
    return { ok: true, message: r.created ? "success.accountCreated" : "success.accessUpdated", data: r };
  });
}

/** Supprime l'accès d'une personne ; sa fiche employé, s'il y en a une, est conservée. */
export async function removeAccount(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    await deleteAccount(user, uuid.parse(fd.get("id")));
    return { ok: true, message: "success.accountDeleted" };
  });
}

export async function resetPassword(_: ActionResult | null, fd: FormData): Promise<ActionResult<{ password: string }>> {
  return run(async () => {
    const user = await actor(ADMINS);
    const password = await resetUserPassword(user, uuid.parse(fd.get("id")));
    return { ok: true, message: "success.passwordReset", data: { password } };
  });
}

export async function toggleUser(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    await setUserActive(user, uuid.parse(fd.get("id")), str(fd, "active") === "true");
    return { ok: true, message: "success.saved" };
  });
}

export async function saveHoliday(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const v = z.object({ date: isoDate, name: reqText(80), isOff: z.boolean() }).parse({ date: fd.get("date"), name: fd.get("name"), isOff: fd.get("isOff") === "on" });
    await db.transaction(async (tx) => {
      await tx.insert(schema.holidays).values(v).onConflictDoUpdate({ target: schema.holidays.date, set: { name: v.name, isOff: v.isOff } });
      // Un jour devenu férié chômé ne doit plus être décompté d'une demande accordée (sinon double déduction).
      if (v.isOff) {
        const removed = await tx.delete(schema.absences)
          .where(and(eq(schema.absences.date, v.date), isNotNull(schema.absences.requestId))).returning();
        for (const ab of removed) {
          await tx.update(schema.requests).set({ days: sql`greatest(${schema.requests.days} - ${ab.amount}, 0)`, updatedAt: new Date() })
            .where(eq(schema.requests.id, ab.requestId!));
        }
      }
      await audit(tx, user, { action: "holiday.save", entity: "holiday", entityId: v.date, after: v });
    });
    return { ok: true, message: "success.saved" };
  });
}

export async function deleteHoliday(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const date = isoDate.parse(fd.get("date"));
    await db.delete(schema.holidays).where(eq(schema.holidays.date, date));
    await audit(db, user, { action: "holiday.delete", entity: "holiday", entityId: date });
    return { ok: true, message: "success.removed" };
  });
}

export async function savePosition(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const v = z.object({ id: z.coerce.number().int().positive(), name: reqText(60), minStaff: z.coerce.number().int().min(0).max(500) })
      .parse({ id: fd.get("id"), name: fd.get("name"), minStaff: fd.get("minStaff") });
    const [before] = await db.select().from(schema.positions).where(eq(schema.positions.id, v.id));
    await db.update(schema.positions).set({ name: v.name, minStaff: v.minStaff }).where(eq(schema.positions.id, v.id));
    await audit(db, user, { action: "position.update", entity: "position", entityId: String(v.id), before, after: v });
    return { ok: true, message: "success.saved" };
  });
}

/** Code interne d'un nouveau poste, tiré de son nom (lettres et chiffres en majuscules, sans accent). */
function positionCode(name: string) {
  const base = name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 24);
  return base || "POSTE";
}

export async function addPosition(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const v = z.object({ name: reqText(60), minStaff: z.coerce.number().int().min(0).max(500) }).parse({ name: fd.get("name"), minStaff: fd.get("minStaff") || 0 });
    const base = positionCode(v.name);
    const taken = new Set((await db.select({ code: schema.positions.code }).from(schema.positions)).map((p) => p.code));
    let code = base;
    for (let i = 2; taken.has(code); i++) code = `${base}_${i}`;
    const [row] = await db.insert(schema.positions).values({ code, name: v.name, minStaff: v.minStaff }).returning();
    await audit(db, user, { action: "position.create", entity: "position", entityId: String(row.id), after: row });
    return { ok: true, message: "success.created" };
  });
}

/** Un poste sans employé ni équipe est supprimé ; sinon il est désactivé et son historique conservé. */
export async function removePosition(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const id = z.coerce.number().int().positive().parse(fd.get("id"));
    return db.transaction(async (tx) => {
      const [before] = await tx.select().from(schema.positions).where(eq(schema.positions.id, id)).for("update");
      if (!before) throw new AppError("errors.notFound");
      const [{ used }] = await tx.select({ used: sql<number>`(select count(*) from employees where position_id = ${id}) + (select count(*) from teams where position_id = ${id})` }).from(sql`(select 1) as one`);
      if (Number(used) === 0) {
        await tx.delete(schema.positions).where(eq(schema.positions.id, id));
        await audit(tx, user, { action: "position.delete", entity: "position", entityId: String(id), before });
        return { ok: true, message: "success.removed" };
      }
      await tx.update(schema.positions).set({ isActive: false }).where(eq(schema.positions.id, id));
      await audit(tx, user, { action: "position.deactivate", entity: "position", entityId: String(id), before });
      return { ok: true, message: "success.positionDeactivated" };
    });
  });
}

export async function restorePosition(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const id = z.coerce.number().int().positive().parse(fd.get("id"));
    await db.update(schema.positions).set({ isActive: true }).where(eq(schema.positions.id, id));
    await audit(db, user, { action: "position.activate", entity: "position", entityId: String(id) });
    return { ok: true, message: "success.saved" };
  });
}

const limits: Record<keyof typeof DEFAULT_SETTINGS, [number, number]> = {
  restDaysPerMonth: [4, 6], regularizationHours: [12, 168], idleMinutes: [5, 240], familyEventCapDays: [0, 30], pendingAlertHours: [1, 168], minNoticeDays: [0, 30],
};

export async function saveSettings(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const fields: Record<string, string> = {};
    const values: Record<string, number> = {};
    for (const [k, [min, max]] of Object.entries(limits)) {
      const raw = fd.get(k);
      if (raw == null) continue;
      const n = Number(raw);
      if (!Number.isInteger(n) || n < min || n > max) fields[k] = "errors.outOfRange";
      else values[k] = n;
    }
    if (Object.keys(fields).length) return { ok: false, error: "errors.checkForm", fields };
    for (const [k, v] of Object.entries(values)) {
      await db.insert(schema.settings).values({ key: k, value: v }).onConflictDoUpdate({ target: schema.settings.key, set: { value: v } });
    }
    invalidateSettings();
    await audit(db, user, { action: "settings.update", entity: "settings", after: values });
    return { ok: true, message: "success.saved" };
  });
}

export async function purgeDemoAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    if (str(fd, "confirm") !== "OK") throw new AppError("errors.invalidField");
    await purgeDemo(user);
    return { ok: true, message: "success.demoPurged" };
  });
}

/** Crée les comptes manquants de tout le personnel ; renvoie une seule fois les mots de passe provisoires. */
export async function createAllAccess(_: ActionResult | null, _fd: FormData): Promise<ActionResult<CreatedAccess[]>> {
  return run(async () => {
    const user = await actor(ADMINS);
    const created = await createMissingAccounts(user);
    return { ok: true, data: created, message: created.length ? "success.accountsCreated" : "success.noMissingAccount", refresh: false };
  });
}

export async function showTempPassword(_: ActionResult | null, fd: FormData): Promise<ActionResult<string>> {
  return run(async () => {
    const user = await actor(ADMINS);
    const password = await revealTempPassword(user, uuid.parse(fd.get("id")));
    return { ok: true, data: password, refresh: false };
  });
}

export async function exportPendingAccess(_: ActionResult | null, _fd: FormData): Promise<ActionResult<CreatedAccess[]>> {
  return run(async () => {
    const user = await actor(ADMINS);
    return { ok: true, data: await pendingAccessList(user), refresh: false };
  });
}
