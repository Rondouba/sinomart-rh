import { NextResponse } from "next/server";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { getCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const [items, [{ unread }]] = await Promise.all([
    db.select({ id: schema.notifications.id, kind: schema.notifications.kind, params: schema.notifications.params, link: schema.notifications.link, readAt: schema.notifications.readAt, createdAt: schema.notifications.createdAt })
      .from(schema.notifications).where(eq(schema.notifications.userId, user.id)).orderBy(desc(schema.notifications.createdAt)).limit(20),
    db.select({ unread: count() }).from(schema.notifications).where(and(eq(schema.notifications.userId, user.id), isNull(schema.notifications.readAt))),
  ]);
  return NextResponse.json({ items, unread }, { headers: { "Cache-Control": "no-store" } });
}
