"use server";
import { and, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { getCurrentUser } from "@/server/auth/session";

export async function markNotificationsRead(id?: string) {
  const user = await getCurrentUser();
  if (!user) return;
  if (id !== undefined && !/^[0-9a-f-]{36}$/i.test(id)) return;
  const where = id
    ? and(eq(schema.notifications.userId, user.id), eq(schema.notifications.id, id))
    : and(eq(schema.notifications.userId, user.id), isNull(schema.notifications.readAt));
  await db.update(schema.notifications).set({ readAt: new Date() }).where(where);
}

/** Remet une notification à « non lue » (page Notifications, F901). */
export async function markNotificationUnread(id: string) {
  const user = await getCurrentUser();
  if (!user || !/^[0-9a-f-]{36}$/i.test(id)) return;
  await db.update(schema.notifications).set({ readAt: null }).where(and(eq(schema.notifications.userId, user.id), eq(schema.notifications.id, id)));
}
