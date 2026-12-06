import { cn } from "@/lib/utils";

/** Deux colonnes sur grand écran (liste + fil) ; sur mobile, une seule colonne à la fois. */
export function MessagesShell({ list, children, threadOpen }: { list: React.ReactNode; children: React.ReactNode; threadOpen: boolean }) {
  return (
    <div className="grid h-[calc(100dvh-11rem)] min-h-[420px] overflow-hidden rounded-lg border border-border bg-surface lg:grid-cols-[320px_minmax(0,1fr)]">
      <aside className={cn("min-h-0 overflow-y-auto border-border lg:border-e", threadOpen && "hidden lg:block")}>{list}</aside>
      <section className={cn("min-h-0 flex-col", threadOpen ? "flex" : "hidden lg:flex")}>{children}</section>
    </div>
  );
}
