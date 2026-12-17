"use client";
import { useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
export { menuItemClass } from "./menu-item";

/**
 * Menu déroulant « ⋯ » d'une ligne de tableau : les actions tiennent dans une seule colonne étroite.
 * Il se referme au choix d'une entrée, à un clic à l'extérieur ou avec Échap.
 */
export function Menu({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  const [pos, setPos] = useState<{ top?: number; bottom?: number; right: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const id = useId();
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => setHost(document.body), []);
  const open = pos !== null;
  const close = () => setPos(null);
  // Le menu est placé par rapport à l'écran (et rendu à la racine) : la zone défilante d'un tableau ne le coupe pas.
  const place = () => {
    const b = button.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    const below = window.innerHeight - r.bottom > 260;
    setPos({ right: Math.max(8, window.innerWidth - r.right), ...(below ? { top: r.bottom + 4 } : { bottom: window.innerHeight - r.top + 4 }) });
  };
  const toggle = () => (open ? close() : place());
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const n = e.target as Node;
      if (!panel.current?.contains(n) && !button.current?.contains(n)) close();
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") { close(); button.current?.focus(); } };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    // Au défilement ou au redimensionnement, le menu suit son bouton.
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      document.removeEventListener("pointerdown", onDown); document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true);
    };
  }, [open]);
  return (
    <div className={cn("inline-block", className)}>
      <button ref={button} type="button" aria-haspopup="menu" aria-expanded={open} aria-controls={id} aria-label={label} title={label} onClick={toggle}
        className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-surface-2 hover:text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-solid">
        <MoreHorizontal className="h-5 w-5" aria-hidden />
      </button>
      {/* Toujours monté (les fenêtres des entrées y gardent leur état) ; seulement masqué quand il est fermé. */}
      {host && createPortal(
        <div ref={panel} id={id} role="menu" aria-label={label} hidden={!open} onClick={close}
          style={pos ? { position: "fixed", right: pos.right, top: pos.top, bottom: pos.bottom } : undefined}
          className="z-40 min-w-56 rounded-lg border border-border bg-surface p-1 text-start shadow-[0_8px_24px_rgb(0_0_0/0.18)]">
          {children}
        </div>, host)}
    </div>
  );
}

export function MenuSeparator() {
  return <div role="separator" className="my-1 h-px bg-border" />;
}
