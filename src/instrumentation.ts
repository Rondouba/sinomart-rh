import type { Instrumentation } from "next";

export async function register() {}

/**
 * Chaque erreur serveur est gardée dans `error_logs` avec la référence (digest) affichée à l'écran,
 * pour retrouver la cause à partir d'une capture envoyée par un utilisateur. Rien du contenu des
 * formulaires ni des cookies n'est enregistré. Si la base elle-même est en cause, l'erreur reste dans les journaux de Vercel.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const e = err as Error & { digest?: string };
  const message = (e instanceof Error ? e.message : String(err)).slice(0, 1000);
  console.error("[srh] erreur", e?.digest ?? "", request.method, request.path.split("?")[0], message);
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  try {
    const { db, schema } = await import("@/server/db");
    const { lt } = await import("drizzle-orm");
    await db.insert(schema.errorLogs).values({
      digest: e?.digest ? String(e.digest) : null,
      method: request.method,
      path: request.path.split("?")[0].slice(0, 300),
      route: context.routePath?.slice(0, 300) ?? null,
      routeType: context.routeType ?? null,
      message,
      stack: e instanceof Error && e.stack ? e.stack.split("\n").slice(0, 15).join("\n").slice(0, 4000) : null,
    });
    // Rétention : 90 jours, purgée de temps en temps.
    if (Math.random() < 0.02) await db.delete(schema.errorLogs).where(lt(schema.errorLogs.createdAt, new Date(Date.now() - 90 * 86400000)));
  } catch (logErr) {
    console.error("[srh] journal des erreurs indisponible", logErr);
  }
};
