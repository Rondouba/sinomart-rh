"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Select } from "@/components/ui/field";
import { buttonClass } from "@/components/ui/button";

export function PlanningNav({ teams, teamId, monthLabel, prevHref, nextHref, month }: {
  teams: { id: string; label: string }[]; teamId: string; monthLabel: string; prevHref: string; nextHref: string; month: string;
}) {
  const router = useRouter();
  const t = useTranslations("common");
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 no-print">
      <Select value={teamId} onChange={(e) => router.push(`/planning?team=${e.target.value}&month=${month}`)} className="w-auto min-w-[220px]" aria-label={t("team")}>
        {teams.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
      </Select>
      <div className="flex items-center gap-1 rounded-lg border border-border bg-surface p-1">
        <Link href={prevHref} className={buttonClass("ghost", "icon")} aria-label={t("previous")}><ChevronLeft className="h-4 w-4 rtl:rotate-180" /></Link>
        <span className="min-w-[140px] text-center text-sm font-semibold">{monthLabel}</span>
        <Link href={nextHref} className={buttonClass("ghost", "icon")} aria-label={t("next")}><ChevronRight className="h-4 w-4 rtl:rotate-180" /></Link>
      </div>
    </div>
  );
}
