"use server";
import { z } from "zod";
import { ADMINS, actor } from "@/server/auth/rbac";
import { isoDate, optIsoDate, optText, reqText, uuid } from "@/server/validation";
import { addDisciplinary, addUnjustified, removeUnjustified } from "@/server/services/discipline";
import { run, optStr, str } from "./run";
import type { ActionResult } from "./result";

export async function unjustified(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const from = str(fd, "from");
    const v = z.object({ employeeId: uuid, from: isoDate, to: isoDate }).parse({ employeeId: fd.get("employeeId"), from, to: str(fd, "to") || from });
    await addUnjustified(user, v.employeeId, v.from, v.to, optStr(fd, "note"));
    return { ok: true, message: "success.saved" };
  });
}

export async function removeUnjustifiedAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    await removeUnjustified(user, uuid.parse(fd.get("id")), reqText(300).parse(fd.get("reason")));
    return { ok: true, message: "success.removed" };
  });
}

const disc = z.object({
  employeeId: uuid, kind: z.enum(["WARNING", "SUSPENSION"]), conservatory: z.boolean(), factsDate: isoDate,
  interviewDate: optIsoDate, notificationDate: optIsoDate, startDate: optIsoDate, endDate: optIsoDate,
  ruleArticle: optText(80), reason: reqText(1000),
});

export async function disciplinaryAction(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const v = disc.parse({
      employeeId: fd.get("employeeId"), kind: fd.get("kind"), conservatory: fd.get("conservatory") === "on", factsDate: fd.get("factsDate"),
      interviewDate: fd.get("interviewDate"), notificationDate: fd.get("notificationDate"), startDate: fd.get("startDate"), endDate: fd.get("endDate"),
      ruleArticle: fd.get("ruleArticle") ?? "", reason: fd.get("reason"),
    });
    const warnings = await addDisciplinary(user, { ...v, file: fd.get("file") });
    return { ok: true, message: warnings.includes("conservatory") ? "success.savedConservatoryWarning" : warnings.includes("late") ? "success.savedLateWarning" : "success.saved" };
  });
}
