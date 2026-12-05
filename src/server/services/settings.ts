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

// Les paramètres changent rarement : on garde une copie en mémoire de l'instance
// pendant 60 s pour éviter un aller-retour vers la base à chaque requête.
const TTL_MS = 60_000;
let memo: { value: AppSettings; at: number } | null = null;

export function invalidateSettings() {
  memo = null;
}

export const getSettings = cache(async (): Promise<AppSettings> => {
  if (memo && Date.now() - memo.at < TTL_MS) return memo.value;
  const rows = await db.select().from(schema.settings);
  const out = { ...DEFAULT_SETTINGS };
  for (const r of rows) if (r.key in out && typeof r.value === "number") (out as Record<string, number>)[r.key] = r.value;
  memo = { value: out, at: Date.now() };
  return out;
});
