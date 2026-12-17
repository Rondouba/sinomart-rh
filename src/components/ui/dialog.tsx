"use client";
import { createContext, useContext, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";

const Ctx = createContext<{ close: () => void }>({ close: () => {} });
export const useDialog = () => useContext(Ctx);

export function Dialog({ trigger, title, description, children, size = "md", defaultOpen = false }: {
  trigger: (open: () => void) => React.ReactNode; title: string; description?: string; children: React.ReactNode; size?: "sm" | "md" | "lg";
  /** Ouvert dès l'affichage (ex. « Écrire à… » depuis une fiche). */
  defaultOpen?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(defaultOpen);
  const t = useTranslations("common");
  const titleId = useId();
  // La fenêtre est rendue à la racine de la page : un déclencheur placé dans un menu déroulant
  // (qui se referme au clic) ne la masque pas avec lui.
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open, host]);
  const close = () => setOpen(false);
  const dialog = (
      <dialog ref={ref} onClose={close} onCancel={close} aria-labelledby={titleId}
        className={cn("m-auto w-[calc(100%-2rem)] rounded-lg border border-border bg-surface p-0 text-start text-fg shadow-[0_16px_48px_rgb(0_0_0/0.22)]",
          { sm: "max-w-sm", md: "max-w-lg", lg: "max-w-2xl" }[size])}>
        {open && (
          <Ctx.Provider value={{ close }}>
            <div className="flex items-start justify-between gap-4 border-b border-border px-5 py-4">
              <div>
                <h2 id={titleId} className="text-base font-semibold">{title}</h2>
                {description && <p className="mt-1 text-sm text-muted">{description}</p>}
              </div>
              <button type="button" onClick={close} className="-m-1.5 rounded-md p-2.5 text-muted hover:bg-surface-2 hover:text-fg" aria-label={t("close")}>
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="max-h-[75dvh] overflow-y-auto px-5 py-4">{children}</div>
          </Ctx.Provider>
        )}
      </dialog>
  );
  return (
    <>
      {trigger(() => setOpen(true))}
      {host && createPortal(dialog, host)}
    </>
  );
}
