"use client";
import { Fragment, useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2, SendHorizontal } from "lucide-react";
import { cn, fmtDate, fmtDateTime } from "@/lib/utils";
import { buttonClass } from "@/components/ui/button";
import { postMessage } from "@/server/controllers/messages";
import type { ThreadMessage } from "@/server/services/messaging";

const POLL_MS = 4000;

/** Fil de discussion : envoi immédiat à l'écran, nouveaux messages récupérés toutes les 4 s quand l'onglet est visible. */
export function Thread({ conversationId, meId, initial }: { conversationId: string; meId: string; initial: ThreadMessage[] }) {
  const t = useTranslations();
  const router = useRouter();
  const [items, setItems] = useState(initial);
  const [text, setText] = useState("");
  const [sending, start] = useTransition();
  const bottom = useRef<HTMLDivElement>(null);
  const latest = useRef(initial.at(-1)?.createdAt ?? null);

  const merge = useCallback((incoming: ThreadMessage[]) => {
    if (!incoming.length) return;
    setItems((prev) => {
      const seen = new Set(prev.map((m) => m.id));
      const next = [...prev, ...incoming.filter((m) => !seen.has(m.id))];
      latest.current = next.at(-1)?.createdAt ?? latest.current;
      return next;
    });
  }, []);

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
        const j = (await r.json()) as { messages: ThreadMessage[] };
        if (j.messages.length) { merge(j.messages); router.refresh(); } // la liste des conversations se met à jour
      } catch { /* réseau momentanément indisponible : nouvel essai au prochain tour */ }
    };
    const id = setInterval(tick, POLL_MS);
    return () => { stop = true; clearInterval(id); };
  }, [conversationId, merge, router]);

  const send = () => {
    const body = text.trim();
    if (!body || sending) return;
    const fd = new FormData();
    fd.set("conversationId", conversationId); fd.set("body", body);
    start(async () => {
      const r = await postMessage(null, fd);
      if (r.ok && r.data) { setText(""); merge([r.data]); }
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
                <li className={cn("flex", mine ? "justify-end" : "justify-start")}>
                  <div className={cn("max-w-[78%] rounded-lg px-3 py-2 text-sm",
                    mine ? "bg-primary-solid text-primary-fg" : "border border-border bg-surface-2 text-fg")}>
                    {!mine && <p className="mb-0.5 text-[11px] font-semibold text-primary-soft-fg">{m.senderName}</p>}
                    <p className="whitespace-pre-wrap break-words">{m.body}</p>
                    <p className={cn("mt-1 text-end text-[10px] tabular", mine ? "text-primary-fg/75" : "text-muted")}>{fmtDateTime(m.createdAt).slice(-5)}</p>
                  </div>
                </li>
              </Fragment>
            );
          })}
        </ul>
        <div ref={bottom} />
      </div>
      <form className="flex items-end gap-2 border-t border-border p-3" onSubmit={(e) => { e.preventDefault(); send(); }}>
        <label htmlFor="msg-body" className="sr-only">{t("messages.write")}</label>
        <textarea id="msg-body" value={text} onChange={(e) => setText(e.target.value)} rows={1} maxLength={2000}
          placeholder={t("messages.write")}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(); } }}
          className="max-h-40 min-h-10 flex-1 resize-y rounded-md border border-input-border bg-surface px-3 py-2 text-sm text-fg placeholder:text-muted focus:border-primary focus:outline-none focus-visible:outline-2 focus-visible:outline-primary" />
        <button type="submit" disabled={sending || !text.trim()} className={buttonClass("primary", "icon")} aria-label={t("messages.send")}>
          {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizontal className="h-4 w-4 rtl:-scale-x-100" />}
        </button>
      </form>
    </div>
  );
}
