"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, count, eq, gte, ne } from "drizzle-orm";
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

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("errors.invalidEmail").max(200),
  password: z.string().min(1, "errors.required").max(200),
});

export async function login(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const { email, password } = loginSchema.parse({ email: fd.get("email"), password: fd.get("password") });
    const { ip } = await clientInfo();
    const since = new Date(Date.now() - IP_WINDOW_MIN * 60000);
    if (ip) {
      const [{ n }] = await db.select({ n: count() }).from(schema.loginAttempts)
        .where(and(eq(schema.loginAttempts.ip, ip), eq(schema.loginAttempts.success, false), gte(schema.loginAttempts.createdAt, since)));
      if (n >= IP_MAX_FAILS) throw new AppError("errors.tooManyAttempts");
    }
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    const record = (success: boolean) => db.insert(schema.loginAttempts).values({ email, ip, success });

    if (user?.lockedUntil && user.lockedUntil > new Date()) {
      await record(false);
      throw new AppError("errors.accountLocked");
    }
    const ok = await verifyPassword(password, user?.passwordHash);
    if (!user || !ok) {
      await record(false);
      if (user) {
        const fails = user.failedAttempts + 1;
        await db.update(schema.users).set(fails >= MAX_FAILS
          ? { failedAttempts: 0, lockedUntil: new Date(Date.now() + LOCK_MIN * 60000) }
          : { failedAttempts: fails }).where(eq(schema.users.id, user.id));
        if (fails >= MAX_FAILS) await audit(db, null, { action: "auth.locked", entity: "user", entityId: user.id });
      }
      throw new AppError("errors.invalidCredentials");
    }
    if (!user.isActive) {
      await record(false);
      throw new AppError("errors.accountDisabled");
    }
    await db.update(schema.users).set({ failedAttempts: 0, lockedUntil: null, lastLoginAt: new Date() }).where(eq(schema.users.id, user.id));
    await record(true);
    await createSession(user.id);
    if (user.locale && isLocale(user.locale)) {
      (await cookies()).set(LOCALE_COOKIE, user.locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
    }
    await audit(db, { id: user.id, displayName: user.displayName }, { action: "auth.login", entity: "user", entityId: user.id });
    return { ok: true, redirect: user.mustChangePassword ? "/change-password" : "/dashboard" };
  });
}

export async function logout(): Promise<void> {
  const user = await getCurrentUser();
  if (user) await audit(db, user, { action: "auth.logout", entity: "user", entityId: user.id });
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
    if (!(await verifyPassword(v.current, row?.passwordHash))) return { ok: false, error: "errors.currentPasswordWrong", fields: { current: "errors.currentPasswordWrong" } };
    if (v.current === v.next) return { ok: false, error: "errors.passwordSame", fields: { next: "errors.passwordSame" } };
    await db.update(schema.users).set({ passwordHash: await hashPassword(v.next), mustChangePassword: false, updatedAt: new Date() })
      .where(eq(schema.users.id, user.id));
    // Toutes les autres sessions de ce compte sont fermées.
    await db.delete(schema.sessions).where(and(eq(schema.sessions.userId, user.id), ne(schema.sessions.id, user.sessionId)));
    await audit(db, user, { action: "auth.passwordChanged", entity: "user", entityId: user.id });
    return { ok: true, message: "success.passwordChanged", redirect: user.mustChangePassword ? "/dashboard" : undefined };
  });
}

export async function forgotPassword(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const email = z.string().trim().toLowerCase().email("errors.invalidEmail").max(200).parse(str(fd, "email"));
    const { ip } = await clientInfo();
    const since = new Date(Date.now() - 3600000);
    const [{ n }] = await db.select({ n: count() }).from(schema.passwordResetRequests).where(gte(schema.passwordResetRequests.createdAt, since));
    if (n > 50) throw new AppError("errors.tooManyAttempts");
    const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
    if (user?.isActive) {
      const [{ open }] = await db.select({ open: count() }).from(schema.passwordResetRequests)
        .where(and(eq(schema.passwordResetRequests.userId, user.id), gte(schema.passwordResetRequests.createdAt, since)));
      if (open === 0) {
        await db.insert(schema.passwordResetRequests).values({ email, userId: user.id });
        await notifyAdmins(db, "passwordReset", { name: user.displayName }, "/settings?tab=resets", user.id);
        await audit(db, null, { action: "auth.resetRequested", entity: "user", entityId: user.id, after: { ip } });
      }
    }
    // Réponse identique que le compte existe ou non.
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
