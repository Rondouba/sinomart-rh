"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Circle, CircleDot } from "lucide-react";
import { markNotificationUnread, markNotificationsRead } from "@/server/controllers/notifications";
import { cn } from "@/lib/utils";

/** Une notification : ouvrir l'élément concerné (et la marquer lue), ou basculer lu / non lu. */
export function NotificationRow({ id, text, date, link, read }: { id: string; text: string; date: string; link: string | null; read: boolean }) {
  const t = useTranslations("notifications");
  const router = useRouter();
  const [pending, start] = useTransition();
  const toggle = () => start(async () => { await (read ? markNotificationUnread(id) : markNotificationsRead(id)); router.refresh(); });
  const open = () => start(async () => { if (!read) await markNotificationsRead(id); if (link) router.push(link); else router.refresh(); });
  return (
    <li className={cn("flex items-start gap-3 px-4 py-3", !read && "bg-primary-soft/40", pending && "opacity-60")}>
      <button type="button" onClick={toggle} className="mt-0.5 rounded p-1 text-primary hover:bg-surface-2" aria-label={read ? t("markUnread") : t("markRead")} title={read ? t("markUnread") : t("markRead")}>
        {read ? <Circle className="h-3.5 w-3.5 text-muted" /> : <CircleDot className="h-3.5 w-3.5" />}
      </button>
      <button type="button" onClick={open} className="min-w-0 flex-1 text-start">
        <span className={cn("block text-sm", read ? "text-fg" : "font-semibold text-fg")}>{text}</span>
        <span className="mt-0.5 block text-xs text-muted tabular">{date}</span>
      </button>
    </li>
  );
}
