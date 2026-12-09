import { NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { getCurrentUser } from "@/server/auth/session";
import { canAccessEmployee } from "@/server/auth/rbac";

/**
 * RG45 — photo visible des personnes qui ont accès à la fiche, et des interlocuteurs de la messagerie
 * (tout utilisateur connecté peut écrire à tout titulaire d'un compte actif, RG39).
 */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return new NextResponse(null, { status: 401 });
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 404 });
  let allowed = await canAccessEmployee(user, id);
  if (!allowed) {
    const [acc] = await db.select({ id: schema.users.id }).from(schema.users).where(and(eq(schema.users.employeeId, id), eq(schema.users.isActive, true)));
    allowed = Boolean(acc);
  }
  if (!allowed) return new NextResponse(null, { status: 404 });
  const [p] = await db.select({ data: schema.employeePhotos.data, mime: schema.employeePhotos.mime, updatedAt: schema.employeePhotos.updatedAt })
    .from(schema.employeePhotos).where(eq(schema.employeePhotos.employeeId, id));
  if (!p) return new NextResponse(null, { status: 404 });
  return new NextResponse(new Uint8Array(p.data), {
    headers: { "Content-Type": p.mime, "Cache-Control": "private, max-age=300", "X-Content-Type-Options": "nosniff", "Last-Modified": p.updatedAt.toUTCString() },
  });
}
