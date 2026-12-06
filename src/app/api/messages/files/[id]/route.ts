import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { getMessageFile } from "@/server/services/messaging";

/** Fichier joint à un message : réservé aux membres de la conversation. Les images s'affichent, le reste se télécharge. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return new NextResponse(null, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 404 });
  const f = await getMessageFile(user, id);
  if (!f) return new NextResponse(null, { status: 404 });
  const inline = f.mime.startsWith("image/") && new URL(req.url).searchParams.get("download") !== "1";
  return new NextResponse(new Uint8Array(f.data), {
    headers: {
      "Content-Type": f.mime,
      "Content-Length": String(f.data.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(f.filename)}`,
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
