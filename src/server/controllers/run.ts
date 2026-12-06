import "server-only";
import { unstable_rethrow } from "next/navigation";
import { refresh } from "next/cache";
import { ZodError } from "zod";
import { AppError } from "@/server/auth/rbac";
import type { ActionResult } from "./result";

/** Enveloppe commune des contrôleurs : erreurs métier traduisibles, aucune fuite de détail technique. */
export async function run<T>(fn: () => Promise<ActionResult<T> | void>): Promise<ActionResult<T>> {
  try {
    const r = (await fn()) ?? { ok: true };
    // L'interface à jour revient dans la réponse même de l'action : pas de second aller-retour côté client.
    if (r.ok && !r.redirect && r.refresh !== false) refresh();
    return r;
  } catch (e) {
    unstable_rethrow(e);
    if (e instanceof AppError) return { ok: false, error: e.code };
    if (e instanceof ZodError) {
      const fields: Record<string, string> = {};
      for (const issue of e.issues) {
        const k = String(issue.path[0] ?? "form");
        if (!fields[k]) fields[k] = issue.message.startsWith("errors.") ? issue.message : "errors.invalidField";
      }
      return { ok: false, error: "errors.checkForm", fields };
    }
    const pgCode = (e as { code?: string; cause?: { code?: string } })?.cause?.code ?? (e as { code?: string })?.code;
    if (pgCode === "23505") return { ok: false, error: "errors.duplicate" };
    console.error("[action]", e);
    return { ok: false, error: "errors.unexpected" };
  }
}

export const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
export const optStr = (fd: FormData, k: string) => str(fd, k) || null;
