import Link from "next/link";
import { and, desc, gte, ilike, lte, type SQL } from "drizzle-orm";
import { getTranslations } from "next-intl/server";
import { ScrollText } from "lucide-react";
import { db, schema } from "@/server/db";
import { requireAdminPage } from "@/server/auth/rbac";
import { Card } from "@/components/ui/card";
import { Empty, PageHeader } from "@/components/ui/misc";
import { Input } from "@/components/ui/field";
import { Button, buttonClass } from "@/components/ui/button";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { fmtDateTime } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("audit") };
}
const PAGE = 50;

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ q?: string; from?: string; to?: string; page?: string }> }) {
  await requireAdminPage();
  const t = await getTranslations();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const where: SQL[] = [];
  if (sp.q) where.push(ilike(schema.auditLogs.action, `%${sp.q.replace(/[%_\\]/g, "")}%`));
  if (sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from)) where.push(gte(schema.auditLogs.createdAt, new Date(`${sp.from}T00:00:00+01:00`)));
  if (sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to)) where.push(lte(schema.auditLogs.createdAt, new Date(`${sp.to}T23:59:59+01:00`)));
  const al = schema.auditLogs;
  // Les colonnes « avant / après » (JSON volumineux) ne sont pas affichées : elles ne sont pas lues.
  const rows = await db.select({ id: al.id, createdAt: al.createdAt, actorName: al.actorName, action: al.action, entity: al.entity, entityId: al.entityId, employeeId: al.employeeId, ip: al.ip })
    .from(schema.auditLogs).where(where.length ? and(...where) : undefined)
    .orderBy(desc(schema.auditLogs.id)).limit(PAGE + 1).offset((page - 1) * PAGE);
  const more = rows.length > PAGE;
  const qs = (p: number) => `/audit?${new URLSearchParams({ ...(sp.q ? { q: sp.q } : {}), ...(sp.from ? { from: sp.from } : {}), ...(sp.to ? { to: sp.to } : {}), page: String(p) })}`;
  const label = (a: string) => (t.has(`auditAction.${a.replace(/\./g, "_")}`) ? t(`auditAction.${a.replace(/\./g, "_")}`) : a);
  return (
    <>
      <PageHeader title={t("nav.audit")} description={t("audit.subtitle")} />
      <Card>
        <form className="flex flex-wrap items-end gap-3 border-b border-border p-4">
          <Input name="q" defaultValue={sp.q} placeholder={t("audit.search")} className="max-w-xs" aria-label={t("common.search")} />
          <Input name="from" type="date" defaultValue={sp.from} className="w-auto" aria-label={t("common.from")} />
          <Input name="to" type="date" defaultValue={sp.to} className="w-auto" aria-label={t("common.to")} />
          <Button type="submit" variant="secondary">{t("common.filter")}</Button>
        </form>
        {rows.length === 0 ? <Empty icon={ScrollText} title={t("audit.empty")} /> : (
          <Table>
            <thead><tr><Th>{t("common.date")}</Th><Th>{t("common.user")}</Th><Th>{t("audit.action")}</Th><Th>{t("audit.object")}</Th><Th>{t("settings.ip")}</Th></tr></thead>
            <tbody>{rows.slice(0, PAGE).map((r) => (
              <Tr key={r.id}>
                <Td className="tabular whitespace-nowrap text-muted">{fmtDateTime(r.createdAt)}</Td>
                <Td>{r.actorName ?? <span className="text-muted">{t("audit.system")}</span>}</Td>
                <Td className="font-medium">{label(r.action)}</Td>
                <Td className="text-xs text-muted">{r.employeeId ? <Link href={`/employees/${r.employeeId}`} className="text-primary hover:underline">{t("common.employee")}</Link> : r.entity}{r.entityId && !r.employeeId ? <span className="ms-1 font-mono">{r.entityId.slice(0, 13)}</span> : null}</Td>
                <Td className="tabular text-xs text-muted">{r.ip ?? "—"}</Td>
              </Tr>
            ))}</tbody>
          </Table>
        )}
        <div className="flex justify-between border-t border-border p-3">
          {page > 1 ? <Link href={qs(page - 1)} className={buttonClass("secondary", "sm")}>{t("common.previous")}</Link> : <span />}
          {more && <Link href={qs(page + 1)} className={buttonClass("secondary", "sm")}>{t("common.next")}</Link>}
        </div>
      </Card>
    </>
  );
}
