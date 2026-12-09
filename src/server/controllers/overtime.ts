"use server";
import { z } from "zod";
import { ADMINS, MANAGERS, actor } from "@/server/auth/rbac";
import { isoDate, reqText, uuid } from "@/server/validation";
import { cancelOvertime, createOvertime, decideOvertime } from "@/server/services/overtime";
import { run, optStr, str } from "./run";
import type { ActionResult } from "./result";

const hours = z.string().trim().transform((v) => Number(v.replace(",", "."))).pipe(z.number({ message: "errors.invalidHours" }).finite("errors.invalidHours"));

export async function newOvertime(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(MANAGERS);
    const v = z.object({ employeeId: uuid, date: isoDate, hours, reason: reqText(300) })
      .parse({ employeeId: str(fd, "employeeId"), date: str(fd, "date"), hours: str(fd, "hours"), reason: str(fd, "reason") });
    await createOvertime(user, v);
    return { ok: true, message: "success.overtimeSaved" };
  });
}

export async function approveOvertime(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    await decideOvertime(user, uuid.parse(fd.get("id")), true, optStr(fd, "reason"));
    return { ok: true, message: "success.saved" };
  });
}

export async function rejectOvertime(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    await decideOvertime(user, uuid.parse(fd.get("id")), false, optStr(fd, "reason"));
    return { ok: true, message: "success.saved" };
  });
}

export async function cancelOvertimeEntry(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(MANAGERS);
    await cancelOvertime(user, uuid.parse(fd.get("id")), optStr(fd, "reason"));
    return { ok: true, message: "success.saved" };
  });
}
