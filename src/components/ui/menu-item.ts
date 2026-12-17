import { cn } from "@/lib/utils";

/** Classe d'une entrée de menu : à passer aux déclencheurs de fenêtres placés dans un `Menu`. */
export const menuItemClass = (tone: "default" | "danger" = "default") =>
  cn("flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-start text-sm hover:bg-surface-2 focus-visible:bg-surface-2 focus-visible:outline-none [&_svg]:h-4 [&_svg]:w-4 [&_svg]:shrink-0",
    tone === "danger" ? "text-danger" : "text-fg");
