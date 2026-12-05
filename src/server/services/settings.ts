import "server-only";
import { cache } from "react";
import { db, schema } from "@/server/db";

export const DEFAULT_SETTINGS = {
  restDaysPerMonth: 4,
  regularizationHours: 48,
  idleMinutes: 30,
  familyEventCapDays: 10,
  pendingAlertHours: 24,
  minNoticeDays: 1,
};
export type AppSettings = typeof DEFAULT_SETTINGS;

export const getSettings = cache(async (): Promise<AppSettings> => {
  const rows = await db.select().from(schema.settings);
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in out && typeof r.value === "number") (out as Record<string, number>)[r.key] = r.value;
  return out;
});
