import "server-only";
import sharp from "sharp";
import { eq } from "drizzle-orm";
import { schema, type Tx } from "@/server/db";
import { AppError } from "@/server/auth/rbac";

const MAX = 2 * 1024 * 1024;
const IMAGE_SIGNATURES: ((b: Buffer) => boolean)[] = [
  (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  (b) => b.subarray(0, 4).toString("latin1") === "RIFF" && b.subarray(8, 12).toString("latin1") === "WEBP",
];

/** RG45 — photo JPEG, PNG ou WebP de 2 Mo au plus, vérifiée d'après son contenu, recadrée en carré de 512 px. */
export async function preparePhoto(file: FormDataEntryValue | null): Promise<Buffer | null> {
  if (!(file instanceof File) || file.size === 0) return null;
  if (file.size > MAX) throw new AppError("errors.photoTooLarge");
  const buf = Buffer.from(await file.arrayBuffer());
  if (!IMAGE_SIGNATURES.some((t) => t(buf))) throw new AppError("errors.photoType");
  try {
    return await sharp(buf, { limitInputPixels: 40_000_000 }).rotate().resize(512, 512, { fit: "cover", position: "attention" }).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  } catch {
    throw new AppError("errors.photoType");
  }
}

export async function savePhoto(tx: Tx, employeeId: string, data: Buffer) {
  await tx.insert(schema.employeePhotos).values({ employeeId, mime: "image/jpeg", data })
    .onConflictDoUpdate({ target: schema.employeePhotos.employeeId, set: { data, mime: "image/jpeg", updatedAt: new Date() } });
}

export async function hasPhoto(tx: Tx, employeeId: string) {
  const [row] = await tx.select({ id: schema.employeePhotos.employeeId }).from(schema.employeePhotos).where(eq(schema.employeePhotos.employeeId, employeeId));
  return Boolean(row);
}
