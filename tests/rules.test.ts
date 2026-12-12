import { test } from "node:test";
import assert from "node:assert/strict";
import {
  monthlyQuota, countRequestDays, weeklyRestViolations, civilWeeksOfMonth, indicativeLeaveBalance,
  regularizationAllowed, weekday, todayNdjamena, monthDays, visibleAbsenceType,
} from "../src/server/services/rules.ts";

const none = new Set<string>();
const restEveryMonday = (y: number, m: number) => new Set(monthDays(y, m).filter((d) => weekday(d) === 0));

test("T02 — quotas 28/29/30/31 jours avec 4 repos (RG03)", () => {
  const four = (y: number, m: number) => new Set(monthDays(y, m).slice(0, 4));
  assert.equal(monthlyQuota(2026, 2, four(2026, 2), none).quota, 24);
  assert.equal(monthlyQuota(2028, 2, four(2028, 2), none).quota, 25);
  assert.equal(monthlyQuota(2026, 11, four(2026, 11), none).quota, 26);
  assert.equal(monthlyQuota(2026, 12, four(2026, 12), none).quota, 27);
});

test("T02 — jour férié chômé hors repos réduit le quota", () => {
  const rest = new Set(["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28"]);
  const q = monthlyQuota(2026, 12, rest, new Set(["2026-12-01", "2026-12-25"]));
  assert.equal(q.quota, 25);
  assert.equal(q.holidays, 2);
});

test("T01 — semaine sans repos détectée (RG01)", () => {
  const rest = restEveryMonday(2026, 12);
  rest.delete("2026-12-14");
  const v = weeklyRestViolations(2026, 12, rest, (d) => d.startsWith("2026-12"));
  assert.deepEqual(v.map((w) => w.start), ["2026-12-14"]);
});

test("RG01 — semaine à cheval non jugée tant que le mois voisin n'est pas planifié", () => {
  const weeks = civilWeeksOfMonth(2026, 12);
  assert.equal(weeks[0].start, "2026-11-30");
  const v = weeklyRestViolations(2026, 12, new Set(), (d) => d.startsWith("2026-12"));
  assert.ok(!v.some((w) => w.start === "2026-11-30"));
  assert.ok(!v.some((w) => w.start === "2026-12-28"));
});

test("T03 — demande sur deux mois, repos non déduit (RG10, RG11)", () => {
  const r = countRequestDays("2026-12-30", "2027-01-02", false, new Set(["2026-12-31"]), new Set(["2027-01-01"]));
  assert.equal(r.total, 2);
  assert.deepEqual(r.byMonth, { "2026-12": 1, "2027-01": 1 });
});

test("demi-journée = 0,5 et seulement sur un jour", () => {
  assert.equal(countRequestDays("2026-12-03", "2026-12-03", true, none, none).total, 0.5);
  assert.throws(() => countRequestDays("2026-12-03", "2026-12-04", true, none, none));
});

test("RG19 — solde indicatif de congé", () => {
  assert.deepEqual(indicativeLeaveBalance("2026-01-15", "2026-12-05", 4), { acquired: 20, taken: 4, balance: 16 });
});

test("RG09 — délai de régularisation 48 h", () => {
  const start = Date.UTC(2026, 11, 3) - 3600000;
  assert.ok(regularizationAllowed("2026-12-03", start + 60 * 3600000, 48));
  assert.ok(!regularizationAllowed("2026-12-03", start + 80 * 3600000, 48));
});

test("date du jour à N'Djamena", () => {
  assert.equal(todayNdjamena(Date.UTC(2026, 11, 5, 23, 30)), "2026-12-06");
  assert.equal(todayNdjamena(Date.UTC(2026, 11, 5, 22, 59)), "2026-12-05");
});

test("quota proratisé à l'embauche et à la sortie en cours de mois", () => {
  const none = new Set<string>();
  // Sortie le 05/12/2026, 1 repos : 5 jours de contrat − 1 repos − 1 férié chômé (01/12)
  const q = monthlyQuota(2026, 12, new Set(["2026-12-03"]), new Set(["2026-12-01"]), "2020-01-01", "2026-12-05");
  assert.deepEqual([q.days, q.rest, q.holidays, q.quota], [5, 1, 1, 3]);
  // Embauche le 20/12/2026 : 12 jours
  assert.equal(monthlyQuota(2026, 12, none, none, "2026-12-20").quota, 12);
});

test("repos hebdomadaire : une semaine en congé n'est pas une infraction", () => {
  const known = () => true;
  const leave = new Set(["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"]);
  const v = weeklyRestViolations(2027, 1, new Set(), known, undefined, undefined, leave);
  assert.ok(!v.some((w) => w.start === "2027-01-04"));
  assert.ok(v.some((w) => w.start === "2027-01-11"));
});

test("solde de congé : embauche un 31", () => {
  assert.equal(indicativeLeaveBalance("2026-01-31", "2026-02-28", 0).acquired, 2);
  assert.equal(indicativeLeaveBalance("2026-01-31", "2026-02-27", 0).acquired, 0);
  assert.equal(indicativeLeaveBalance("2028-01-31", "2028-02-29", 0).acquired, 2);
  assert.equal(indicativeLeaveBalance("2026-01-31", "2026-03-30", 0).acquired, 2);
});

test("motif disciplinaire masqué pour le chef d'équipe", () => {
  assert.equal(visibleAbsenceType("SUSPENSION", false), "UNAVAILABLE");
  assert.equal(visibleAbsenceType("UNJUSTIFIED", false), "UNAVAILABLE");
  assert.equal(visibleAbsenceType("ANNUAL_LEAVE", false), "ANNUAL_LEAVE");
  assert.equal(visibleAbsenceType("SUSPENSION", true), "SUSPENSION");
});

test("repos de la fiche : un jour par semaine sur le jour choisi, hors jours bloqués", async () => {
  const { weeklyRestDates, horizonEnd } = await import("../src/server/services/rules.ts");
  // Décembre 2026 : les dimanches (7) sont les 6, 13, 20 et 27.
  assert.deepEqual(weeklyRestDates(7, "2026-12-01", "2026-12-31"), ["2026-12-06", "2026-12-13", "2026-12-20", "2026-12-27"]);
  assert.deepEqual(weeklyRestDates(7, "2026-12-01", "2026-12-31", new Set(["2026-12-13"])), ["2026-12-06", "2026-12-20", "2026-12-27"]);
  assert.deepEqual(weeklyRestDates(1, "2026-12-08", "2026-12-07"), []);
  assert.equal(horizonEnd("2026-12-12", 1), "2026-12-31");
  assert.equal(horizonEnd("2026-12-12", 24), "2028-11-30");
});
