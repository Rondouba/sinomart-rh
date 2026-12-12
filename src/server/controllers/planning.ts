"use server";
import { z } from "zod";
import { ADMINS, actor, MANAGERS } from "@/server/auth/rbac";
import { isoDate, uuid } from "@/server/validation";
import { copyPreviousMonth, decideSchedule, saveRestDays, submitSchedule } from "@/server/services/planning";
import { resetPlanning } from "@/server/services/weekly-rest";
import { run, optStr, str } from "./run";
import type { ActionResult } from "./result";

const monthRef = z.object({ teamId: uuid, year: z.coerce.number().int().min(2020).max(2100), month: z.coerce.number().int().min(1).max(12) });
const ref = (fd: FormData) => monthRef.parse({ teamId: fd.get("teamId"), year: fd.get("year"), month: fd.get("month") });

export async function saveRest(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(MANAGERS);
    const r = ref(fd);
    const raw = JSON.parse(str(fd, "rest") || "{}");
    const rest = z.record(uuid, z.array(isoDate).max(31)).parse(raw);
    await saveRestDays(user, r.teamId, r.year, r.month, rest, optStr(fd, "reason"));
    return { ok: true, message: "success.saved" };
  });
}

export async function submitPlanning(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(MANAGERS);
    const r = ref(fd);
    await submitSchedule(user, r.teamId, r.year, r.month);
    return { ok: true, message: "success.scheduleSubmitted" };
  });
}

export async function validatePlanning(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const r = ref(fd);
    await decideSchedule(user, r.teamId, r.year, r.month, "VALIDATED", null);
    return { ok: true, message: "success.scheduleValidated" };
  });
}

export async function returnPlanning(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const r = ref(fd);
    await decideSchedule(user, r.teamId, r.year, r.month, "RETURNED", optStr(fd, "reason"));
    return { ok: true, message: "success.scheduleReturned" };
  });
}

export async function copyPrevious(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(MANAGERS);
    const r = ref(fd);
    await copyPreviousMonth(user, r.teamId, r.year, r.month);
    return { ok: true, message: "success.copied" };
  });
}

/** Remet le planning à blanc à partir du mois indiqué, puis repose le jour de repos de chaque fiche. */
export async function resetPlanningAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const v = z.object({ year: z.coerce.number().int().min(2020).max(2100), month: z.coerce.number().int().min(1).max(12) })
      .parse({ year: fd.get("year"), month: fd.get("month") });
    await resetPlanning(user, v.year, v.month);
    return { ok: true, message: "success.planningReset" };
  });
}
