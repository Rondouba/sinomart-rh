"use server";
import { z } from "zod";
import { ADMINS, actor } from "@/server/auth/rbac";
import { ABSENCE_REQUEST_TYPES, isoDate, reqText, uuid } from "@/server/validation";
import { cancelRequest, createRequest, decideRequest } from "@/server/services/requests";
import { run, optStr, str } from "./run";
import type { ActionResult } from "./result";

const schemaNew = z.object({
  employeeId: uuid, type: z.enum(ABSENCE_REQUEST_TYPES, { message: "errors.required" }),
  startDate: isoDate, endDate: isoDate, halfDay: z.boolean(), reason: reqText(500),
});

export async function newRequest(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor();
    const start = str(fd, "startDate");
    const v = schemaNew.parse({
      employeeId: fd.get("employeeId"), type: fd.get("type"), startDate: start, endDate: str(fd, "endDate") || start,
      halfDay: fd.get("halfDay") === "on", reason: fd.get("reason"),
    });
    const row = await createRequest(user, { ...v, file: fd.get("file") });
    return { ok: true, message: row.isRegularization ? "success.regularizationSent" : "success.requestSent", redirect: "/requests" };
  });
}

export async function approve(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    await decideRequest(user, uuid.parse(fd.get("id")), true, optStr(fd, "reason"));
    return { ok: true, message: "success.approved" };
  });
}

export async function reject(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    await decideRequest(user, uuid.parse(fd.get("id")), false, optStr(fd, "reason"));
    return { ok: true, message: "success.rejected" };
  });
}

export async function cancel(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor();
    await cancelRequest(user, uuid.parse(fd.get("id")), optStr(fd, "reason"));
    return { ok: true, message: "success.cancelled" };
  });
}
