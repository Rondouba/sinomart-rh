import type { Tone } from "@/components/ui/badge";

export const requestTone: Record<string, Tone> = { PENDING: "warning", APPROVED: "success", REJECTED: "danger", CANCELLED: "neutral" };
export const wishTone: Record<string, Tone> = { PENDING: "warning", ACCEPTED: "success", DECLINED: "neutral" };
export const scheduleTone: Record<string, Tone> = { DRAFT: "neutral", SUBMITTED: "info", VALIDATED: "success", RETURNED: "warning" };
export const statusTone: Record<string, Tone> = { ACTIVE: "success", SUSPENDED: "warning", LEFT: "neutral" };
export const absenceTone: Record<string, Tone> = {
  PERSONAL: "primary", FAMILY_EVENT: "info", SICKNESS: "warning", ANNUAL_LEAVE: "success", UNJUSTIFIED: "danger", SUSPENSION: "danger", UNAVAILABLE: "neutral",
};
/** Nom affiché d'un poste : traduction pour les postes standards, sinon le nom saisi. */
export const positionLabel = (t: (k: string) => string, has: (k: string) => boolean, code: string | null, name: string | null) =>
  code === null ? t("employees.noPosition") : has(`positions.${code}`) ? t(`positions.${code}`) : (name ?? code);
