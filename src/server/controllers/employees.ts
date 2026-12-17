"use server";
import { z } from "zod";
import { ADMINS, actor } from "@/server/auth/rbac";
import { employeeSchema, fd2obj, isoDate, reqText, uuid } from "@/server/validation";
import { createMissingAccounts } from "@/server/services/users";
import { createEmployee, deactivateEmployee, deleteEmployee, reactivateEmployee, updateEmployee } from "@/server/services/employees";
import { importEmployees } from "@/server/services/import";
import { preparePhoto } from "@/server/services/employee-photos";
import { run, str } from "./run";
import type { ActionResult } from "./result";

export async function saveEmployee(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const raw = fd2obj(fd);
    delete raw.photo;
    const input = employeeSchema.parse(raw);
    const photo = await preparePhoto(fd.get("photo"));
    const id = str(fd, "id");
    if (id) {
      await updateEmployee(user, uuid.parse(id), input, photo);
      return { ok: true, message: "success.saved", redirect: `/employees/${id}` };
    }
    const row = await createEmployee(user, input, photo);
    // Un accès est ouvert d'office (identifiant : matricule) ; le mot de passe provisoire se lit sur la fiche.
    await createMissingAccounts(user, [row.id]);
    return { ok: true, message: "success.employeeCreatedAccess", redirect: `/employees/${row.id}` };
  });
}

export async function deactivate(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const v = z.object({ id: uuid, exitDate: isoDate, reason: reqText(300) }).parse({ id: fd.get("id"), exitDate: fd.get("exitDate"), reason: fd.get("reason") });
    await deactivateEmployee(user, v.id, v.exitDate, v.reason);
    return { ok: true, message: "success.deactivated" };
  });
}

export async function reactivate(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    await reactivateEmployee(user, uuid.parse(fd.get("id")));
    return { ok: true, message: "success.reactivated" };
  });
}

export async function importAction(_: ActionResult | null, fd: FormData): Promise<ActionResult<{ created: number; errors: { line: number; message: string }[] }>> {
  return run(async () => {
    const user = await actor(ADMINS);
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) return { ok: false, error: "errors.fileRequired" };
    const data = await importEmployees(user, file);
    return { ok: true, message: data.errors.length ? "success.importPartial" : "success.importDone", data };
  });
}

/** Suppression définitive d'une fiche ; l'administrateur confirme en retapant le matricule. */
export async function removeEmployee(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor(ADMINS);
    const v = z.object({ id: uuid, confirm: z.string().max(40) }).parse({ id: fd.get("id"), confirm: fd.get("confirm") ?? "" });
    await deleteEmployee(user, v.id, v.confirm);
    return { ok: true, message: "success.employeeDeleted", redirect: "/employees" };
  });
}
