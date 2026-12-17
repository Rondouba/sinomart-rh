"use client";
import { Fragment, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Ban, FileText, Loader2, Paperclip, SendHorizontal, Trash2, X } from "lucide-react";
import { cn, fmtDate, fmtDateTime } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";
import { postMessage, removeMessage } from "@/server/controllers/messages";
import { MAX_UPLOAD, prepareFiles } from "@/lib/client-files";
import type { ActionResult } from "@/server/controllers/result";

/** Somme des pièces d'un message, sous la limite d'envoi du serveur (comme côté serveur). */
const MAX_TOTAL = Math.floor(2.8 * 1024 * 1024);
import type { MessageFile, ThreadMessage } from "@/server/services/messaging";

const ACCEPT = ".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.pptx";
const fmtSize = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} Ko` : `${(n / 1024 / 1024).toFixed(1)} Mo`);

function Attachment({ f, mine }: { f: MessageFile; mine: boolean }) {
  const href = `/api/messages/files/${f.id}`;
  if (f.mime.startsWith("image/")) {
    return (
      <a href={href} target="_blank" rel="noopener" className="mt-1 block overflow-hidden rounded-md">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={href} alt={f.filename} loading="lazy" className="max-h-56 max-w-full rounded-md object-cover ring-1 ring-black/10 dark:ring-white/15" />
      </a>
    );
  }
  return (
    <a href={`${href}?download=1`} className={cn("mt-1 flex items-center gap-2 rounded-md border px-2.5 py-2 text-xs",
      mine ? "border-white/30 bg-white/10 text-primary-fg" : "border-border bg-surface text-fg")}>
      <FileText className="h-4 w-4 shrink-0" aria-hidden />
      <span className="min-w-0 flex-1 truncate font-medium">{f.filename}</span>
      <span className="shrink-0 opacity-75 tabular">{fmtSize(f.size)}</span>
    </a>
  );
}

const POLL_MS = 4000;

/** Fil de discussion : envoi immédiat à l'écran, nouveaux messages récupérés toutes les 4 s quand l'onglet est visible. */
export function Thread({ conversationId, meId, initial }: { conversationId: string; meId: string; initial: ThreadMessage[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [text, setText] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const [sending, start] = useTransition();
  const bottom = useRef<HTMLDivElement>(null);
  const latest = useRef(initial.at(-1)?.createdAt ?? null);
  const itemsRef = useRef(initial);
  useEffect(() => { itemsRef.current = items; }, [items]);

  const merge = useCallback((incoming: ThreadMessage[]) => {
    if (!incoming.length) return;
    setItems((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const next = [...prev, ...incoming.filter((m) => !seen.has(m.id))];
      latest.current = next.at(-1)?.createdAt ?? latest.current;
      return next;
    });
  }, []);

  // Un message supprimé (ici ou par son auteur ailleurs) est remplacé par une mention.
  const markDeleted = useCallback((ids: string[]) => {
    if (!ids.length) return;
    const set = new Set(ids);
    setItems((prev) => prev.some((m) => set.has(m.id) && !m.deleted)
      ? prev.map((m) => (set.has(m.id) ? { ...m, deleted: true, body: "", files: [] } : m)) : prev);
  }, []);

  const [removing, startRemove] = useTransition();
  const remove = (id: string) => {
    if (removing || !window.confirm(t("messages.deleteConfirm"))) return;
    const fd = new FormData(); fd.set("id", id);
    startRemove(async () => {
      const r = await removeMessage(null, fd).catch((): ActionResult => ({ ok: false, error: "errors.sendFailed" }));
      if (r.ok) { markDeleted([id]); router.refresh(); }
      else toast.error(t.has(r.error) ? t(r.error) : t("errors.unexpected"));
    });
  };

  useEffect(() => { bottom.current?.scrollIntoView({ block: "end" }); }, [items.length]);

  useEffect(() => {
    let stop = false;
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const q = latest.current ? `?after=${encodeURIComponent(latest.current)}` : "";
        const r = await fetch(`/api/messages/${conversationId}${q}`, { cache: "no-store", headers: { "x-srh-poll": "1" } });
        if (r.status === 401) return router.refresh();
        if (!r.ok || stop) return;
        const j = (await r.json()) as { messages: ThreadMessage[]; deleted?: string[] };
        const newlyDeleted = (j.deleted ?? []).filter((id) => itemsRef.current.some((m) => m.id === id && !m.deleted));
        markDeleted(newlyDeleted);
        if (j.messages.length) merge(j.messages);
        if (j.messages.length || newlyDeleted.length) router.refresh(); // la liste des conversations se met à jour
      } catch { /* réseau momentanément indisponible : nouvel essai au prochain tour */ }
    };
    const id = setInterval(tick, POLL_MS);
    return () => { stop = true; clearInterval(id); };
  }, [conversationId, markDeleted, merge, router]);

  const pick = async (list: FileList | null) => {
    if (!list?.length) return;
    const chosen = Array.from(list);
    if (fileInput.current) fileInput.current.value = "";
    // Les photos sont réduites avant l'envoi ; un autre fichier trop lourd est refusé tout de suite.
    const { files: ready, tooLarge } = await prepareFiles(chosen);
    if (tooLarge.length) toast.error(t("errors.fileTooLarge"));
    setFiles((prev) => [...prev, ...ready.filter((f) => f.size <= MAX_UPLOAD)].slice(0, 3));
  };

  const send = () => {
    const body = text.trim();
    if ((!body && !files.length) || sending) return;
    const fd = new FormData();
    fd.set("conversationId", conversationId); fd.set("body", body);
    for (const f of files) fd.append("files", f);
    if (files.reduce((n, f) => n + f.size, 0) > MAX_TOTAL) { toast.error(t("errors.fileTooLarge")); return; }
    start(async () => {
      const r = await postMessage(null, fd).catch((): ActionResult<ThreadMessage> => ({ ok: false, error: navigator.onLine ? "errors.sendFailed" : "errors.offline" }));
      if (r.ok && r.data) { setText(""); setFiles([]); merge([r.data]); }
      else if (!r.ok) toast.error(t.has(r.error) ? t(r.error) : t("errors.unexpected"));
    });
  };

  let lastDay = "";
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4" role="log" aria-live="polite" aria-label={t("messages.thread")}>
        {items.length === 0 && <p className="py-10 text-center text-sm text-muted">{t("messages.empty")}</p>}
        <ul className="flex flex-col gap-1.5">
          {items.map((m) => {
            const mine = m.senderId === meId;
            const day = fmtDate(m.createdAt);
            const sep = day !== lastDay; lastDay = day;
            return (
              <Fragment key={m.id}>
                {sep && <li className="my-2 text-center text-[11px] font-medium text-muted" aria-hidden>{day}</li>}
                <li className={cn("group flex items-center gap-1", mine ? "justify-end" : "justify-start")}>
                  {mine && !m.deleted && (
                    <button type="button" onClick={() => remove(m.id)} disabled={removing}
                      className="rounded-md p-1.5 text-muted opacity-60 hover:bg-surface-2 hover:text-danger hover:opacity-100 focus-visible:opacity-100 sm:opacity-0 sm:group-hover:opacity-100"
                      aria-label={t("messages.deleteMessage")} title={t("messages.deleteMessage")}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                  <div className={cn("max-w-[78%] rounded-lg px-3 py-2 text-sm",
                    m.deleted ? "border border-dashed border-border bg-surface text-muted"
                      : mine ? "bg-primary-solid text-primary-fg" : "border border-border bg-surface-2 text-fg")}>
                    {!mine && <p className="mb-0.5 text-[11px] font-semibold text-primary-soft-fg">{m.senderName}</p>}
                    {m.deleted
                      ? <p className="flex items-center gap-1.5 italic"><Ban className="h-3.5 w-3.5" aria-hidden />{mine ? t("messages.deletedByMe") : t("messages.deletedMessage")}</p>
                      : m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
                    {m.files.map((f) => <Attachment key={f.id} f={f} mine={mine} />)}
                    <p className={cn("mt-1 text-end text-[10px] tabular", mine && !m.deleted ? "text-primary-fg/75" : "text-muted")}>{fmtDateTime(m.createdAt).slice(-5)}</p>
                  </div>
                </li>
              </Fragment>
            );
          })}
        </ul>
        <div ref={bottom} />
      </div>
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2 border-t border-border px-3 pt-3" aria-label={t("messages.attached")}>
          {files.map((f, i) => (
            <li key={`${f.name}-${i}`} className="flex items-center gap-1.5 rounded-md border border-border bg-surface-2 py-1 ps-2 pe-1 text-xs">
              <FileText className="h-3.5 w-3.5 text-muted" aria-hidden />
              <span className="max-w-48 truncate">{f.name}</span><span className="text-muted tabular">{fmtSize(f.size)}</span>
              <button type="button" onClick={() => setFiles(files.filter((_, j) => j !== i))} className="rounded p-1 hover:bg-surface" aria-label={t("messages.removeFile", { name: f.name })}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <form className="flex items-end gap-2 border-t border-border p-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <input ref={fileInput} type="file" multiple accept={ACCEPT} className="sr-only" id="msg-files" tabIndex={-1}
          onChange={(e) => pick(e.target.files)} />
        <button type="button" onClick={() => fileInput.current?.click()} disabled={files.length >= 3}
          className={buttonClass("ghost", "icon")} aria-label={t("messages.attach")} title={t("messages.attachHint")}>
          <Paperclip className="h-4 w-4" />
        </button>
        <label htmlFor="msg-body" className="sr-only">{t("messages.write")}</label>
        <textarea id="msg-body" value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000}
          placeholder={t("messages.write")}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          className="max-h-40 min-h-10 flex-1 resize-y rounded-md border border-input-border bg-surface px-3 py-2 text-sm text-fg placeholder:text-muted focus:border-primary focus:outline-none focus-visible:outline-2 focus-visible:outline-primary" />
        <button type="submit" disabled={sending || (!text.trim() && !files.length)} className={buttonClass("primary", "icon")} aria-label={t("messages.send")}>
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4 rtl:-scale-x-100" />}
        </button>
      </form>
    </div>
  );
}
