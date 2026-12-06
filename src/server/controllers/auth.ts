"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, count, eq, gte, isNull, lt, or, sql } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { db, schema } from "@/server/db";
import { createSession, destroySession, getCurrentUser, clientInfo } from "@/server/auth/session";
import { hashPassword, passwordPolicyError, verifyPassword } from "@/server/auth/password";
import { AppError } from "@/server/auth/rbac";
import { audit } from "@/server/services/audit";
import { notifyAdmins } from "@/server/services/notifications";
import { LOCALE_COOKIE, isLocale } from "@/i18n/config";
import { run, str } from "./run";
import type { ActionResult } from "./result";

const MAX_FAILS = 5;
const LOCK_MIN = 15;
const IP_WINDOW_MIN = 15;
const IP_MAX_FAILS = 20;

// Identifiant : adresse e-mail, ou matricule pour le personnel sans adresse (ex. SM-0042).
const loginSchema = z.object({
  email: z.string().trim().min(1, "errors.required").max(200),
  password: z.string().min(1, "errors.required").max(200),
});

/** Un matricule est converti en adresse du compte lié ; une valeur inconnue suit le même chemin qu'un mauvais e-mail. */
async function resolveLogin(identifier: string) {
  if (identifier.includes("@")) return identifier.toLowerCase();
  const [u] = await db.select({ email: schema.users.email }).from(schema.users)
    .innerJoin(schema.employees, eq(schema.employees.id, schema.users.employeeId))
    .where(sql`upper(${schema.employees.matricule}) = ${identifier.toUpperCase()}`).limit(1);
  return u?.email ?? `${identifier.toLowerCase().slice(0, 60)}@inconnu.invalid`;
}

export async function login(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const parsed = loginSchema.parse({ email: fd.get("email"), password: fd.get("password") });
    const password = parsed.password;
    const [email, { ip }] = await Promise.all([resolveLogin(parsed.email), clientInfo()]);
    const since = new Date(Date.now() - IP_WINDOW_MIN * 60000);

    // 1) La tentative est enregistrée AVANT d'être comptée : des requêtes envoyées
    //    en rafale se comptent les unes les autres et ne passent pas toutes sous la limite.
    const [attempt] = await db.insert(schema.loginAttempts).values({ email, ip, success: false }).returning({ id: schema.loginAttempts.id });
    if (ip) {
      const [{ n }] = await db.select({ n: count() }).from(schema.loginAttempts)
        .where(and(eq(schema.loginAttempts.ip, ip), eq(schema.loginAttempts.success, false), gte(schema.loginAttempts.createdAt, since),
          sql`${schema.loginAttempts.email} not like 'reset:%'`));
      if (n > IP_MAX_FAILS) throw new AppError("errors.tooManyAttempts");
    }

    // 2) Le compteur d'échecs est incrémenté en base, de façon atomique, et seulement
    //    si le compte n'est pas verrouillé. Un compte verrouillé, désactivé ou inexistant
    //    reçoit la même réponse, sans révéler son état.
    const now = new Date();
    const [slot] = await db.update(schema.users)
      .set({ failedAttempts: sql`${schema.users.failedAttempts} + 1` })
      .where(and(eq(schema.users.email, email), or(isNull(schema.users.lockedUntil), lt(schema.users.lockedUntil, now))))
      .returning();
    const ok = await verifyPassword(password, slot?.passwordHash);
    if (!slot || !ok || !slot.isActive) {
      if (slot && !ok && slot.failedAttempts >= MAX_FAILS) {
        await db.update(schema.users).set({ failedAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MIN * 60000) }).where(eq(schema.users.id, slot.id));
        after(() => audit(db, null, { action: "auth.locked", entity: "user", entityId: slot.id }));
      }
      throw new AppError("errors.invalidCredentials");
    }

    const user = slot;
    await Promise.all([
      db.update(schema.users).set({ failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(schema.users.id, user.id)),
      db.update(schema.loginAttempts).set({ success: true }).where(eq(schema.loginAttempts.id, attempt.id)),
      createSession(user.id),
    ]);
    if (user.locale && isLocale(user.locale)) {
      (await cookies()).set(LOCALE_COOKIE, user.locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
    }
    after(() => audit(db, { id: user.id, displayName: user.displayName }, { action: "auth.login", entity: "user", entityId: user.id }));
    return { ok: true, redirect: user.mustChangePassword ? "/change-password" : "/dashboard" };
  });
}

export async function logout(): Promise<void> {
  const user = await getCurrentUser();
  if (user) {
    await audit(db, user, { action: "auth.logout", entity: "user", entityId: user.id });
    // Déconnexion explicite : la personne apparaît aussitôt « hors ligne ».
    await db.update(schema.users).set({ lastSeenAt: null }).where(eq(schema.users.id, user.id));
  }
  await destroySession();
  redirect("/login");
}

const changeSchema = z.object({
  current: z.string().min(1, "errors.required").max(200),
  next: z.string().max(200),
  confirm: z.string().max(200),
});

export async function changePassword(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await getCurrentUser();
    if (!user) throw new AppError("errors.sessionExpired");
    const v = changeSchema.parse({ current: fd.get("current"), next: fd.get("next"), confirm: fd.get("confirm") });
    const policy = passwordPolicyError(v.next);
    if (policy) return { ok: false, error: policy, fields: { next: policy } };
    if (v.next !== v.confirm) return { ok: false, error: "errors.passwordMismatch", fields: { confirm: "errors.passwordMismatch" } };
    const [row] = await db.select().from(schema.users).where(eq(schema.users.id, user.id));
    if (!(await verifyPassword(v.current, row?.passwordHash))) {
      // Un mauvais mot de passe actuel compte comme un échec de connexion :
      // une session volée ne permet pas de le deviner sans limite.
      const [r] = await db.update(schema.users).set({ failedAttempts: sql`${schema.users.failedAttempts} + 1` })
        .where(eq(schema.users.id, user.id)).returning({ fails: schema.users.failedAttempts });
      if (r && r.fails >= MAX_FAILS) {
        await db.update(schema.users).set({ failedAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MIN * 60000) }).where(eq(schema.users.id, user.id));
        await destroySession();
        throw new AppError("errors.sessionExpired");
      }
      return { ok: false, error: "errors.currentPasswordWrong", fields: { current: "errors.currentPasswordWrong" } };
    }
    if (v.current === v.next) return { ok: false, error: "errors.passwordSame", fields: { next: "errors.passwordSame" } };
    await db.update(schema.users).set({ passwordHash: await hashPassword(v.next), mustChangePassword: false, failedAttempts: 0, tempPasswordEnc: null, updatedAt: new Date() })
      .where(eq(schema.users.id, user.id));
    // Toutes les sessions du compte sont fermées, puis une nouvelle est ouverte (nouveau jeton).
    await db.delete(schema.sessions).where(eq(schema.sessions.userId, user.id));
    await createSession(user.id);
    await audit(db, user, { action: "auth.passwordChanged", entity: "user", entityId: user.id });
    return { ok: true, message: "success.passwordChanged", redirect: user.mustChangePassword ? "/dashboard" : undefined };
  });
}

export async function forgotPassword(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const email = z.string().trim().toLowerCase().email("errors.invalidEmail").max(200).parse(str(fd, "email"));
    const { ip } = await clientInfo();
    const since = new Date(Date.now() - 3600000);
    // Limite par adresse IP (les demandes sont journalisées dans login_attempts avec un e-mail préfixé).
    if (ip) {
      await db.insert(schema.loginAttempts).values({ email: `reset:${email}`.slice(0, 200), ip, success: false });
      const [{ n }] = await db.select({ n: count() }).from(schema.loginAttempts)
        .where(and(eq(schema.loginAttempts.ip, ip), sql`${schema.loginAttempts.email} like 'reset:%'`, gte(schema.loginAttempts.createdAt, since)));
      if (n > 10) throw new AppError("errors.tooManyAttempts");
    }
    // Le traitement est fait après la réponse : le temps de réponse est le même,
    // que l'adresse corresponde à un compte ou non.
    after(async () => {
      const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
      if (!user?.isActive) return;
      const [{ open }] = await db.select({ open: count() }).from(schema.passwordResetRequests)
        .where(and(eq(schema.passwordResetRequests.userId, user.id), gte(schema.passwordResetRequests.createdAt, since)));
      if (open > 0) return;
      await db.insert(schema.passwordResetRequests).values({ email, userId: user.id });
      await notifyAdmins(db, "passwordReset", { name: user.displayName }, "/settings?tab=resets", user.id);
      await audit(db, null, { action: "auth.resetRequested", entity: "user", entityId: user.id, after: { ip } });
    });
    return { ok: true, message: "success.resetRequested" };
  });
}

export async function setLocale(locale: string): Promise<ActionResult> {
  return run(async () => {
    if (!isLocale(locale)) throw new AppError("errors.invalidField");
    (await cookies()).set(LOCALE_COOKIE, locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
    const user = await getCurrentUser();
    if (user) await db.update(schema.users).set({ locale }).where(eq(schema.users.id, user.id));
    return { ok: true };
  });
}
