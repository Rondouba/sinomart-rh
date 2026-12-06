import { getTranslations } from "next-intl/server";
import { MessagesSquare } from "lucide-react";
import { requireUser } from "@/server/auth/rbac";
import { directory, listConversations } from "@/server/services/messaging";
import { PageHeader } from "@/components/ui/misc";
import { ConversationList } from "./conversation-list";
import { MessagesShell } from "./layout-shell";
import { NewConversationButton } from "./new-conversation";

export async function generateMetadata() {
  return { title: (await getTranslations("nav"))("messages") };
}

export default async function MessagesPage({ searchParams }: { searchParams: Promise<{ to?: string }> }) {
  const user = await requireUser();
  const t = await getTranslations();
  const sp = await searchParams;
  const [items, people] = await Promise.all([listConversations(user), directory(user)]);
  const presetTo = people.some((p) => p.id === sp.to) ? sp.to : undefined;
  return (
    <>
      <PageHeader title={t("nav.messages")} description={t("messages.subtitle")} actions={<NewConversationButton people={people} presetTo={presetTo} />} />
      <MessagesShell threadOpen={false} list={<ConversationList items={items} />}>
        <div className="grid flex-1 place-items-center p-6 text-center text-sm text-muted">
          <div><MessagesSquare className="mx-auto mb-2 h-7 w-7 text-muted/70" aria-hidden />{t("messages.pick")}</div>
        </div>
      </MessagesShell>
    </>
  );
}
