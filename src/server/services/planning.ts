import "server-only";
import { and, asc, between, eq, gte, inArray, isNotNull, isNull, lte, ne, or, sql } from "drizzle-orm";
import { db, schema, type Tx } from "@/server/db";
import { AppError, canAccessTeam, isAdmin } from "@/server/auth/rbac";
import type { CurrentUser } from "@/server/auth/session";
import { audit } from "./audit";
import { wishesForPlanning } from "./self-service";
import { notifyAdmins, notifyUsers, teamLeaderUserIds } from "./notifications";
import { getSettings } from "./settings";
import {
  addDays, civilWeeksOfMonth, daysInMonth, iso, monthDays, monthlyQuota, shiftMonth, todayNdjamena, weekday, weeklyRestViolations, type ISODate,
  visibleAbsenceType,
} from "./rules";

type Q = Tx | typeof db;

async function teamMembers(q: Q, teamId: string, from: ISODate) {
  return q.select({
    id: schema.employees.id, firstName: schema.employees.firstName, lastName: schema.employees.lastName, matricule: schema.employees.matricule,
    role: schema.employees.role, hireDate: schema.employees.hireDate, exitDate: schema.employees.exitDate, positionId: schema.employees.positionId, restWeekday: schema.employees.restWeekday,
  }).from(schema.employees)
    .where(and(eq(schema.employees.teamId, teamId), or(ne(schema.employees.status, "LEFT"), gte(schema.employees.exitDate, from))))
    .orderBy(asc(schema.employees.role), asc(schema.employees.lastName));
}

async function scheduleOf(q: Q, teamId: string, y: number, m: number) {
  const [s] = await q.select().from(schema.schedules)
    .where(and(eq(schema.schedules.teamId, teamId), eq(schema.schedules.year, y), eq(schema.schedules.month, m)));
  return s ?? null;
}

/**
 * Crée au besoin le planning du mois puis verrouille sa ligne jusqu'à la fin de la transaction :
 * deux saisies, ou une saisie et une validation, ne peuvent plus se croiser.
 */
async function lockSchedule(tx: Tx, teamId: string, y: number, m: number, create = true) {
  if (create) await tx.insert(schema.schedules).values({ teamId, year: y, month: m, status: "DRAFT" }).onConflictDoNothing();
  const [s] = await tx.select().from(schema.schedules)
    .where(and(eq(schema.schedules.teamId, teamId), eq(schema.schedules.year, y), eq(schema.schedules.month, m))).for("update");
  return s as typeof s | undefined;
}

/** Contrôle RG01 pour chaque employé de l'équipe, en tenant compte des mois voisins déjà planifiés. */
async function violationsFor(q: Q, teamId: string, y: number, m: number, members: Awaited<ReturnType<typeof teamMembers>>, restOverride?: Map<string, Set<ISODate>>) {
  const weeks = civilWeeksOfMonth(y, m);
  const from = weeks[0].start, to = weeks[weeks.length - 1].end;
  const prev = shiftMonth(y, m, -1), next = shiftMonth(y, m, 1);
  const [ps, ns] = await Promise.all([scheduleOf(q, teamId, prev.y, prev.m), scheduleOf(q, teamId, next.y, next.m)]);
  const monthPrefix = `${y}-${String(m).padStart(2, "0")}`;
  const known = (d: ISODate) => d.startsWith(monthPrefix)
    || (Boolean(ps) && d < monthPrefix) || (Boolean(ns) && d > monthPrefix);
  const ids = members.map((e) => e.id);
  const [rows, fullAbs] = ids.length ? await Promise.all([
    q.select().from(schema.restDays).where(and(inArray(schema.restDays.employeeId, ids), between(schema.restDays.date, from, to))),
    q.select({ employeeId: schema.absences.employeeId, date: schema.absences.date }).from(schema.absences)
      .where(and(inArray(schema.absences.employeeId, ids), between(schema.absences.date, from, to), sql`${schema.absences.amount} >= 1`)),
  ]) : [[], []];
  const out: Record<string, { start: ISODate; end: ISODate }[]> = {};
  for (const e of members) {
    const rest = new Set(rows.filter((r) => r.employeeId === e.id).map((r) => r.date));
    const ov = restOverride?.get(e.id);
    if (ov) { for (const d of [...rest]) if (d.startsWith(monthPrefix)) rest.delete(d); for (const d of ov) rest.add(d); }
    const absent = new Set(fullAbs.filter((a) => a.employeeId === e.id).map((a) => a.date));
    const v = weeklyRestViolations(y, m, rest, known, e.hireDate, e.exitDate ?? undefined, absent);
    if (v.length) out[e.id] = v;
  }
  return out;
}

export async function getPlanning(user: CurrentUser, teamId: string, y: number, m: number) {
  if (!(await canAccessTeam(user, teamId))) throw new AppError("errors.forbidden");
  const [team] = await db.select({ t: schema.teams, positionCode: schema.positions.code, positionName: schema.positions.name, minStaff: schema.positions.minStaff })
    .from(schema.teams).innerJoin(schema.positions, eq(schema.positions.id, schema.teams.positionId)).where(eq(schema.teams.id, teamId));
  if (!team) throw new AppError("errors.notFound");
  const first = iso(y, m, 1), last = iso(y, m, daysInMonth(y, m));
  const days = monthDays(y, m);
  const members = await teamMembers(db, teamId, first);
  const ids = members.map((e) => e.id);
  const [rest, absences, holidays, schedule, settings, violations, wishes] = await Promise.all([
    ids.length ? db.select().from(schema.restDays).where(and(inArray(schema.restDays.employeeId, ids), between(schema.restDays.date, first, last))) : [],
    ids.length ? db.select({ employeeId: schema.absences.employeeId, date: schema.absences.date, type: schema.absences.type, amount: schema.absences.amount, requestId: schema.absences.requestId })
      .from(schema.absences).where(and(inArray(schema.absences.employeeId, ids), between(schema.absences.date, first, last))) : [],
    db.select().from(schema.holidays).where(between(schema.holidays.date, first, last)),
    scheduleOf(db, teamId, y, m),
    getSettings(),
    violationsFor(db, teamId, y, m, members),
    wishesForPlanning(ids, first, last),
  ]);
  const holidaysOff = new Set(holidays.filter((h) => h.isOff).map((h) => h.date));

  // Effectif minimum par poste (RG07) : calculé sur toutes les équipes du poste.
  const posEmployees = await db.select({ id: schema.employees.id, hireDate: schema.employees.hireDate, exitDate: schema.employees.exitDate })
    .from(schema.employees)
    .where(and(eq(schema.employees.positionId, team.t.positionId), or(ne(schema.employees.status, "LEFT"), gte(schema.employees.exitDate, first))));
  const posIds = posEmployees.map((e) => e.id);
  const [posRest, posAbs] = posIds.length ? await Promise.all([
    db.select().from(schema.restDays).where(and(inArray(schema.restDays.employeeId, posIds), between(schema.restDays.date, first, last))),
    db.select({ employeeId: schema.absences.employeeId, date: schema.absences.date, amount: schema.absences.amount }).from(schema.absences)
      .where(and(inArray(schema.absences.employeeId, posIds), between(schema.absences.date, first, last))),
  ]) : [[], []];
  const staffing: Record<ISODate, number> = {};
  for (const d of days) {
    const present = posEmployees.filter((e) => e.hireDate <= d && (!e.exitDate || e.exitDate >= d)).length;
    const off = posRest.filter((r) => r.date === d).length + posAbs.filter((a) => a.date === d && Number(a.amount) >= 1).length;
    staffing[d] = holidaysOff.has(d) ? present : present - off;
  }
  const understaffed = team.minStaff > 0 ? days.filter((d) => !holidaysOff.has(d) && staffing[d] < team.minStaff) : [];

  const today = todayNdjamena();
  const admin = isAdmin(user.role);
  const status = schedule?.status ?? null;
  const canEdit = admin || ((status === null || status === "DRAFT" || status === "RETURNED") && last >= today);
  const rows = members.map((e) => {
    const r = new Set(rest.filter((x) => x.employeeId === e.id).map((x) => x.date));
    // RG05 / RG46 — sans repos posé, le jour de repos habituel est proposé sur chaque semaine du mois (à enregistrer par le chef).
    const suggestedRest = canEdit && r.size === 0 && e.restWeekday
      ? days.filter((d) => weekday(d) + 1 === e.restWeekday && d >= e.hireDate && (!e.exitDate || d <= e.exitDate) && (admin || d >= today)
        && !absences.some((a) => a.employeeId === e.id && a.date === d))
      : [];
    const abs = absences.filter((a) => a.employeeId === e.id);
    const q = monthlyQuota(y, m, r, holidaysOff, e.hireDate, e.exitDate);
    const absent = abs.reduce((s, a) => s + Number(a.amount), 0);
    return {
      ...e, rest: [...r], suggestedRest, absences: abs.map((a) => ({ date: a.date, type: visibleAbsenceType(a.type, isAdmin(user.role)), amount: Number(a.amount), fromRequest: a.requestId !== null })),
      quota: q.quota, restCount: q.rest, absent, balance: q.quota - absent,
      violations: violations[e.id] ?? [], restMismatch: r.size !== settings.restDaysPerMonth,
      wishes: wishes.filter((w) => w.employeeId === e.id && w.status !== "DECLINED").map((w) => ({ id: w.id, date: w.date, note: w.note, status: w.status })),
    };
  });

  return {
    team: { id: team.t.id, name: team.t.name, positionCode: team.positionCode, positionName: team.positionName, minStaff: team.minStaff },
    y, m, days, today, holidays, schedule, rows, understaffed, staffing, canEdit,
    canSubmit: !admin && (status === null || status === "DRAFT" || status === "RETURNED"),
    canValidate: admin && status !== "VALIDATED",
    restTarget: settings.restDaysPerMonth,
    weekdayOf: Object.fromEntries(days.map((d) => [d, weekday(d)])),
  };
}

/** Enregistre les repos du mois pour l'équipe (F503, RG05, RG06). */
export async function saveRestDays(user: CurrentUser, teamId: string, y: number, m: number, input: Record<string, string[]>, reason: string | null) {
  if (!(await canAccessTeam(user, teamId))) throw new AppError("errors.forbidden");
  const admin = isAdmin(user.role);
  const first = iso(y, m, 1), last = iso(y, m, daysInMonth(y, m));
  const today = todayNdjamena();
  await db.transaction(async (tx) => {
    // Le planning existant est verrouillé ; il n'est créé que s'il y a réellement des changements.
    const existing = await lockSchedule(tx, teamId, y, m, false);
    const status = existing?.status ?? null;
    if (!admin && status !== null && status !== "DRAFT" && status !== "RETURNED") throw new AppError("errors.scheduleLocked");
    if (admin && status === "VALIDATED" && !reason) throw new AppError("errors.reasonRequired");
    const members = await teamMembers(tx, teamId, first);
    const memberIds = new Set(members.map((e) => e.id));
    const current = members.length ? await tx.select().from(schema.restDays)
      .where(and(inArray(schema.restDays.employeeId, [...memberIds]), between(schema.restDays.date, first, last))) : [];
    const absences = members.length ? await tx.select({ employeeId: schema.absences.employeeId, date: schema.absences.date, requestId: schema.absences.requestId, amount: schema.absences.amount })
      .from(schema.absences).where(and(inArray(schema.absences.employeeId, [...memberIds]), between(schema.absences.date, first, last))) : [];

    const toAdd: { employeeId: string; date: string }[] = [];
    const toRemove: { employeeId: string; date: string }[] = [];
    for (const [employeeId, dates] of Object.entries(input)) {
      if (!memberIds.has(employeeId)) throw new AppError("errors.forbidden");
      const wanted = new Set(dates.filter((d) => d >= first && d <= last));
      const had = new Set(current.filter((r) => r.employeeId === employeeId).map((r) => r.date));
      for (const d of wanted) if (!had.has(d)) toAdd.push({ employeeId, date: d });
      for (const d of had) if (!wanted.has(d)) toRemove.push({ employeeId, date: d });
    }
    const changed = [...toAdd, ...toRemove];
    if (!changed.length) return;
    if (!admin && changed.some((c) => c.date < today)) throw new AppError("errors.pastDateLocked");
    // Un repos posé sur un jour de demande accordée (congé saisi avant le planning) remplace ce jour :
    // il est retiré de la demande et n'est plus décompté. Les autres absences (non justifiées, mises à pied) restent intouchables.
    const converted: { employeeId: string; date: string; requestId: string }[] = [];
    for (const a of toAdd) {
      const ab = absences.find((x) => x.employeeId === a.employeeId && x.date === a.date);
      if (!ab) continue;
      if (!ab.requestId) throw new AppError("errors.restOnAbsence");
      converted.push({ employeeId: a.employeeId, date: a.date, requestId: ab.requestId });
    }
    // Retirer un repos au milieu d'un congé accordé laisserait un jour ni travaillé ni décompté.
    if (toRemove.length) {
      const approved = await tx.select({ employeeId: schema.requests.employeeId, startDate: schema.requests.startDate, endDate: schema.requests.endDate })
        .from(schema.requests).where(and(inArray(schema.requests.employeeId, [...new Set(toRemove.map((r) => r.employeeId))]),
          eq(schema.requests.status, "APPROVED"), lte(schema.requests.startDate, last), gte(schema.requests.endDate, first)));
      if (toRemove.some((r) => approved.some((q) => q.employeeId === r.employeeId && r.date >= q.startDate && r.date <= q.endDate))) {
        throw new AppError("errors.restInLeave");
      }
    }
    for (const c of converted) {
      const [ab] = await tx.delete(schema.absences).where(and(eq(schema.absences.employeeId, c.employeeId), eq(schema.absences.date, c.date), isNotNull(schema.absences.requestId))).returning();
      if (ab) await tx.update(schema.requests).set({ days: sql`greatest(${schema.requests.days} - ${ab.amount}, 0)`, updatedAt: new Date() }).where(eq(schema.requests.id, c.requestId));
    }

    for (const r of toRemove) await tx.delete(schema.restDays).where(and(eq(schema.restDays.employeeId, r.employeeId), eq(schema.restDays.date, r.date)));
    if (toAdd.length) await tx.insert(schema.restDays).values(toAdd).onConflictDoNothing();
    // Un souhait de repos exaucé passe à « accepté » ; un souhait dont le repos est retiré redevient « en attente ».
    for (const a of toAdd) {
      await tx.update(schema.restWishes).set({ status: "ACCEPTED", decidedBy: user.id, decidedAt: new Date() })
        .where(and(eq(schema.restWishes.employeeId, a.employeeId), eq(schema.restWishes.date, a.date)));
    }
    for (const r of toRemove) {
      await tx.update(schema.restWishes).set({ status: "PENDING", decidedBy: null, decidedAt: null })
        .where(and(eq(schema.restWishes.employeeId, r.employeeId), eq(schema.restWishes.date, r.date), eq(schema.restWishes.status, "ACCEPTED")));
    }
    const schedule = existing ?? (await lockSchedule(tx, teamId, y, m))!;
    await tx.update(schema.schedules).set({ updatedAt: new Date() }).where(eq(schema.schedules.id, schedule.id));
    await audit(tx, user, { action: "schedule.restDays", entity: "schedule", entityId: `${teamId}:${y}-${m}`,
      after: { added: toAdd, removed: toRemove, convertedFromLeave: converted, reason } });
  });
}

async function assertNoViolations(tx: Tx, teamId: string, y: number, m: number) {
  const members = await teamMembers(tx, teamId, iso(y, m, 1));
  const v = await violationsFor(tx, teamId, y, m, members);
  if (Object.keys(v).length) throw new AppError("errors.weeklyRestMissing");
}

export async function submitSchedule(user: CurrentUser, teamId: string, y: number, m: number) {
  if (!(await canAccessTeam(user, teamId))) throw new AppError("errors.forbidden");
  await db.transaction(async (tx) => {
    const s = await lockSchedule(tx, teamId, y, m, false);
    if (!s) throw new AppError("errors.scheduleEmpty");
    if (s.status === "SUBMITTED" || s.status === "VALIDATED") throw new AppError("errors.scheduleLocked");
    await assertNoViolations(tx, teamId, y, m);
    await tx.update(schema.schedules).set({ status: "SUBMITTED", submittedBy: user.id, submittedAt: new Date(), updatedAt: new Date() }).where(eq(schema.schedules.id, s.id));
    const [team] = await tx.select({ name: schema.teams.name }).from(schema.teams).where(eq(schema.teams.id, teamId));
    await notifyAdmins(tx, "scheduleSubmitted", { team: team.name, month: `${String(m).padStart(2, "0")}/${y}` }, `/planning?team=${teamId}&month=${y}-${String(m).padStart(2, "0")}`, user.id);
    await audit(tx, user, { action: "schedule.submit", entity: "schedule", entityId: s.id });
  });
}

export async function decideSchedule(user: CurrentUser, teamId: string, y: number, m: number, decision: "VALIDATED" | "RETURNED", comment: string | null) {
  await db.transaction(async (tx) => {
    // Un administrateur peut valider directement un planning jamais soumis : il est alors créé.
    const s = (await lockSchedule(tx, teamId, y, m, decision === "VALIDATED"))!;
    if (!s) throw new AppError("errors.scheduleEmpty");
    if (s.status === "VALIDATED" && decision === "VALIDATED") return;
    // Seul un planning soumis peut être renvoyé ; une seconde décision simultanée est refusée.
    if (decision === "RETURNED" && s.status !== "SUBMITTED") throw new AppError("errors.scheduleLocked");
    if (decision === "RETURNED" && !comment) throw new AppError("errors.reasonRequired");
    if (decision === "VALIDATED") await assertNoViolations(tx, teamId, y, m);
    await tx.update(schema.schedules).set({
      status: decision, comment, updatedAt: new Date(),
      ...(decision === "VALIDATED" ? { validatedBy: user.id, validatedAt: new Date() } : {}),
    }).where(eq(schema.schedules.id, s.id));
    const [team] = await tx.select({ name: schema.teams.name }).from(schema.teams).where(eq(schema.teams.id, teamId));
    await notifyUsers(tx, await teamLeaderUserIds(tx, teamId), decision === "VALIDATED" ? "scheduleValidated" : "scheduleReturned",
      { team: team.name, month: `${String(m).padStart(2, "0")}/${y}` }, `/planning?team=${teamId}&month=${y}-${String(m).padStart(2, "0")}`);
    await audit(tx, user, { action: decision === "VALIDATED" ? "schedule.validate" : "schedule.return", entity: "schedule", entityId: s.id, after: { comment } });
  });
}

/** F506 — reprend, pour chaque employé, les jours de la semaine de repos du mois précédent. */
export async function copyPreviousMonth(user: CurrentUser, teamId: string, y: number, m: number) {
  const prev = shiftMonth(y, m, -1);
  const members = await teamMembers(db, teamId, iso(y, m, 1));
  const ids = members.map((e) => e.id);
  if (!ids.length) return;
  const first = iso(y, m, 1), last = iso(y, m, daysInMonth(y, m));
  const [prevRest, curAbs, curRest, leaves] = await Promise.all([
    db.select().from(schema.restDays)
      .where(and(inArray(schema.restDays.employeeId, ids), gte(schema.restDays.date, iso(prev.y, prev.m, 1)), lte(schema.restDays.date, iso(prev.y, prev.m, daysInMonth(prev.y, prev.m))))),
    db.select({ employeeId: schema.absences.employeeId, date: schema.absences.date }).from(schema.absences)
      .where(and(inArray(schema.absences.employeeId, ids), gte(schema.absences.date, first), lte(schema.absences.date, last))),
    db.select().from(schema.restDays).where(and(inArray(schema.restDays.employeeId, ids), between(schema.restDays.date, first, last))),
    db.select({ employeeId: schema.requests.employeeId, startDate: schema.requests.startDate, endDate: schema.requests.endDate }).from(schema.requests)
      .where(and(inArray(schema.requests.employeeId, ids), eq(schema.requests.status, "APPROVED"), lte(schema.requests.startDate, last), gte(schema.requests.endDate, first))),
  ]);
  const today = todayNdjamena();
  const admin = isAdmin(user.role);
  const input: Record<string, string[]> = {};
  for (const e of members) {
    const counts = new Map<number, number>();
    for (const r of prevRest.filter((x) => x.employeeId === e.id)) counts.set(weekday(r.date), (counts.get(weekday(r.date)) ?? 0) + 1);
    // Le jour de repos habituel de la fiche prime sur celui du mois précédent.
    const best = e.restWeekday ? e.restWeekday - 1 : [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    // Seuls les jours encore modifiables sont repris (pas de date passée pour un chef, pas de jour d'absence).
    input[e.id] = best === undefined ? [] : monthDays(y, m).filter((d) => weekday(d) === best
      && (admin || d >= today) && !curAbs.some((a) => a.employeeId === e.id && a.date === d));
    // Les repos déjà posés et non modifiables (dates passées, jours compris dans un congé accordé) sont conservés.
    const keep = curRest.filter((r) => r.employeeId === e.id
      && ((!admin && r.date < today) || leaves.some((l) => l.employeeId === e.id && r.date >= l.startDate && r.date <= l.endDate)))
      .map((r) => r.date);
    input[e.id] = [...new Set([...input[e.id], ...keep])];
  }
  await saveRestDays(user, teamId, y, m, input, isAdmin(user.role) ? "copy" : null);
}

export async function teamsForPlanning(user: CurrentUser) {
  const all = await db.select({ id: schema.teams.id, name: schema.teams.name, positionCode: schema.positions.code, positionName: schema.positions.name })
    .from(schema.teams).innerJoin(schema.positions, eq(schema.positions.id, schema.teams.positionId))
    .where(eq(schema.teams.isActive, true)).orderBy(asc(schema.positions.id), asc(schema.teams.name));
  if (isAdmin(user.role)) return all;
  const out = [];
  for (const t of all) if (await canAccessTeam(user, t.id)) out.push(t);
  return out;
}
void addDays; void isNull;
