import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export const cn = (...inputs: ClassValue[]) => twMerge(clsx(inputs));

/** Date ISO → JJ/MM/AAAA, identique côté serveur et navigateur (pas d'écart à l'hydratation). */
export function fmtDate(d: string | Date | null | undefined) {
  if (!d) return "—";
  const s = typeof d === "string" ? d.slice(0, 10) : isoInNdjamena(d);
  const [y, m, day] = s.split("-");
  return `${day}/${m}/${y}`;
}
export function fmtDateTime(d: Date | string | null | undefined) {
  if (!d) return "—";
  const t = typeof d === "string" ? new Date(d) : d;
  const local = new Date(t.getTime() + 3600000);
  const hh = String(local.getUTCHours()).padStart(2, "0");
  const mm = String(local.getUTCMinutes()).padStart(2, "0");
  return `${fmtDate(t)} ${hh}:${mm}`;
}
function isoInNdjamena(d: Date) {
  const local = new Date(d.getTime() + 3600000);
  return local.toISOString().slice(0, 10);
}
export const fmtNum = (n: number | string) => {
  const v = typeof n === "string" ? Number(n) : n;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};
export const initials = (first: string, last: string) => `${first.charAt(0)}${last.charAt(0)}`.toUpperCase();
