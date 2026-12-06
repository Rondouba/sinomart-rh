import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getCurrentUser } from "@/server/auth/session";
import { isAdmin } from "@/server/auth/rbac";
import { db } from "@/server/db";

/**
 * Diagnostic réservé aux administrateurs : région d'exécution, région de la base
 * (déduite du nom d'hôte Neon, sans identifiants) et latence d'un aller-retour.
 * Sert à aligner la région des fonctions Vercel sur celle de la base.
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user.role)) return new NextResponse(null, { status: 404 });
  let dbRegion: string | null = null;
  try {
    const host = new URL(process.env.DATABASE_URL ?? "").hostname;
    dbRegion = host.match(/\.([a-z]{2}-[a-z]+-\d)\.aws\.neon\.tech$/)?.[1] ?? host.match(/\.([a-z]+\d?)\.azure\.neon\.tech$/)?.[1] ?? null;
  } catch { /* URL absente ou invalide */ }
  const samples: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t0 = performance.now();
    await db.execute(sql`select 1`);
    samples.push(Math.round(performance.now() - t0));
  }
  return NextResponse.json(
    { functionRegion: process.env.VERCEL_REGION ?? "local", databaseRegion: dbRegion, dbRoundTripMs: samples },
    { headers: { "Cache-Control": "no-store" } },
  );
}
