"use client";
import { useRef, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

/**
 * Formulaire de filtres appliqués immédiatement : un choix dans une liste ou une date
 * met la page à jour sans bouton « Filtrer » ; la saisie de texte attend une courte pause.
 * La navigation reste côté client (pas de rechargement complet) et l'URL garde les filtres.
 */
export function FilterForm({ children, className, keep = [] }: { children: React.ReactNode; className?: string; keep?: string[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ref = useRef<HTMLFormElement>(null);

  const apply = () => {
    const form = ref.current;
    if (!form) return;
    const params = new URLSearchParams();
    for (const [k, v] of new FormData(form)) if (typeof v === "string" && v.trim()) params.set(k, v.trim());
    // Paramètres à conserver qui ne sont pas des champs du formulaire (onglet actif, etc.).
    const current = new URLSearchParams(window.location.search);
    for (const k of keep) { const v = current.get(k); if (v && !params.has(k)) params.set(k, v); }
    const qs = params.toString();
    start(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  return (
    <form ref={ref} role="search" aria-busy={pending}
      className={cn(className, pending && "[&_input]:opacity-80")}
      onSubmit={(e) => { e.preventDefault(); apply(); }}
      onChange={(e) => {
        const el = e.nativeEvent.target as HTMLInputElement;
        if (timer.current) clearTimeout(timer.current);
        if (el.type === "text" || el.type === "search") timer.current = setTimeout(apply, 300);
        else apply();
      }}>
      {children}
      {pending && <span className="sr-only" aria-live="polite">…</span>}
    </form>
  );
}
