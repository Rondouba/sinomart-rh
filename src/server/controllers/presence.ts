"use server";
import { z } from "zod";
import { actor } from "@/server/auth/rbac";
import { PRESENCE_STATUSES } from "@/lib/presence";
import { setMyStatus } from "@/server/services/presence";
import { run, optStr } from "./run";
import type { ActionResult } from "./result";

export async function updateMyStatus(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor();
    const v = z.object({
      status: z.enum(PRESENCE_STATUSES),
      note: z.string().max(140).nullable(),
      notifyLeader: z.boolean(), notifyManagement: z.boolean(),
      message: z.string().max(2000),
    }).parse({
      status: fd.get("status"), note: optStr(fd, "note"),
      notifyLeader: fd.get("notifyLeader") === "on", notifyManagement: fd.get("notifyManagement") === "on",
      message: String(fd.get("message") ?? ""),
    });
    const sent = await setMyStatus(user, v);
    return { ok: true, message: sent ? "success.statusSentToo" : "success.statusSaved" };
  });
}
