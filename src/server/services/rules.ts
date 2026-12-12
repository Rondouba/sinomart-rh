// Règles de gestion pures (sans accès aux données) : testées unitairement dans tests/rules.test.ts.
// Toutes les dates sont des chaînes ISO « AAAA-MM-JJ » interprétées en calendrier civil.

export type ISODate = string;

const pad = (n: number) => String(n).padStart(2, "0");
export const iso = (y: number, m: number, d: number): ISODate => `${y}-${pad(m)}-${pad(d)}`;
export const parse = (d: ISODate) => {
  const [y, m, day] = d.split("-").map(Number);
  return { y, m, d: day };
};
const toUTC = (d: ISODate) => {
  const p = parse(d);
  return Date.UTC(p.y, p.m - 1, p.d);
};
const fromUTC = (t: number): ISODate => {
  const x = new Date(t);
  return iso(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate());
};
export const addDays = (d: ISODate, n: number) => fromUTC(toUTC(d) + n * 86400000);
export const daysInMonth = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
/** 0 = lundi … 6 = dimanche */
export const weekday = (d: ISODate) => (new Date(toUTC(d)).getUTCDay() + 6) % 7;
export const diffDays = (a: ISODate, b: ISODate) => Math.round((toUTC(b) - toUTC(a)) / 86400000);
export const isValidISO = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && fromUTC(toUTC(d)) === d;

export function eachDay(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}
export const monthDays = (y: number, m: number) => eachDay(iso(y, m, 1), iso(y, m, daysInMonth(y, m)));
export const monthKey = (d: ISODate) => d.slice(0, 7);
export const shiftMonth = (y: number, m: number, delta: number) => {
  const t = y * 12 + (m - 1) + delta;
  return { y: Math.floor(t / 12), m: (t % 12) + 1 };
};

/** Semaines civiles (lundi-dimanche) qui touchent le mois. */
export function civilWeeksOfMonth(y: number, m: number): { start: ISODate; end: ISODate }[] {
  const first = iso(y, m, 1);
  const last = iso(y, m, daysInMonth(y, m));
  const weeks: { start: ISODate; end: ISODate }[] = [];
  for (let s = addDays(first, -weekday(first)); s <= last; s = addDays(s, 7)) weeks.push({ start: s, end: addDays(s, 6) });
  return weeks;
}

/**
 * RG01 — au moins un repos par semaine civile.
 * `rest` contient les repos connus (mois concerné et, si planifiés, mois adjacents).
 * `known(d)` indique si le jour d appartient à un planning connu ; une semaine dont une partie
 * n'est pas encore planifiée n'est pas déclarée en infraction (elle sera contrôlée avec le mois voisin).
 */
export function weeklyRestViolations(
  y: number, m: number, rest: Set<ISODate>, known: (d: ISODate) => boolean, activeFrom?: ISODate, activeTo?: ISODate,
  absent: Set<ISODate> = new Set(),
): { start: ISODate; end: ISODate }[] {
  return civilWeeksOfMonth(y, m).filter(({ start, end }) => {
    const days = eachDay(start, end).filter((d) => (!activeFrom || d >= activeFrom) && (!activeTo || d <= activeTo));
    if (days.length < 7) return false; // embauche ou sortie en cours de semaine
    // Un jour de repos, ou une absence d'une journée entière (congé, maladie…), suffit : la personne ne travaille pas 7 jours sur 7.
    if (days.some((d) => rest.has(d) || absent.has(d))) return false;
    return days.every(known);
  });
}

/**
 * RG03 — quota = jours du mois − repos planifiés − jours fériés chômés (hors jours de repos).
 * Pour une embauche ou une sortie en cours de mois, seuls les jours de présence au contrat comptent.
 */
export function monthlyQuota(y: number, m: number, rest: Set<ISODate>, holidaysOff: Set<ISODate>, activeFrom?: ISODate, activeTo?: ISODate | null) {
  const days = monthDays(y, m).filter((d) => (!activeFrom || d >= activeFrom) && (!activeTo || d <= activeTo));
  const restCount = days.filter((d) => rest.has(d)).length;
  const holidayCount = days.filter((d) => holidaysOff.has(d) && !rest.has(d)).length;
  return { days: days.length, rest: restCount, holidays: holidayCount, quota: days.length - restCount - holidayCount };
}

/**
 * RG10/RG11 — jours décomptés d'une demande : seuls les jours de travail prévus.
 * Retourne la quantité par date (1 ou 0,5) et le total, réparti par mois.
 */
export function countRequestDays(
  start: ISODate, end: ISODate, halfDay: boolean, rest: Set<ISODate>, holidaysOff: Set<ISODate>,
) {
  if (end < start) throw new Error("INVALID_RANGE");
  if (halfDay && start !== end) throw new Error("HALF_DAY_SINGLE");
  const perDate: { date: ISODate; amount: number }[] = [];
  for (const d of eachDay(start, end)) {
    if (rest.has(d) || holidaysOff.has(d)) continue;
    perDate.push({ date: d, amount: halfDay ? 0.5 : 1 });
  }
  const byMonth: Record<string, number> = {};
  for (const p of perDate) byMonth[monthKey(p.date)] = (byMonth[monthKey(p.date)] ?? 0) + p.amount;
  return { perDate, total: perDate.reduce((s, p) => s + p.amount, 0), byMonth };
}

/** RG19 — solde indicatif de congé annuel : 2 jours par mois complet de service, moins les congés pris. */
export function indicativeLeaveBalance(hireDate: ISODate, today: ISODate, taken: number) {
  const h = parse(hireDate), t = parse(today);
  let months = (t.y - h.y) * 12 + (t.m - h.m);
  // Embauche le 31 : le mois est complet le dernier jour d'un mois plus court (28, 29 ou 30).
  if (t.d < Math.min(h.d, daysInMonth(t.y, t.m))) months -= 1;
  months = Math.max(0, months);
  return { acquired: months * 2, taken, balance: months * 2 - taken };
}

/** RG09 — une régularisation est recevable dans le délai paramétré après le premier jour d'absence. */
export function regularizationAllowed(start: ISODate, nowMs: number, hours: number) {
  const startMs = toUTC(start) - 3600000; // début du jour à N'Djamena (UTC+1)
  return nowMs - startMs <= (hours + 24) * 3600000;
}

/** Jour courant à N'Djamena (UTC+1, sans heure d'été). */
export function todayNdjamena(nowMs = Date.now()): ISODate {
  return fromUTC(nowMs + 3600000 - ((nowMs + 3600000) % 86400000));
}

/**
 * RG25 — le chef d'équipe est prévenu d'une indisponibilité « sans le motif » :
 * les absences de nature disciplinaire lui sont présentées comme « Indisponible ».
 */
const DISCIPLINARY_ABSENCES = new Set(["SUSPENSION", "UNJUSTIFIED"]);
export function visibleAbsenceType(type: string, admin: boolean): string {
  return admin || !DISCIPLINARY_ABSENCES.has(type) ? type : "UNAVAILABLE";
}

/** Nombre de mois, à partir du mois en cours, sur lesquels le repos hebdomadaire de la fiche est posé. */
export const REST_HORIZON_MONTHS = 24;

/** Dernier jour du mois situé `months` mois après celui de `today`. */
export function horizonEnd(today: ISODate, months = REST_HORIZON_MONTHS): ISODate {
  const s = shiftMonth(Number(today.slice(0, 4)), Number(today.slice(5, 7)), months - 1);
  return iso(s.y, s.m, daysInMonth(s.y, s.m));
}

/** Jours de [from, to] tombant sur `restWeekday` (1 = lundi … 7 = dimanche), hors jours bloqués. */
export function weeklyRestDates(restWeekday: number, from: ISODate, to: ISODate, blocked: Set<ISODate> = new Set()): ISODate[] {
  if (from > to) return [];
  return eachDay(from, to).filter((d) => weekday(d) + 1 === restWeekday && !blocked.has(d));
}
