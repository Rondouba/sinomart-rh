import "server-only";
import { and, between, eq, gte, inArray, lte } from "drizzle-orm";
import { db, schema, type Tx } from "@/server/db";
import type { ISODate } from "./rules";

type Q = Tx | typeof db;

export async function holidaysOffBetween(q: Q, from: ISODate, to: ISODate) {
  const rows = await q.select().from(schema.holidays).where(and(between(schema.holidays.date, from, to), eq(schema.holidays.isOff, true)));
  return new Set(rows.map((r) => r.date));
}

export async function restDaysFor(q: Q, employeeIds: string[], from: ISODate, to: ISODate) {
  const map = new Map<string, Set<ISODate>>();
  for (const id of employeeIds) map.set(id, new Set());
  if (!employeeIds.length) return map;
  const rows = await q.select().from(schema.restDays)
    .where(and(inArray(schema.restDays.employeeId, employeeIds), gte(schema.restDays.date, from), lte(schema.restDays.date, to)));
  for (const r of rows) map.get(r.employeeId)?.add(r.date);
  return map;
}

export async function absencesFor(q: Q, employeeIds: string[], from: ISODate, to: ISODate) {
  if (!employeeIds.length) return [];
  return q.select().from(schema.absences)
    .where(and(inArray(schema.absences.employeeId, employeeIds), gte(schema.absences.date, from), lte(schema.absences.date, to)));
}
