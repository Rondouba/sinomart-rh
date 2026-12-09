"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Bell, CheckCheck } from "lucide-react";
import { cn, fmtDateTime } from "@/lib/utils";
import { markNotificationsRead } from "@/server/controllers/notifications";

type Item = { id: string; kind: string; params: Record<string, string>; link: string | null; readAt: string | null; createdAt: string };

export function NotificationBell({ initialUnread }: { initialUnread: number }) {
  const t = useTranslations();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(initialUnread);
  const [items, setItems] = useState<Item[] | null>(null);
  const box = useRef<HTMLDivElement>(null);

  // L'interrogation périodique ne compte pas comme une activité : la déconnexion pour inactivité reste effective.
  const load = useCallback(async (poll = false) => {
    try {
      const r = await fetch("/api/notifications", { cache: "no-store", headers: poll ? { "x-srh-poll": "1" } : undefined });
      if (r.status === 401) return router.refresh();
      if (!r.ok) { setItems((p) => p ?? []); return; }
      const j = await r.json();
      setItems(j.items); setUnread(j.unread);
    } catch {
      setItems((p) => p ?? []); // réseau indisponible : on n'affiche pas « Chargement… » indéfiniment
    }
  }, [router]);

  useEffect(() => setUnread(initialUnread), [initialUnread]);
  useEffect(() => {
    const id = setInterval(() => { if (document.visibilityState === "visible") load(true); }, 60000);
    return () => clearInterval(id);
  }, [load]);
  useEffect(() => {
    if (!open) return;
    load();
    const onDoc = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDoc); document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDoc); document.removeEventListener("keydown", onKey); };
  }, [open, load]);

  const text = (it: Item) => (t.has(`notif.${it.kind}`) ? t(`notif.${it.kind}`, it.params) : it.kind);

  return (
    <div className="relative" ref={box}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={unread > 0 ? `${t("common.notifications")} (${unread})` : t("common.notifications")}
        className="relative grid h-10 w-10 place-items-center rounded-md text-muted hover:bg-surface-2 hover:text-fg">
        <Bell className="h-[18px] w-[18px]" />
        {unread > 0 && <span className="absolute end-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] font-semibold text-white tabular dark:text-bg">{unread > 9 ? "9+" : unread}</span>}
      </button>
      {open && (
        <div className="absolute end-0 top-11 z-50 w-[min(92vw,380px)] overflow-hidden rounded-lg border border-border bg-surface shadow-[0_12px_32px_rgb(0_0_0/0.16)]">
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <a href="/notifications" className="text-sm font-semibold hover:text-primary">{t("common.notifications")}</a>
            {unread > 0 && (
              <button type="button" onClick={async () => { await markNotificationsRead(); await load(); }}
                className="-my-2 inline-flex items-center gap-1 rounded-md px-2 py-2 text-xs font-medium text-primary hover:underline">
                <CheckCheck className="h-3.5 w-3.5" />{t("common.markAllRead")}
              </button>
            )}
          </div>
          <ul className="max-h-[60vh] overflow-y-auto">
            {items === null ? <li className="px-4 py-6 text-center text-sm text-muted">{t("common.loading")}</li>
              : items.length === 0 ? <li className="px-4 py-8 text-center text-sm text-muted">{t("common.noNotifications")}</li>
              : items.map((it) => (
                <li key={it.id}>
                  <button type="button" onClick={async () => {
                    if (!it.readAt) await markNotificationsRead(it.id);
                    setOpen(false);
                    if (it.link) router.push(it.link);
                  }} className={cn("flex w-full gap-3 border-b border-border px-4 py-3 text-start hover:bg-surface-2", !it.readAt && "bg-primary-soft/40")}>
                    <span className={cn("mt-1.5 h-2 w-2 shrink-0 rounded-full", it.readAt ? "bg-transparent" : "bg-primary")} aria-hidden />
                    <span className="min-w-0">
                      <span className="block text-sm text-fg">{text(it)}</span>
                      <span className="mt-0.5 block text-xs text-muted tabular">{fmtDateTime(it.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
          </ul>
        </div>
      )}
    </div>
  );
}
