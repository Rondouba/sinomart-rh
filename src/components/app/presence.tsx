import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { elapsed, isOnline } from "@/lib/presence";

const STATUS_TONE: Record<string, string> = {
  AVAILABLE: "", MEETING: "text-warning", MISSION: "text-info", ABSENT: "text-danger",
};

/** Point de présence : vert si la personne est en ligne, gris sinon. */
export function PresenceDot({ lastSeenAt, status, className }: { lastSeenAt: Date | string | null; status?: string; className?: string }) {
  const t = useTranslations("presence");
  const online = isOnline(lastSeenAt);
  const label = online ? t("online") : t("offline");
  return (
    <span className={cn("relative inline-flex h-2.5 w-2.5 shrink-0 rounded-full ring-2 ring-surface", online ? "bg-success" : "bg-muted/50", className)}
      role="img" aria-label={status && status !== "AVAILABLE" ? `${label} · ${t(`status.${status}`)}` : label} title={label} />
  );
}

/** Libellé complet : « En ligne », « Hors ligne · vu il y a 5 min », plus le statut déclaré. */
export function PresenceLabel({ lastSeenAt, status, note }: { lastSeenAt: Date | string | null; status?: string; note?: string | null }) {
  const t = useTranslations("presence");
  const online = isOnline(lastSeenAt);
  const e = elapsed(lastSeenAt);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-1.5 text-xs">
      <PresenceDot lastSeenAt={lastSeenAt} />
      <span className={online ? "font-medium text-success" : "text-muted"}>
        {online ? t("online") : e ? t("seenAgo", { n: e.n, unit: e.unit }) : t("offline")}
      </span>
      {status && status !== "AVAILABLE" && <span className={cn("font-medium", STATUS_TONE[status])}>· {t(`status.${status}`)}</span>}
      {note && <span className="text-muted">— {note}</span>}
    </span>
  );
}
