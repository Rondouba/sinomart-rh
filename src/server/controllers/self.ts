"use server";
import { z } from "zod";
import { MANAGERS, actor } from "@/server/auth/rbac";
import { isoDate, uuid } from "@/server/validation";
import { addRestWish, cancelRestWish, declineRestWish } from "@/server/services/self-service";
import { run, optStr, str } from "./run";
import type { ActionResult } from "./result";

export async function newRestWish(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor();
    const v = z.object({ date: isoDate, note: z.string().max(200).nullable() }).parse({ date: str(fd, "date"), note: optStr(fd, "note") });
    await addRestWish(user, v.date, v.note);
    return { ok: true, message: "success.restWishSent" };
  });
}

export async function withdrawRestWish(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor();
    await cancelRestWish(user, uuid.parse(fd.get("id")));
    return { ok: true, message: "success.saved" };
  });
}

export async function refuseRestWish(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(MANAGERS);
    await declineRestWish(user, uuid.parse(fd.get("id")));
    return { ok: true, message: "success.saved" };
  });
}
