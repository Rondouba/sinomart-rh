import "server-only";
import { and, count, eq, gte } from "drizzle-orm";
import { schema, type Tx } from "@/server/db";
import { AppError } from "@/server/auth/rbac";

const MAX = 2 * 1024 * 1024;
/** Plafond de dépôts par utilisateur sur 24 h : protège le stockage de la base. */
const MAX_UPLOADS_PER_DAY = 30;
const SIGNATURES: { mime: string; ext: string; test: (b: Buffer) => boolean }[] = [
  { mime: "application/pdf", ext: "pdf", test: (b) => b.subarray(0, 5).toString("latin1") === "%PDF-" },
  { mime: "image/jpeg", ext: "jpg", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", ext: "png", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/webp", ext: "webp", test: (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP" },
];

const OFFICE: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
};

/**
 * Type réel d'un fichier de messagerie : PDF, image, ou document Office (archive ZIP + extension).
 * Renvoie null si le contenu ne correspond à aucun type accepté.
 */
export function sniffMessageFile(buf: Buffer, name: string): { mime: string; ext: string } | null {
  const sig = SIGNATURES.find((s) => s.test(buf));
  if (sig) return { mime: sig.mime, ext: sig.ext };
  const ext = name.toLowerCase().split(".").pop() ?? "";
  const zip = buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04;
  if (zip && OFFICE[ext]) return { mime: OFFICE[ext], ext };
  return null;
}

export function safeFilename(name: string, ext: string, fallback: string) {
  const base = (name || fallback).replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 80);
  return base.toLowerCase().endsWith(`.${ext}`) ? base : `${base}.${ext}`;
}

/** Justificatif : PDF ou image, 2 Mo max ; le type est vérifié sur le contenu, pas sur l'extension. */
export async function saveAttachment(tx: Tx, file: FormDataEntryValue | null, employeeId: string, userId: string, confidential: boolean) {
  if (!file || typeof file === "string" || file.size === 0) return null;
  if (file.size > MAX) throw new AppError("errors.fileTooLarge");
  const [{ n }] = await tx.select({ n: count() }).from(schema.attachments)
    .where(and(eq(schema.attachments.uploadedBy, userId), gte(schema.attachments.createdAt, new Date(Date.now() - 86400000))));
  if (n >= MAX_UPLOADS_PER_DAY) throw new AppError("errors.tooManyAttempts");
  const buf = Buffer.from(await file.arrayBuffer());
  const sig = SIGNATURES.find((s) => s.test(buf));
  if (!sig) throw new AppError("errors.fileType");
  const base = (file.name || "justificatif").replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 80);
  const filename = base.toLowerCase().endsWith(`.${sig.ext}`) ? base : `${base}.${sig.ext}`;
  const [row] = await tx.insert(schema.attachments).values({
    employeeId, filename, mime: sig.mime, size: buf.length, data: buf, confidential, uploadedBy: userId,
  }).returning({ id: schema.attachments.id });
  return row.id;
}
