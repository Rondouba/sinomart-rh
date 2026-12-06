import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { after } from "next/server";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, lt } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { getSettings } from "@/server/services/settings";

const SECURE = process.env.NODE_ENV === "production";
export const SESSION_COOKIE = SECURE ? "__Host-srh_session" : "srh_session";
const ABSOLUTE_MS = 12 * 3600 * 1000;

const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");

export async function clientInfo() {
  const h = await headers();
  // Sur Vercel, x-forwarded-for est réécrit par la plateforme : sa première valeur est fiable.
  // Ailleurs, on ne fait confiance qu'à x-real-ip posé par le proxy.
  const raw = process.env.VERCEL ? h.get("x-forwarded-for")?.split(",")[0] : h.get("x-real-ip");
  const ip = (raw ?? "").trim().slice(0, 64) || null;
  return { ip, userAgent: h.get("user-agent")?.slice(0, 300) ?? null };
}

export async function createSession(userId: string) {
  const token = randomBytes(32).toString("base64url");
  const { ip, userAgent } = await clientInfo();
  const expiresAt = new Date(Date.now() + ABSOLUTE_MS);
  await db.insert(schema.sessions).values({ id: hashToken(token), userId, expiresAt, ip, userAgent });
  // Nettoyage opportuniste des sessions expirées
  await db.delete(schema.sessions).where(lt(schema.sessions.expiresAt, new Date()));
  (await cookies()).set(SESSION_COOKIE, token, {
    httpOnly: true, secure: SECURE, sameSite: "lax", path: "/", expires: expiresAt,
  });
}

export async function destroySession() {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.id, hashToken(token)));
  store.delete(SESSION_COOKIE);
}

export type CurrentUser = Pick<
  typeof schema.users.$inferSelect,
  "id" | "email" | "role" | "employeeId" | "displayName" | "mustChangePassword" | "locale" | "presenceStatus" | "presenceNote"
> & { sessionId: string };

/** Utilisateur de la requête courante, ou null. Vérifie expiration, inactivité et statut du compte. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token || token.length > 100) return null;
  const id = hashToken(token);
  const [rows, { idleMinutes }] = await Promise.all([
    db
      .select({ s: schema.sessions, u: schema.users })
      .from(schema.sessions)
      .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
      .where(eq(schema.sessions.id, id))
      .limit(1),
    getSettings(),
  ]);
  const row = rows[0];
  if (!row) return null;
  const now = Date.now();
  const idle = now - row.s.lastSeenAt.getTime() > idleMinutes * 60000;
  if (row.s.expiresAt.getTime() < now || idle || !row.u.isActive) {
    await db.delete(schema.sessions).where(eq(schema.sessions.id, id));
    return null;
  }
  // Les appels d'interrogation automatique (cloche de notifications) ne prolongent pas la session.
  const isPoll = (await headers()).get("x-srh-poll") === "1";
  if (!isPoll && now - row.s.lastSeenAt.getTime() > 60000) {
    // Mise à jour de l'activité après l'envoi de la réponse : elle ne retarde pas la page.
    after(() => db.update(schema.sessions).set({ lastSeenAt: new Date() }).where(and(eq(schema.sessions.id, id))));
  }
  // Présence en ligne : la page ouverte (y compris l'interrogation automatique) signale la personne
  // comme connectée ; mise à jour au plus toutes les 45 s, après la réponse.
  if (!row.u.lastSeenAt || now - row.u.lastSeenAt.getTime() > 45000) {
    after(() => db.update(schema.users).set({ lastSeenAt: new Date() }).where(eq(schema.users.id, row.u.id)));
  }
  const u = row.u;
  return {
    id: u.id, email: u.email, role: u.role, employeeId: u.employeeId, displayName: u.displayName,
    mustChangePassword: u.mustChangePassword, locale: u.locale, sessionId: id,
    presenceStatus: u.presenceStatus, presenceNote: u.presenceNote,
  };
});
