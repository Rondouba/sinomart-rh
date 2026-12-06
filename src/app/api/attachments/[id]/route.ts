import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/server/db";
import { getCurrentUser } from "@/server/auth/session";
import { canAccessEmployee, isAdmin } from "@/server/auth/rbac";
import { audit } from "@/server/services/audit";

/** Justificatifs servis uniquement aux personnes autorisées ; les pièces confidentielles aux administrateurs. */
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return new NextResponse(null, { status: 401 });
  if (!/^[0-9a-f-]{36}$/.test(id)) return new NextResponse(null, { status: 404 });
  // Métadonnées d'abord : le contenu (jusqu'à 2 Mo) n'est lu qu'une fois l'accès vérifié.
  const att = schema.attachments;
  const [a] = await db.select({ id: att.id, employeeId: att.employeeId, confidential: att.confidential, mime: att.mime, filename: att.filename })
    .from(att).where(eq(att.id, id));
  if (!a) return new NextResponse(null, { status: 404 });
  const allowed = a.confidential ? isAdmin(user.role) : await canAccessEmployee(user, a.employeeId);
  if (!allowed) return new NextResponse(null, { status: 404 });
  const [[{ data }]] = await Promise.all([
    db.select({ data: att.data }).from(att).where(eq(att.id, id)),
    audit(db, user, { action: "attachment.view", entity: "attachment", entityId: a.id, employeeId: a.employeeId }),
  ]);
  return new NextResponse(new Uint8Array(data), {
    headers: {
      "Content-Type": a.mime,
      "Content-Disposition": `inline; filename*=UTF-8''${encodeURIComponent(a.filename)}`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
