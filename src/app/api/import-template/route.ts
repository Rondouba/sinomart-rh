import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { isAdmin } from "@/server/auth/rbac";
import { importTemplate } from "@/server/services/import";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user.role)) return new NextResponse(null, { status: 403 });
  const buf = await importTemplate();
  return new NextResponse(new Uint8Array(buf), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": 'attachment; filename="modele-import-personnel.xlsx"',
      "Cache-Control": "no-store",
    },
  });
}
