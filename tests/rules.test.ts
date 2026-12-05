import { test } from "node:test";
import assert from "node:assert/strict";
import {
  monthlyQuota, countRequestDays, weeklyRestViolations, civilWeeksOfMonth, indicativeLeaveBalance,
  regularizationAllowed, weekday, todayNdjamena, monthDays,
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
