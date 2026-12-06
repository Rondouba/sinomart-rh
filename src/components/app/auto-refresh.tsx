"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Actualise la page à intervalle régulier quand l'onglet est visible, et seulement si la personne
 * a été active dans les 30 dernières minutes : la déconnexion pour inactivité reste effective.
 */
export function AutoRefresh({ everyMs = 30000 }: { everyMs?: number }) {
  const router = useRouter();
  useEffect(() => {
    let lastInput = Date.now();
    const mark = () => { lastInput = Date.now(); };
    const events = ["pointerdown", "keydown", "scroll", "pointermove"] as const;
    events.forEach((e) => window.addEventListener(e, mark, { passive: true }));
    const id = setInterval(() => {
      if (document.visibilityState === "visible" && Date.now() - lastInput < 30 * 60000) router.refresh();
    }, everyMs);
    return () => { clearInterval(id); events.forEach((e) => window.removeEventListener(e, mark)); };
  }, [router, everyMs]);
  return null;
}
