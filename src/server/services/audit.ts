import "server-only";
import { db, schema, type Tx } from "@/server/db";
import { clientInfo, type CurrentUser } from "@/server/auth/session";

type AuditInput = {
  action: string; entity: string; entityId?: string | null; employeeId?: string | null;
  before?: unknown; after?: unknown;
};

/** RG31 — inscription au journal d'audit, dans la même transaction que l'opération. */
export async function audit(tx: Tx | typeof db, user: Pick<CurrentUser, "id" | "displayName"> | null, input: AuditInput) {
  const { ip } = await clientInfo().catch(() => ({ ip: null }));
  await tx.insert(schema.auditLogs).values({
    actorId: user?.id ?? null, actorName: user?.displayName ?? null,
    action: input.action, entity: input.entity, entityId: input.entityId ?? null, employeeId: input.employeeId ?? null,
    before: strip(input.before), after: strip(input.after), ip,
  });
}
function strip(v: unknown) {
  if (v == null || typeof v !== "object") return v ?? null;
  const { passwordHash, data, ...rest } = v as Record<string, unknown>;
  void passwordHash; void data;
  return JSON.parse(JSON.stringify(rest));
}
