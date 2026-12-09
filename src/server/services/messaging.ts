import "server-only";
import { and, asc, count, desc, eq, gt, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { db, schema } from "@/server/db";
import type { CurrentUser } from "@/server/auth/session";
import { AppError } from "@/server/auth/rbac";
import { safeFilename, sniffMessageFile } from "./attachments";

const MAX_BODY = 2000;
const MAX_PER_MINUTE = 20;
const cm = schema.conversationMembers;
const msg = schema.messages;

export type MessageFile = { id: string; filename: string; mime: string; size: number };
export type ThreadMessage = { id: string; senderId: string; senderName: string; body: string; createdAt: string; files: MessageFile[] };

const MAX_FILES = 3;
const MAX_FILE = 2 * 1024 * 1024;
const MAX_TOTAL = Math.floor(2.8 * 1024 * 1024); // sous la limite de 3 Mo des actions serveur
const MAX_FILES_PER_DAY = 50;
const mf = schema.messageFiles;

/** Contrôle et lecture des fichiers envoyés (nombre, taille, type réel) avant toute écriture. */
async function readFiles(userId: string, files: File[]) {
  const list = files.filter((f) => f && typeof f !== "string" && f.size > 0);
  if (!list.length) return [];
  if (list.length > MAX_FILES) throw new AppError("errors.tooManyFiles");
  if (list.some((f) => f.size > MAX_FILE) || list.reduce((s, f) => s + f.size, 0) > MAX_TOTAL) throw new AppError("errors.fileTooLarge");
  const [{ n }] = await db.select({ n: count() }).from(mf).where(and(eq(mf.uploadedBy, userId), gt(mf.createdAt, new Date(Date.now() - 86400000))));
  if (n + list.length > MAX_FILES_PER_DAY) throw new AppError("errors.tooManyAttempts");
  return Promise.all(list.map(async (f) => {
    const buf = Buffer.from(await f.arrayBuffer());
    const kind = sniffMessageFile(buf, f.name);
    if (!kind) throw new AppError("errors.fileTypeMessage");
    return { filename: safeFilename(f.name, kind.ext, "fichier"), mime: kind.mime, size: buf.length, data: buf };
  }));
}

async function filesFor(messageIds: string[]) {
  if (!messageIds.length) return new Map<string, MessageFile[]>();
  const rows = await db.select({ id: mf.id, messageId: mf.messageId, filename: mf.filename, mime: mf.mime, size: mf.size })
    .from(mf).where(inArray(mf.messageId, messageIds)).orderBy(asc(mf.createdAt));
  const map = new Map<string, MessageFile[]>();
  for (const r of rows) map.set(r.messageId, [...(map.get(r.messageId) ?? []), { id: r.id, filename: r.filename, mime: r.mime, size: r.size }]);
  return map;
}

/** Fichier d'une conversation, pour un membre de celle-ci uniquement. */
export async function getMessageFile(user: CurrentUser, fileId: string) {
  const [f] = await db.select({ id: mf.id, conversationId: mf.conversationId, filename: mf.filename, mime: mf.mime }).from(mf).where(eq(mf.id, fileId));
  if (!f) return null;
  const [m] = await db.select({ userId: cm.userId }).from(cm).where(and(eq(cm.conversationId, f.conversationId), eq(cm.userId, user.id)));
  if (!m) return null;
  const [{ data }] = await db.select({ data: mf.data }).from(mf).where(eq(mf.id, fileId));
  return { ...f, data };
}

/** Annuaire : tous les comptes actifs, pour écrire à n'importe quel collègue. */
export function directory(user: CurrentUser) {
  return db.select({ id: schema.users.id, name: schema.users.displayName, role: schema.users.role, team: schema.teams.name,
    lastSeenAt: schema.users.lastSeenAt, status: schema.users.presenceStatus })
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
    db.select({ conversationId: cm.conversationId, userId: cm.userId, name: schema.users.displayName, lastSeenAt: schema.users.lastSeenAt, status: schema.users.presenceStatus,
      photoOf: sql<string | null>`(select p.employee_id::text from employee_photos p where p.employee_id = ${schema.users.employeeId})` })
      .from(cm).innerJoin(schema.users, eq(schema.users.id, cm.userId)).where(inArray(cm.conversationId, ids)),
    db.selectDistinctOn([msg.conversationId], { conversationId: msg.conversationId, body: msg.body, senderId: msg.senderId, createdAt: msg.createdAt })
      .from(msg).where(inArray(msg.conversationId, ids)).orderBy(msg.conversationId, desc(msg.createdAt)),
    db.select({ conversationId: msg.conversationId, n: count() }).from(msg)
      .innerJoin(cm, and(eq(cm.conversationId, msg.conversationId), eq(cm.userId, user.id)))
      .where(and(inArray(msg.conversationId, ids), ne(msg.senderId, user.id), or(isNull(cm.lastReadAt), gt(msg.createdAt, cm.lastReadAt))))
      .groupBy(msg.conversationId),
  ]);
  return mine.map((c) => {
    const otherRows = members.filter((m) => m.conversationId === c.id && m.userId !== user.id);
    const others = otherRows.map((m) => m.name);
    // Présence affichée pour une conversation à deux.
    const peer = !c.isGroup && otherRows.length === 1 ? { lastSeenAt: otherRows[0].lastSeenAt?.toISOString() ?? null, status: otherRows[0].status, photo: otherRows[0].photoOf ? `/api/employees/${otherRows[0].photoOf}/photo` : null } : null;
    const l = last.find((x) => x.conversationId === c.id);
    return {
      id: c.id, title: c.title || others.join(", ") || "—", isGroup: c.isGroup, lastMessageAt: c.lastMessageAt.toISOString(),
      preview: l ? (l.senderId === user.id ? "→ " : "") + l.body.slice(0, 90) : "",
      fileOnly: Boolean(l && !l.body),
      peer,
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
  const [files] = await Promise.all([
    filesFor(rows.map((r) => r.id)),
    !after || rows.length ? db.update(cm).set({ lastReadAt: new Date() }).where(and(eq(cm.conversationId, conversationId), eq(cm.userId, user.id))) : null,
  ]);
  return rows.reverse().map((r) => ({ ...r, createdAt: r.createdAt.toISOString(), files: files.get(r.id) ?? [] })) as ThreadMessage[];
}

export async function conversationInfo(user: CurrentUser, conversationId: string) {
  await assertMember(user.id, conversationId);
  const [[conv], members] = await Promise.all([
    db.select().from(schema.conversations).where(eq(schema.conversations.id, conversationId)),
    db.select({ id: schema.users.id, name: schema.users.displayName, role: schema.users.role, lastSeenAt: schema.users.lastSeenAt,
      status: schema.users.presenceStatus, note: schema.users.presenceNote })
      .from(cm).innerJoin(schema.users, eq(schema.users.id, cm.userId)).where(eq(cm.conversationId, conversationId)),
  ]);
  const others = members.filter((m) => m.id !== user.id);
  return { id: conv.id, title: conv.title || others.map((m) => m.name).join(", "), isGroup: conv.isGroup, members };
}

function cleanBody(body: string, allowEmpty = false) {
  const b = body.replace(/\r\n/g, "\n").trim();
  if (!b && !allowEmpty) throw new AppError("errors.required");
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

export async function sendMessage(user: CurrentUser, conversationId: string, body: string, rawFiles: File[] = []): Promise<ThreadMessage> {
  await assertMember(user.id, conversationId);
  const files = await readFiles(user.id, rawFiles);
  const text = cleanBody(body, files.length > 0);
  await assertRate(user.id);
  return db.transaction(async (tx) => {
    const now = new Date();
    const [row] = await tx.insert(msg).values({ conversationId, senderId: user.id, body: text, createdAt: now }).returning();
    const saved = files.length
      ? await tx.insert(mf).values(files.map((f) => ({ ...f, messageId: row.id, conversationId, uploadedBy: user.id })))
        .returning({ id: mf.id, filename: mf.filename, mime: mf.mime, size: mf.size })
      : [];
    await tx.update(schema.conversations).set({ lastMessageAt: now }).where(eq(schema.conversations.id, conversationId));
    await tx.update(cm).set({ lastReadAt: now }).where(and(eq(cm.conversationId, conversationId), eq(cm.userId, user.id)));
    return { id: row.id, senderId: user.id, senderName: user.displayName, body: row.body, createdAt: row.createdAt.toISOString(), files: saved };
  });
}
