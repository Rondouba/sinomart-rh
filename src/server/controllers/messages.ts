"use server";
import { z } from "zod";
import { actor } from "@/server/auth/rbac";
import { uuid } from "@/server/validation";
import { clearConversation, deleteMessage, sendMessage, startConversation, type ThreadMessage } from "@/server/services/messaging";
import { run, optStr, str } from "./run";
import type { ActionResult } from "./result";

export async function newConversation(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor();
    const recipients = z.array(uuid).min(1, "errors.required").max(30).parse(fd.getAll("to"));
    const id = await startConversation(user, recipients, optStr(fd, "title"), str(fd, "body"));
    return { ok: true, redirect: `/messages/${id}` };
  });
}

/** Envoi dans une conversation ouverte : l'écran ajoute le message lui-même (pas de nouveau rendu). */
export async function postMessage(_: ActionResult | null, fd: FormData): Promise<ActionResult<ThreadMessage>> {
  return run(async () => {
    const user = await actor();
    const files = fd.getAll("files").filter((f): f is File => typeof f !== "string");
    const m = await sendMessage(user, uuid.parse(fd.get("conversationId")), str(fd, "body"), files);
    return { ok: true, data: m, refresh: false };
  });
}

/** Supprime un de ses propres messages pour tous les membres. */
export async function removeMessage(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor();
    await deleteMessage(user, uuid.parse(fd.get("id")));
    return { ok: true, refresh: false };
  });
}

/** Retire la conversation de sa propre liste (les autres membres la gardent). */
export async function removeConversation(_: ActionResult | null, fd: FormData): Promise<ActionResult> {
  return run(async () => {
    const user = await actor();
    await clearConversation(user, uuid.parse(fd.get("id")));
    return { ok: true, message: "success.conversationDeleted", redirect: "/messages" };
  });
}
