"use server";
import { z } from "zod";
import { ADMINS, actor } from "@/server/auth/rbac";
import { optIsoDate, reqText, uuid } from "@/server/validation";
import { createTeam, deleteTeam, renameTeam, setDeputy, setLeader, setTeamActive } from "@/server/services/teams";
import { run, str } from "./run";
import type { ActionResult } from "./result";

export async function saveTeam(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const name = reqText(60).parse(fd.get("name"));
    const id = str(fd, "id");
    if (id) await renameTeam(user, uuid.parse(id), name);
    else await createTeam(user, name, z.coerce.number().int().positive("errors.required").parse(fd.get("positionId")));
    return { ok: true, message: id ? "success.saved" : "success.created" };
  });
}

export async function saveLeader(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const emp = str(fd, "employeeId");
    await setLeader(user, uuid.parse(fd.get("teamId")), emp ? uuid.parse(emp) : null);
    return { ok: true, message: "success.saved" };
  });
}

export async function saveDeputy(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const emp = str(fd, "employeeId");
    await setDeputy(user, uuid.parse(fd.get("teamId")), emp ? uuid.parse(emp) : null, optIsoDate.parse(fd.get("from")), optIsoDate.parse(fd.get("to")));
    return { ok: true, message: "success.saved" };
  });
}

export async function toggleTeam(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    await setTeamActive(user, uuid.parse(fd.get("teamId")), str(fd, "active") === "true");
    return { ok: true, message: "success.saved" };
  });
}

/** Suppression définitive d'une équipe ; ses membres restent dans le personnel, sans équipe. */
export async function removeTeam(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    await deleteTeam(user, uuid.parse(fd.get("teamId")));
    return { ok: true, message: "success.teamDeleted" };
  });
}
