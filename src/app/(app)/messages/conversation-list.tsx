import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { MessagesSquare } from "lucide-react";
import { cn, fmtDateTime } from "@/lib/utils";
import { Avatar } from "@/components/ui/misc";
import { PresenceDot } from "@/components/app/presence";
import type { listConversations } from "@/server/services/messaging";

type Conv = Awaited<ReturnType<typeof listConversations>>[number];

export async function ConversationList({ items, activeId }: { items: Conv[]; activeId?: string }) {
  const t = await getTranslations("messages");
  if (!items.length) {
    return (
      <div className="grid place-items-center px-6 py-16 text-center text-sm text-muted">
        <MessagesSquare className="mb-2 h-6 w-6 text-muted/70" aria-hidden />{t("noConversations")}
      </div>
    );
  }
  return (
    <ul className="divide-y divide-border">
      {items.map((c) => {
        const initials = c.title.split(/[\s,]+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
        return (
          <li key={c.id}>
            <Link href={`/messages/${c.id}`} aria-current={c.id === activeId ? "page" : undefined}
              className={cn("flex items-start gap-3 px-4 py-3 hover:bg-surface-2", c.id === activeId && "bg-primary-soft")}>
              <span className="relative">
                <Avatar text={initials || "?"} src={c.peer?.photo} />
                {c.peer && <PresenceDot lastSeenAt={c.peer.lastSeenAt} status={c.peer.status} className="absolute -bottom-0.5 -end-0.5" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-2">
                  <span className={cn("truncate text-sm", c.unread ? "font-semibold text-fg" : "font-medium text-fg")}>{c.title}</span>
                  <span className="shrink-0 text-[11px] text-muted tabular">{fmtDateTime(c.lastMessageAt)}</span>
                </span>
                <span className="mt-0.5 flex items-center gap-2">
                  <span className={cn("truncate text-xs", c.unread ? "text-fg" : "text-muted")}>{c.lastDeleted ? <em>{t("deletedMessage")}</em> : c.fileOnly ? `${c.preview}${t("fileSent")}` : c.preview}</span>
                  {c.unread > 0 && <span className="ms-auto rounded bg-primary-solid px-1.5 py-0.5 text-[10px] font-semibold text-primary-fg tabular" aria-label={t("unread", { n: c.unread })}>{c.unread}</span>}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
