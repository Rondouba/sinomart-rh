import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import type { CurrentUser } from "@/server/auth/session";
import { AppError } from "@/server/auth/rbac";

const MAX_BODY = 2000;
const MAX_PER_MINUTE = 20;
const cm = schema.conversationMembers;
const msg = schema.messages;

export type ThreadMessage = { id: string; senderId: string; senderName: string; body: string; createdAt: string };

/** Annuaire : tous les comptes actifs, pour écrire à n'importe quel collègue. */
export function directory(user: CurrentUser) {
  return db.select({ id: schema.users.id, name: schema.users.displayName, role: schema.users.role, team: schema.teams.name })
    .from(schema.users)
    .leftJoin(schema.employees, eq(schema.employees.id, schema.users.employeeId))
    .leftJoin(schema.teams, eq(schema.teams.id, schema.employees.teamId))
    .where(and(eq(schema.users.isActive, true), ne(schema.users.id, user.id)))
    .orderBy(asc(schema.users.displayName));
}

/** Nombre de conversations contenant des messages non lus (badge du menu). */
export async function unreadConversations(userId: string) {
  const [{ n }] = await db.select({ n: sql<number>`count(distinct ${msg.conversationId})::int` }).from(msg)
    .innerJoin(cm, and(eq(cm.conversationId, msg.conversationId), eq(cm.userId, userId)))
    .where(and(ne(msg.senderId, userId), or(isNull(cm.lastReadAt), gt(msg.createdAt, cm.lastReadAt))));
  return n;
}

/** Conversations de l'utilisateur, les plus récentes d'abord, avec participants, dernier message et non-lus. */
export async function listConversations(user: CurrentUser) {
  const mine = await db.select({ id: schema.conversations.id, title: schema.conversations.title, isGroup: schema.conversations.isGroup,
    lastMessageAt: schema.conversations.lastMessageAt, lastReadAt: cm.lastReadAt })
    .from(cm).innerJoin(schema.conversations, eq(schema.conversations.id, cm.conversationId))
    .where(eq(cm.userId, user.id)).orderBy(desc(schema.conversations.lastMessageAt)).limit(100);
  if (!mine.length) return [];
  const ids = mine.map((c) => c.id);
  const [members, last, unread] = await Promise.all([
    db.select({ conversationId: cm.conversationId, userId: cm.userId, name: schema.users.displayName })
      .from(cm).innerJoin(schema.users, eq(schema.users.id, cm.userId)).where(inArray(cm.conversationId, ids)),
    db.selectDistinctOn([msg.conversationId], { conversationId: msg.conversationId, body: msg.body, senderId: msg.senderId, createdAt: msg.createdAt })
      .from(msg).where(inArray(msg.conversationId, ids)).orderBy(msg.conversationId, desc(msg.createdAt)),
    db.select({ conversationId: msg.conversationId, n: count() }).from(msg)
      .innerJoin(cm, and(eq(cm.conversationId, msg.conversationId), eq(cm.userId, user.id)))
      .where(and(inArray(msg.conversationId, ids), ne(msg.senderId, user.id), or(isNull(cm.lastReadAt), gt(msg.createdAt, cm.lastReadAt))))
      .groupBy(msg.conversationId),
  ]);
  return mine.map((c) => {
    const others = members.filter((m) => m.conversationId === c.id && m.userId !== user.id).map((m) => m.name);
    const l = last.find((x) => x.conversationId === c.id);
    return {
      id: c.id, title: c.title || others.join(", ") || "—", isGroup: c.isGroup, lastMessageAt: c.lastMessageAt.toISOString(),
      preview: l ? (l.senderId === user.id ? "→ " : "") + l.body.slice(0, 90) : "",
      unread: unread.find((u) => u.conversationId === c.id)?.n ?? 0,
    };
  });
}

async function assertMember(userId: string, conversationId: string) {
  const [m] = await db.select({ userId: cm.userId }).from(cm).where(and(eq(cm.conversationId, conversationId), eq(cm.userId, userId)));
  if (!m) throw new AppError("errors.notFound");
}

/** Messages d'une conversation (les 200 derniers, ou ceux postérieurs à `after`), lus au passage. */
export async function getThread(user: CurrentUser, conversationId: string, after?: Date) {
  await assertMember(user.id, conversationId);
  const where = after ? and(eq(msg.conversationId, conversationId), gt(msg.createdAt, after)) : eq(msg.conversationId, conversationId);
  const rows = await db.select({ id: msg.id, senderId: msg.senderId, senderName: schema.users.displayName, body: msg.body, createdAt: msg.createdAt })
    .from(msg).innerJoin(schema.users, eq(schema.users.id, msg.senderId)).where(where).orderBy(desc(msg.createdAt)).limit(200);
  if (!after || rows.length) await db.update(cm).set({ lastReadAt: new Date() }).where(and(eq(cm.conversationId, conversationId), eq(cm.userId, user.id)));
  return rows.reverse().map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) as ThreadMessage[];
}

export async function conversationInfo(user: CurrentUser, conversationId: string) {
  await assertMember(user.id, conversationId);
  const [[conv], members] = await Promise.all([
    db.select().from(schema.conversations).where(eq(schema.conversations.id, conversationId)),
    db.select({ id: schema.users.id, name: schema.users.displayName, role: schema.users.role })
      .from(cm).innerJoin(schema.users, eq(schema.users.id, cm.userId)).where(eq(cm.conversationId, conversationId)),
  ]);
  const others = members.filter((m) => m.id !== user.id);
  return { id: conv.id, title: conv.title || others.map((m) => m.name).join(", "), isGroup: conv.isGroup, members };
}

function cleanBody(body: string) {
  const b = body.replace(/\r\n/g, "\n").trim();
  if (!b) throw new AppError("errors.required");
  if (b.length > MAX_BODY) throw new AppError("errors.messageTooLong");
  return b;
}

async function assertRate(userId: string) {
  const [{ n }] = await db.select({ n: count() }).from(msg)
    .where(and(eq(msg.senderId, userId), gt(msg.createdAt, new Date(Date.now() - 60000))));
  if (n >= MAX_PER_MINUTE) throw new AppError("errors.tooManyAttempts");
}

/** Démarre une conversation ; à deux, la conversation existante est réutilisée. */
export async function startConversation(user: CurrentUser, recipientIds: string[], title: string | null, body: string) {
  const text = cleanBody(body);
  const ids = [...new Set(recipientIds)].filter((id) => id !== user.id);
  if (!ids.length || ids.length > 30) throw new AppError("errors.required");
  const valid = await db.select({ id: schema.users.id }).from(schema.users).where(and(inArray(schema.users.id, ids), eq(schema.users.isActive, true)));
  if (valid.length !== ids.length) throw new AppError("errors.notFound");
  await assertRate(user.id);
  return db.transaction(async (tx) => {
    let conversationId: string | null = null;
    if (ids.length === 1) {
      const [existing] = await tx.select({ id: schema.conversations.id }).from(schema.conversations)
        .where(and(eq(schema.conversations.isGroup, false),
          sql`(select count(*) from conversation_members m where m.conversation_id = ${schema.conversations.id}) = 2`,
          sql`exists (select 1 from conversation_members m where m.conversation_id = ${schema.conversations.id} and m.user_id = ${user.id})`,
          sql`exists (select 1 from conversation_members m where m.conversation_id = ${schema.conversations.id} and m.user_id = ${ids[0]})`));
      conversationId = existing?.id ?? null;
    }
    if (!conversationId) {
      const [conv] = await tx.insert(schema.conversations).values({ title: ids.length > 1 ? title : null, isGroup: ids.length > 1, createdBy: user.id }).returning();
      conversationId = conv.id;
      await tx.insert(cm).values([user.id, ...ids].map((userId) => ({ conversationId: conv.id, userId })));
    }
    const now = new Date();
    await tx.insert(msg).values({ conversationId, senderId: user.id, body: text, createdAt: now });
    await tx.update(schema.conversations).set({ lastMessageAt: now }).where(eq(schema.conversations.id, conversationId));
    await tx.update(cm).set({ lastReadAt: now }).where(and(eq(cm.conversationId, conversationId), eq(cm.userId, user.id)));
    return conversationId;
  });
}

export async function sendMessage(user: CurrentUser, conversationId: string, body: string): Promise<ThreadMessage> {
  const text = cleanBody(body);
  await assertMember(user.id, conversationId);
  await assertRate(user.id);
  return db.transaction(async (tx) => {
    const now = new Date();
    const [row] = await tx.insert(msg).values({ conversationId, senderId: user.id, body: text, createdAt: now }).returning();
    await tx.update(schema.conversations).set({ lastMessageAt: now }).where(eq(schema.conversations.id, conversationId));
    await tx.update(cm).set({ lastReadAt: now }).where(and(eq(cm.conversationId, conversationId), eq(cm.userId, user.id)));
    return { id: row.id, senderId: user.id, senderName: user.displayName, body: row.body, createdAt: row.createdAt.toISOString() };
  });
}
