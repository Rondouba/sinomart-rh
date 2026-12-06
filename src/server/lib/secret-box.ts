import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * Chiffrement des mots de passe provisoires (AES-256-GCM). La clé vient de APP_SECRET, ou à défaut
 * de DATABASE_URL : elle n'est jamais stockée en base, si bien qu'une copie de la base seule ne
 * révèle aucun mot de passe. Le même calcul est fait dans scripts/migrate.mjs.
 */
function key() {
  const material = process.env.APP_SECRET || process.env.DATABASE_URL || "";
  if (!material) throw new Error("APP_SECRET ou DATABASE_URL requis");
  return createHash("sha256").update(`srh-temp-password|${material}`).digest();
}

export function seal(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key(), iv);
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64");
}

/** Renvoie null si la valeur est illisible (clé changée, donnée altérée). */
export function open(sealed: string | null | undefined): string | null {
  if (!sealed) return null;
  try {
    const b = Buffer.from(sealed, "base64");
    const d = createDecipheriv("aes-256-gcm", key(), b.subarray(0, 12));
    d.setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}
