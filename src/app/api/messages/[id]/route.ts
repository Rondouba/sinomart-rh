import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { AppError } from "@/server/auth/rbac";
import { deletedMessageIds, getThread } from "@/server/services/messaging";

/** Nouveaux messages d'une conversation depuis `after` (interrogation régulière par l'écran ouvert). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.mustChangePassword) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new NextResponse(null, { status: 404 });
  const afterRaw = new URL(req.url).searchParams.get("after");
  const after = afterRaw ? new Date(afterRaw) : undefined;
  if (after && Number.isNaN(after.getTime())) return new NextResponse(null, { status: 400 });
  try {
    const [messages, deleted] = await Promise.all([getThread(user, id, after), deletedMessageIds(user, id)]);
    return NextResponse.json({ messages, deleted }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    if (e instanceof AppError) return new NextResponse(null, { status: 404 });
    throw e;
  }
}
