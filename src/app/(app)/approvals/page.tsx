import { getTranslations } from "next-intl/server";
import { CheckCircle2, Check, Paperclip, X } from "lucide-react";
import { requireAdminPage } from "@/server/auth/rbac";
import { employeeMonthBalance, listRequests } from "@/server/services/requests";
import { Card } from "@/components/ui/card";
import { Empty, PageHeader } from "@/components/ui/misc";
import { Badge } from "@/components/ui/badge";
import { ActionDialog } from "@/components/ui/action-dialog";
import { absenceTone } from "@/components/app/labels";
import { approve, reject } from "@/server/controllers/requests";
import { fmtDate, fmtDateTime, fmtNum } from "@/lib/utils";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("approvals") };
}

export default async function ApprovalsPage() {
  const user = await requireAdminPage();
  const t = await getTranslations();
  const rows = await listRequests(user, { status: "PENDING" });
  const balances = await Promise.all(rows.map((r) => employeeMonthBalance(r.employeeId, Number(r.startDate.slice(0, 4)), Number(r.startDate.slice(5, 7)))));
  return (
    <>
      <PageHeader title={t("nav.approvals")} description={t("approvals.subtitle", { n: rows.length })} />
      {rows.length === 0 ? <Card><Empty icon={CheckCircle2} title={t("approvals.empty")} description={t("approvals.emptyHint")} /></Card> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {rows.map((r, i) => (
            <Card key={r.id} className="flex flex-col">
              <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
                <div className="min-w-0">
                  <p className="font-semibold">{r.firstName} {r.lastName}</p>
                  <p className="text-xs text-muted">{r.matricule} · {r.teamName ?? "—"}</p>
                </div>
                <span className="text-xs text-muted tabular">{r.number}</span>
              </div>
              <div className="flex-1 space-y-3 px-5 py-4 text-sm">
                <div className="flex flex-wrap gap-1.5">
                  <Badge tone={absenceTone[r.type]}>{t(`absenceType.${r.type}`)}</Badge>
                  {r.isRegularization && <Badge tone="warning">{t("requests.regularization")}</Badge>}
                </div>
                <p className="tabular"><span className="font-medium">{fmtDate(r.startDate)}{r.endDate !== r.startDate && ` → ${fmtDate(r.endDate)}`}{r.halfDay && " (½)"}</span> · {t("approvals.days", { n: fmtNum(r.days) })}</p>
                <p className="text-muted">{r.reason}</p>
                {r.attachmentId && <a href={`/api/attachments/${r.attachmentId}`} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 text-primary hover:underline"><Paperclip className="h-4 w-4" />{t("requests.viewProof")}</a>}
                <div className="grid grid-cols-3 gap-2 rounded-lg bg-surface-2 p-3 text-center text-xs">
                  <div><p className="text-muted">{t("counters.quota")}</p><p className="mt-0.5 text-base font-semibold tabular">{balances[i].quota}</p></div>
                  <div><p className="text-muted">{t("counters.absent")}</p><p className="mt-0.5 text-base font-semibold tabular">{fmtNum(balances[i].absent)}</p></div>
                  <div><p className="text-muted">{t("approvals.after")}</p><p className="mt-0.5 text-base font-semibold tabular">{fmtNum(balances[i].balance - Number(r.days))}</p></div>
                </div>
                <p className="text-xs text-muted">{t("requests.by", { name: r.requesterName })} · <span className="tabular">{fmtDateTime(r.createdAt)}</span></p>
              </div>
              <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
                <ActionDialog label={t("approvals.reject")} title={t("approvals.rejectTitle", { number: r.number })} action={reject} hidden={{ id: r.id }}
                  confirmLabel={t("approvals.reject")} confirmVariant="danger" icon={<X className="h-4 w-4" />} reason={{ label: t("approvals.rejectReason"), required: true }} />
                <ActionDialog label={t("approvals.approve")} title={t("approvals.approveTitle", { number: r.number })} description={t("approvals.approveHint")} action={approve} hidden={{ id: r.id }}
                  confirmLabel={t("approvals.approve")} confirmVariant="success" variant="success" icon={<Check className="h-4 w-4" />} reason={{ label: t("approvals.comment") }} />
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}
