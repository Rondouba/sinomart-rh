import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, Trash2 } from "lucide-react";
import { AppError, requireUser } from "@/server/auth/rbac";
import { conversationInfo, directory, getThread, listConversations } from "@/server/services/messaging";
import { PageHeader } from "@/components/ui/misc";
import { PresenceLabel } from "@/components/app/presence";
import { ConversationList } from "../conversation-list";
import { MessagesShell } from "../layout-shell";
import { NewConversationButton } from "../new-conversation";
import { Thread } from "../thread";
import { ActionDialog } from "@/components/ui/action-dialog";
import { removeConversation } from "@/server/controllers/messages";

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const t = await getTranslations();
  let info, messages;
  try {
    // Le fil est lu d'abord : la conversation passe en « lue » avant le calcul de la liste.
    [info, messages] = await Promise.all([conversationInfo(user, id), getThread(user, id)]);
  } catch (e) { if (e instanceof AppError) notFound(); throw e; }
  const [items, people] = await Promise.all([listConversations(user), directory(user)]);
  return (
    <>
      <PageHeader title={t("nav.messages")} description={t("messages.subtitle")} actions={<NewConversationButton people={people} />} />
      <MessagesShell threadOpen list={<ConversationList items={items} activeId={id} />}>
        <header className="flex items-center gap-3 border-b border-border px-4 py-3">
          <Link href="/messages" className="rounded-md p-2 text-muted hover:bg-surface-2 lg:hidden" aria-label={t("common.back")}>
            <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
          </Link>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-sm font-semibold">{info.title}</h2>
            {(() => {
              const others = info.members.filter((m) => m.id !== user.id);
              return others.length === 1
                ? <PresenceLabel lastSeenAt={others[0].lastSeenAt} status={others[0].status} note={others[0].note} />
                : <p className="truncate text-xs text-muted">{others.map((m) => `${m.name} (${t(`roles.${m.role}`)})`).join(", ")}</p>;
            })()}
          </div>
          <ActionDialog label="" icon={<Trash2 className="h-4 w-4" />} title={t("messages.deleteConversation")} description={t("messages.deleteConversationHint")}
            action={removeConversation} hidden={{ id }} confirmLabel={t("common.delete")} confirmVariant="danger" variant="ghost" size="icon" />
        </header>
        <Thread key={id} conversationId={id} meId={user.id} initial={messages} />
      </MessagesShell>
    </>
  );
}
