import "server-only";
import { and, asc, between, eq, gte, inArray, isNull, lte, ne, or } from "drizzle-orm";
import { db, schema, type Tx } from "@/server/db";
import { AppError, canAccessTeam, isAdmin } from "@/server/auth/rbac";
import type { CurrentUser } from "@/server/auth/session";
import { audit } from "./audit";
import { notifyAdmins, notifyUsers, teamLeaderUserIds } from "./notifications";
import { getSettings } from "./settings";
import {
  addDays, civilWeeksOfMonth, daysInMonth, iso, monthDays, monthlyQuota, shiftMonth, todayNdjamena, weekday, weeklyRestViolations, type ISODate,
} from "./rules";

type Q = Tx | typeof db;

async function teamMembers(q: Q, teamId: string, from: ISODate) {
  return q.select({
    id: schema.employees.id, firstName: schema.employees.firstName, lastName: schema.employees.lastName, matricule: schema.employees.matricule,
    role: schema.employees.role, hireDate: schema.employees.hireDate, exitDate: schema.employees.exitDate, positionId: schema.employees.positionId,
  }).from(schema.employees)
    .where(and(eq(schema.employees.teamId, teamId), or(ne(schema.employees.status, "LEFT"), gte(schema.employees.exitDate, from))))
    .orderBy(asc(schema.employees.role), asc(schema.employees.lastName));
}

async function scheduleOf(q: Q, teamId: string, y: number, m: number) {
  const [s] = await q.select().from(schema.schedules)
    .where(and(eq(schema.schedules.teamId, teamId), eq(schema.schedules.year, y), eq(schema.schedules.month, m)));
  return s ?? null;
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
  const rows = members.length ? await q.select().from(schema.restDays)
    .where(and(inArray(schema.restDays.employeeId, members.map((e) => e.id)), between(schema.restDays.date, from, to))) : [];
  const out: Record<string, { start: ISODate; end: ISODate }[]> = {};
  for (const e of members) {
    const rest = new Set(rows.filter((r) => r.employeeId === e.id).map((r) => r.date));
    const ov = restOverride?.get(e.id);
    if (ov) { for (const d of [...rest]) if (d.startsWith(monthPrefix)) rest.delete(d); for (const d of ov) rest.add(d); }
    const v = weeklyRestViolations(y, m, rest, known, e.hireDate, e.exitDate ?? undefined);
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
  const [rest, absences, holidays, schedule, settings, violations] = await Promise.all([
    ids.length ? db.select().from(schema.restDays).where(and(inArray(schema.restDays.employeeId, ids), between(schema.restDays.date, first, last))) : [],
    ids.length ? db.select({ employeeId: schema.absences.employeeId, date: schema.absences.date, type: schema.absences.type, amount: schema.absences.amount })
      .from(schema.absences).where(and(inArray(schema.absences.employeeId, ids), between(schema.absences.date, first, last))) : [],
    db.select().from(schema.holidays).where(between(schema.holidays.date, first, last)),
    scheduleOf(db, teamId, y, m),
    getSettings(),
    violationsFor(db, teamId, y, m, members),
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

  const rows = members.map((e) => {
    const r = new Set(rest.filter((x) => x.employeeId === e.id).map((x) => x.date));
    const abs = absences.filter((a) => a.employeeId === e.id);
    const q = monthlyQuota(y, m, r, holidaysOff);
    const absent = abs.reduce((s, a) => s + Number(a.amount), 0);
    return {
      ...e, rest: [...r], absences: abs.map((a) => ({ date: a.date, type: a.type, amount: Number(a.amount) })),
      quota: q.quota, restCount: q.rest, absent, balance: q.quota - absent,
      violations: violations[e.id] ?? [], restMismatch: r.size !== settings.restDaysPerMonth,
    };
  });

  const today = todayNdjamena();
  const admin = isAdmin(user.role);
  const status = schedule?.status ?? null;
  const canEdit = admin || ((status === null || status === "DRAFT" || status === "RETURNED") && last >= today);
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
    const schedule = await scheduleOf(tx, teamId, y, m);
    const status = schedule?.status ?? null;
    if (!admin && status !== null && status !== "DRAFT" && status !== "RETURNED") throw new AppError("errors.scheduleLocked");
    if (admin && status === "VALIDATED" && !reason) throw new AppError("errors.reasonRequired");
    const members = await teamMembers(tx, teamId, first);
    const memberIds = new Set(members.map((e) => e.id));
    const current = members.length ? await tx.select().from(schema.restDays)
      .where(and(inArray(schema.restDays.employeeId, [...memberIds]), between(schema.restDays.date, first, last))) : [];
    const absences = members.length ? await tx.select({ employeeId: schema.absences.employeeId, date: schema.absences.date }).from(schema.absences)
      .where(and(inArray(schema.absences.employeeId, [...memberIds]), between(schema.absences.date, first, last))) : [];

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
    if (toAdd.some((a) => absences.some((x) => x.employeeId === a.employeeId && x.date === a.date))) throw new AppError("errors.restOnAbsence");

    for (const r of toRemove) await tx.delete(schema.restDays).where(and(eq(schema.restDays.employeeId, r.employeeId), eq(schema.restDays.date, r.date)));
    if (toAdd.length) await tx.insert(schema.restDays).values(toAdd).onConflictDoNothing();
    if (!schedule) await tx.insert(schema.schedules).values({ teamId, year: y, month: m, status: "DRAFT" });
    else await tx.update(schema.schedules).set({ updatedAt: new Date() }).where(eq(schema.schedules.id, schedule.id));
    await audit(tx, user, { action: "schedule.restDays", entity: "schedule", entityId: `${teamId}:${y}-${m}`,
      after: { added: toAdd, removed: toRemove, reason } });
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
    const s = await scheduleOf(tx, teamId, y, m);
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
    let s = await scheduleOf(tx, teamId, y, m);
    if (!s) {
      if (decision === "RETURNED") throw new AppError("errors.scheduleEmpty");
      [s] = await tx.insert(schema.schedules).values({ teamId, year: y, month: m, status: "DRAFT" }).returning();
    }
    if (s.status === "VALIDATED" && decision === "VALIDATED") return;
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
  const prevRest = await db.select().from(schema.restDays)
    .where(and(inArray(schema.restDays.employeeId, ids), gte(schema.restDays.date, iso(prev.y, prev.m, 1)), lte(schema.restDays.date, iso(prev.y, prev.m, daysInMonth(prev.y, prev.m)))));
  const input: Record<string, string[]> = {};
  for (const e of members) {
    const counts = new Map<number, number>();
    for (const r of prevRest.filter((x) => x.employeeId === e.id)) counts.set(weekday(r.date), (counts.get(weekday(r.date)) ?? 0) + 1);
    const best = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    input[e.id] = best === undefined ? [] : monthDays(y, m).filter((d) => weekday(d) === best);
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
