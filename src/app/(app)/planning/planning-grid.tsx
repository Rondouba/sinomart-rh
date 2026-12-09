"use client";
import { refuseRestWish } from "@/server/controllers/self";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, CheckCircle2, Copy, RotateCcw, Save, Send, Undo2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/misc";
import { ActionForm, SubmitButton, FormField } from "@/components/ui/action-form";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/field";
import { absenceTone, scheduleTone } from "@/components/app/labels";
import { cn, fmtDate } from "@/lib/utils";
import { civilWeeksOfMonth, eachDay } from "@/server/services/rules";
import { copyPrevious, returnPlanning, saveRest, submitPlanning, validatePlanning } from "@/server/controllers/planning";

type Row = {
  id: string; firstName: string; lastName: string; matricule: string; role: string; hireDate: string; exitDate: string | null;
  rest: string[]; suggestedRest: string[]; absences: { date: string; type: string; amount: number; fromRequest: boolean }[]; quota: number; restCount: number; absent: number; balance: number;
  violations: { start: string; end: string }[]; restMismatch: boolean;
  wishes: { id: string; date: string; note: string | null; status: "PENDING" | "ACCEPTED" | "DECLINED" }[];
};
type Data = {
  team: { id: string; name: string; minStaff: number }; y: number; m: number; days: string[]; today: string;
  holidays: { date: string; name: string; isOff: boolean }[]; schedule: { status: string; comment: string | null } | null;
  rows: Row[]; understaffed: string[]; staffing: Record<string, number>; canEdit: boolean; canSubmit: boolean; canValidate: boolean;
  restTarget: number; weekdayOf: Record<string, number>;
};

const ABS_LETTER: Record<string, string> = { PERSONAL: "P", FAMILY_EVENT: "F", SICKNESS: "M", ANNUAL_LEAVE: "C", UNJUSTIFIED: "A", SUSPENSION: "S", UNAVAILABLE: "I" };
const toneBg: Record<string, string> = {
  primary: "bg-primary-soft text-primary-soft-fg", info: "bg-info-soft text-info", warning: "bg-warning-soft text-warning",
  success: "bg-success-soft text-success", danger: "bg-danger-soft text-danger", neutral: "bg-surface-2 text-muted",
};

export function PlanningGrid({ data, admin }: { data: Data; admin: boolean }) {
  const t = useTranslations();
  const initial = useMemo(() => Object.fromEntries(data.rows.map((r) => [r.id, new Set(r.rest)])), [data.rows]);
  // Repos habituels proposés d'office (RG05) : la grille les affiche comme une modification à enregistrer.
  const [rest, setRest] = useState<Record<string, Set<string>>>(() => Object.fromEntries(data.rows.map((r) => [r.id, new Set(r.rest.length ? r.rest : r.suggestedRest)])));
  const suggested = data.rows.some((r) => r.rest.length === 0 && r.suggestedRest.length > 0);
  const holiday = useMemo(() => new Map(data.holidays.map((h) => [h.date, h])), [data.holidays]);
  const restOf = (id: string) => rest[id] ?? initial[id] ?? new Set<string>();
  const dirty = data.rows.some((r) => {
    const a = initial[r.id], b = restOf(r.id);
    return a.size !== b.size || [...a].some((d) => !b.has(d));
  });
  const status = data.schedule?.status ?? null;
  const validatedEdit = admin && status === "VALIDATED";
  const fullWeeks = civilWeeksOfMonth(data.y, data.m).filter((w) => w.start.slice(0, 7) === w.end.slice(0, 7) && w.start.slice(5, 7) === String(data.m).padStart(2, "0"));

  // Contrôle immédiat du repos hebdomadaire sur les semaines entières du mois ; les semaines à cheval sont contrôlées par le serveur.
  const liveViolations = (row: Row) => {
    const set = restOf(row.id);
    const fullAbs = new Set(row.absences.filter((a) => a.amount >= 1).map((a) => a.date));
    const server = row.violations.filter((v) => !fullWeeks.some((w) => w.start === v.start));
    const local = fullWeeks.filter((w) => {
      const days = eachDay(w.start, w.end).filter((d) => d >= row.hireDate && (!row.exitDate || d <= row.exitDate));
      return days.length === 7 && !days.some((d) => set.has(d) || fullAbs.has(d));
    });
    return [...server, ...local];
  };
  const anyViolation = data.rows.some((r) => liveViolations(r).length > 0);
  const pendingWishes = data.rows.flatMap((row) => row.wishes.filter((w) => w.status === "PENDING" && !restOf(row.id).has(w.date)).map((w) => ({ row, w })));

  const toggle = (row: Row, d: string) => {
    if (!data.canEdit) return;
    if (!admin && d < data.today) return;
    if (row.absences.some((a) => a.date === d && !a.fromRequest)) return;
    setRest((prev) => {
      const next = { ...prev, [row.id]: new Set(prev[row.id] ?? initial[row.id]) };
      if (next[row.id].has(d)) next[row.id].delete(d); else next[row.id].add(d);
      return next;
    });
  };
  // Seuls les membres actuels de l'équipe sont envoyés (la liste peut avoir changé depuis l'ouverture).
  const payload = JSON.stringify(Object.fromEntries(data.rows.map((r) => [r.id, [...restOf(r.id)].sort()])));
  const refFields = (<>
    <input type="hidden" name="teamId" value={data.team.id} /><input type="hidden" name="year" value={data.y} /><input type="hidden" name="month" value={data.m} />
  </>);
  const dayNum = (d: string) => Number(d.slice(8));

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3 border-b border-border px-4 py-3">
        <Badge tone={status ? scheduleTone[status] : "neutral"}>{t(`scheduleStatus.${status ?? "NONE"}`)}</Badge>
        {data.schedule?.comment && status === "RETURNED" && <span className="text-sm text-warning">{data.schedule.comment}</span>}
        <div className="ms-auto flex flex-wrap items-center gap-2 no-print">
          {data.canEdit && dirty && <Button variant="ghost" size="sm" onClick={() => setRest(Object.fromEntries(data.rows.map((r) => [r.id, new Set(r.rest)])))}><Undo2 className="h-4 w-4 rtl:-scale-x-100" />{t("planning.undo")}</Button>}
          {data.canEdit && !dirty && data.rows.every((r) => r.rest.length === 0) && (
            <ActionForm action={copyPrevious}>{refFields}<SubmitButton variant="secondary" size="sm"><Copy className="h-4 w-4" />{t("planning.copyPrevious")}</SubmitButton></ActionForm>
          )}
          {data.canEdit && (validatedEdit ? <SaveWithReason payload={payload} refFields={refFields} disabled={!dirty} /> : (
            <ActionForm action={saveRest}>{refFields}<input type="hidden" name="rest" value={payload} />
              <SubmitButton size="sm" disabled={!dirty}><Save className="h-4 w-4" />{t("common.save")}</SubmitButton></ActionForm>
          ))}
          {data.canSubmit && (
            <ActionForm action={submitPlanning}>{refFields}<SubmitButton size="sm" variant="soft" disabled={dirty || anyViolation || data.rows.length === 0}><Send className="h-4 w-4 rtl:-scale-x-100" />{t("planning.submit")}</SubmitButton></ActionForm>
          )}
          {data.canValidate && <>
            {status === "SUBMITTED" && <ActionDialog label={t("planning.return")} title={t("planning.return")} action={returnPlanning} size="sm" icon={<RotateCcw className="h-4 w-4" />}
              hidden={{ teamId: data.team.id, year: String(data.y), month: String(data.m) }} confirmLabel={t("planning.return")} reason={{ label: t("common.comment"), required: true }} />}
            <ActionForm action={validatePlanning}>{refFields}<SubmitButton size="sm" variant="success" disabled={dirty || anyViolation}><CheckCircle2 className="h-4 w-4" />{t("planning.validate")}</SubmitButton></ActionForm>
          </>}
        </div>
      </div>

      {(anyViolation || data.understaffed.length > 0 || dirty) && (
        <div className="space-y-2 border-b border-border p-4">
          {dirty && <Alert tone="info">{suggested ? t("planning.suggestedRest") : t("planning.unsaved")}</Alert>}
          {anyViolation && <Alert tone="danger" title={t("planning.violationTitle")}>{t("planning.violationText")}</Alert>}
          {data.understaffed.length > 0 && <Alert tone="warning" title={t("planning.understaffedTitle", { min: data.team.minStaff })}>{data.understaffed.map(fmtDate).join(" · ")}</Alert>}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="border-separate border-spacing-0 text-xs">
          <thead>
            <tr>
              <th className="sticky start-0 z-10 min-w-[150px] border-b border-border bg-surface px-3 py-2 text-start font-semibold text-muted">{t("common.employee")}</th>
              {data.days.map((d) => {
                const wd = data.weekdayOf[d], h = holiday.get(d);
                return (
                  <th key={d} title={h?.name} className={cn("w-[24px] min-w-[24px] border-b border-border px-0 py-1 text-center font-medium",
                    wd === 6 && "bg-surface-2", h?.isOff && "bg-info-soft", d === data.today && "text-primary")}>
                    <span className="block text-[10px] text-muted">{t(`weekdays.d${wd}`)}</span>
                    <span className="tabular">{dayNum(d)}</span>
                  </th>
                );
              })}
              {[t("counters.rest"), t("counters.quota"), t("counters.absent"), t("counters.balance")].map((h) => <th key={h} className="border-b border-border px-1.5 py-2 text-center text-[11px] font-semibold text-muted">{h}</th>)}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => {
              const viol = liveViolations(r);
              const inViol = (d: string) => viol.some((w) => d >= w.start && d <= w.end);
              const set = restOf(r.id);
              return (
                <tr key={r.id}>
                  <td className="sticky start-0 z-10 border-b border-border bg-surface px-3 py-1.5">
                    <span className="block max-w-[150px] truncate font-medium text-fg text-[13px]">{r.firstName} {r.lastName}</span>
                    <span className="text-[11px] text-muted">{r.role === "LEADER" ? t("employeeRole.LEADER") : r.matricule}</span>
                  </td>
                  {data.days.map((d) => {
                    const isRest = set.has(d);
                    // Un jour de demande accordée peut devenir un repos : le repos l'emporte alors à l'affichage.
                    const absRaw = r.absences.find((a) => a.date === d);
                    const abs = absRaw && !(absRaw.fromRequest && isRest) ? absRaw : undefined;
                    const out = d < r.hireDate || (r.exitDate !== null && d > r.exitDate);
                    const editable = data.canEdit && (!absRaw || absRaw.fromRequest) && !out && (admin || d >= data.today);
                    const h = holiday.get(d);
                    // Souhait de repos en attente : case entourée, le chef l'accorde en posant le repos.
                    const wish = r.wishes.find((w) => w.date === d && w.status === "PENDING");
                    return (
                      <td key={d} className={cn("border-b border-border p-0.5 text-center", inViol(d) && "bg-danger-soft")}>
                        {out ? <span className="block h-7 rounded bg-surface-2/60" /> : abs ? (
                          editable ? (
                            <button type="button" onClick={() => toggle(r, d)} aria-pressed={false} title={`${t(`absenceType.${abs.type}`)} · ${t("planning.restOnLeaveHint")}`}
                              aria-label={`${r.firstName} ${r.lastName} ${fmtDate(d)} ${t(`absenceType.${abs.type}`)}`}
                              className={cn("grid h-7 w-full place-items-center rounded text-[11px] font-semibold cursor-pointer", toneBg[absenceTone[abs.type]])}>
                              {ABS_LETTER[abs.type]}{abs.amount < 1 ? "½" : ""}
                            </button>
                          ) : (
                            <span title={t(`absenceType.${abs.type}`)} className={cn("grid h-7 place-items-center rounded text-[11px] font-semibold", toneBg[absenceTone[abs.type]])}>
                              {ABS_LETTER[abs.type]}{abs.amount < 1 ? "½" : ""}
                            </span>
                          )
                        ) : (
                          <button type="button" disabled={!editable} onClick={() => toggle(r, d)} aria-pressed={isRest}
                            aria-label={`${r.firstName} ${r.lastName} ${fmtDate(d)} ${isRest ? t("planning.rest") : t("planning.work")}${wish ? ` · ${t("planningWishes.legend")}` : ""}`}
                            title={wish ? `${t("planningWishes.legend")}${wish.note ? ` : ${wish.note}` : ""}` : undefined}
                            className={cn("grid h-7 w-[22px] place-items-center rounded text-[11px]",
                              isRest ? "bg-primary-solid text-primary-fg font-semibold" : h?.isOff ? "bg-info-soft/70" : "hover:bg-surface-2",
                              wish && !isRest && "ring-2 ring-inset ring-warning",
                              editable ? "cursor-pointer" : "cursor-default")}>
                            {isRest ? "R" : h?.isOff ? "·" : ""}
                          </button>
                        )}
                      </td>
                    );
                  })}
                  <td className={cn("border-b border-border px-1.5 text-center tabular font-semibold", set.size !== data.restTarget && "text-warning")}>{set.size}</td>
                  <td className="border-b border-border px-1.5 text-center tabular">{r.quota}</td>
                  <td className="border-b border-border px-1.5 text-center tabular">{r.absent}</td>
                  <td className="border-b border-border px-1.5 text-center tabular font-semibold">{r.balance}</td>
                </tr>
              );
            })}
            <tr>
              <td className="sticky start-0 z-10 bg-surface px-3 py-2 text-[11px] font-semibold text-muted">{t("planning.staffing")}</td>
              {data.days.map((d) => (
                <td key={d} className={cn("py-2 text-center tabular text-[11px]", data.understaffed.includes(d) ? "font-bold text-danger" : "text-muted")}>{data.staffing[d]}</td>
              ))}
              <td colSpan={4} />
            </tr>
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-2 border-t border-border px-4 py-3 text-xs text-muted">
        <span className="inline-flex items-center gap-1.5"><span className="grid h-5 w-5 place-items-center rounded bg-primary-solid text-[10px] font-semibold text-primary-fg">R</span>{t("planning.rest")}</span>
        {Object.entries(ABS_LETTER).filter(([k]) => (admin ? k !== "UNAVAILABLE" : k !== "SUSPENSION" && k !== "UNJUSTIFIED")).map(([k, v]) => <span key={k} className="inline-flex items-center gap-1.5"><span className={cn("grid h-5 w-5 place-items-center rounded text-[10px] font-semibold", toneBg[absenceTone[k]])}>{v}</span>{t(`absenceType.${k}`)}</span>)}
        <span className="inline-flex items-center gap-1.5"><span className="h-5 w-5 rounded bg-info-soft" />{t("planning.holiday")}</span>
        <span className="inline-flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5 text-danger" />{t("planning.legendViolation")}</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-5 w-5 rounded ring-2 ring-inset ring-warning" aria-hidden />{t("planningWishes.legend")}</span>
      </div>
      {data.rows.length === 0 && <p className="px-4 pb-4 text-sm text-muted">{t("planning.noMembers")}</p>}
      {pendingWishes.length > 0 && (
        <div className="border-t border-border">
          <h3 className="px-4 pt-4 text-sm font-semibold">{t("planningWishes.title")}</h3>
          <ul className="divide-y divide-border">
            {pendingWishes.map(({ row, w }) => (
              <li key={w.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{row.firstName} {row.lastName}</span>
                  <span className="ms-2 tabular text-muted">{fmtDate(w.date)}</span>
                  {w.note && <span className="ms-2 text-muted">— {w.note}</span>}
                </span>
                {w.date >= data.today && (
                  <ActionDialog label={t("planningWishes.decline")} title={t("planningWishes.declineTitle")} description={t("planningWishes.declineHint")}
                    action={refuseRestWish} hidden={{ id: w.id }} confirmLabel={t("planningWishes.decline")} variant="ghost" />
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}

function SaveWithReason({ payload, refFields, disabled }: { payload: string; refFields: React.ReactNode; disabled: boolean }) {
  const t = useTranslations();
  return (
    <Dialog title={t("planning.editValidated")} description={t("planning.editValidatedHint")} size="sm"
      trigger={(open) => <Button size="sm" onClick={open} disabled={disabled}><Save className="h-4 w-4" />{t("common.save")}</Button>}>
      <ReasonForm payload={payload} refFields={refFields} />
    </Dialog>
  );
}
function ReasonForm({ payload, refFields }: { payload: string; refFields: React.ReactNode }) {
  const { close } = useDialog();
  const t = useTranslations();
  return (
    <ActionForm action={saveRest} onSuccess={close} className="flex flex-col gap-4">
      {refFields}<input type="hidden" name="rest" value={payload} />
      <FormField name="reason" label={t("common.reason")} required><Textarea id="reason" name="reason" required maxLength={300} /></FormField>
      <div className="flex justify-end gap-2"><Button variant="secondary" onClick={close}>{t("common.cancel")}</Button><SubmitButton>{t("common.save")}</SubmitButton></div>
    </ActionForm>
  );
}
