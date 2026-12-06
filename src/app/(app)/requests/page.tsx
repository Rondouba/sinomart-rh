import { getTranslations } from "next-intl/server";
import { FilePlus2, Inbox, Paperclip } from "lucide-react";
import { isAdmin, requireUser } from "@/server/auth/rbac";
import { listRequests } from "@/server/services/requests";
import { Card } from "@/components/ui/card";
import { Empty, PageHeader, Tabs } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { LinkButton } from "@/components/ui/button";
import { Table, Td, Th, Tr } from "@/components/ui/table";
import { ActionDialog } from "@/components/ui/action-dialog";
import { absenceTone, requestTone } from "@/components/app/labels";
import { cancel } from "@/server/controllers/requests";
import { cn, fmtDate, fmtDateTime, fmtNum } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("requests") };
}
const STATUSES = ["ALL", "PENDING", "APPROVED", "REJECTED", "CANCELLED"] as const;

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ status?: string; focus?: string }> }) {
  const user = await requireUser();
  const t = await getTranslations();
  const sp = await searchParams;
  const status = (STATUSES as readonly string[]).includes(sp.status ?? "") ? sp.status! : "ALL";
  const rows = await listRequests(user, { status: status === "ALL" ? undefined : status });
  const admin = isAdmin(user.role);
  return (
    <>
      <PageHeader title={t("nav.requests")} description={t("requests.subtitle")}
        actions={<LinkButton href="/requests/new"><FilePlus2 className="h-4 w-4" />{t("requests.new")}</LinkButton>} />
      <Card>
        <div className="px-3 pt-1"><Tabs label={t("common.tabs")} active={status} items={STATUSES.map((s) => ({ key: s, label: s === "ALL" ? t("common.all") : t(`requestStatus.${s}`), href: `/requests?status=${s}` }))} /></div>
        {rows.length === 0 ? <Empty icon={Inbox} title={t("requests.empty")} description={t("requests.emptyHint")} /> : (
          <Table>
            <thead><tr><Th>{t("common.number")}</Th><Th>{t("common.employee")}</Th><Th>{t("common.type")}</Th><Th>{t("requests.period")}</Th><Th>{t("common.days")}</Th><Th>{t("common.status")}</Th><Th>{t("requests.decision")}</Th><Th /></tr></thead>
            <tbody>{rows.map((r) => {
              const canCancel = (r.status === "PENDING" && (admin || r.requestedBy === user.id)) || (r.status === "APPROVED" && admin);
              return (
                <Tr key={r.id} className={cn(sp.focus === r.id && "bg-primary-soft/50")}>
                  <Td className="tabular text-muted">{r.number}</Td>
                  <Td><span className="font-medium">{r.firstName} {r.lastName}</span><span className="block text-xs text-muted">{r.teamName ?? "—"}</span></Td>
                  <Td>
                    <Badge tone={absenceTone[r.type]}>{t(`absenceType.${r.type}`)}</Badge>
                    {r.isRegularization && <Badge className="ms-1">{t("requests.regularization")}</Badge>}
                    <p className="mt-1 max-w-[260px] truncate text-xs text-muted" title={r.reason}>{r.reason}{r.attachmentId && (admin || r.type !== "SICKNESS") && <a href={`/api/attachments/${r.attachmentId}`} target="_blank" rel="noopener" className="ms-1.5 inline-flex text-primary" aria-label={t("requests.proof")}><Paperclip className="h-3 w-3" /></a>}</p>
                  </Td>
                  <Td className="tabular whitespace-nowrap">{fmtDate(r.startDate)}{r.endDate !== r.startDate && <> – {fmtDate(r.endDate)}</>}{r.halfDay && " (½)"}</Td>
                  <Td className="tabular">{fmtNum(r.days)}</Td>
                  <Td><Badge tone={requestTone[r.status]}>{t(`requestStatus.${r.status}`)}</Badge></Td>
                  <Td className="text-xs text-muted">
                    {r.decidedAt ? <>{r.deciderName}<br /><span className="tabular">{fmtDateTime(r.decidedAt)}</span>{r.decisionComment && <span className="block max-w-[200px] truncate" title={r.decisionComment}>« {r.decisionComment} »</span>}</> : r.cancelReason ? <span title={r.cancelReason}>« {r.cancelReason} »</span> : <>{t("requests.by", { name: r.requesterName })}<br /><span className="tabular">{fmtDateTime(r.createdAt)}</span></>}
                  </Td>
                  <Td className="text-end">{canCancel && (
                    <ActionDialog label={t("requests.cancel")} title={t("requests.cancelTitle", { number: r.number })} description={r.status === "APPROVED" ? t("requests.cancelApprovedHint") : undefined}
                      action={cancel} hidden={{ id: r.id }} confirmLabel={t("requests.cancel")} confirmVariant="danger" variant="ghost" size="sm"
                      reason={r.status === "APPROVED" ? { label: t("common.reason"), required: true } : undefined} />
                  )}</Td>
                </Tr>
              );
            })}</tbody>
          </Table>
        )}
      </Card>
    </>
  );
}
