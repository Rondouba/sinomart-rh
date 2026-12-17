"use client";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import { unstable_rethrow, useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { buttonClass, type ButtonSize, type ButtonVariant } from "./button";
import { Field } from "./field";
import type { ActionResult } from "@/server/controllers/result";
import { MAX_UPLOAD, shrinkImage } from "@/lib/client-files";

type Action = (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;
const ErrorsCtx = createContext<Record<string, string> | undefined>(undefined);
const PendingCtx = createContext<boolean | null>(null);

export function ActionForm({ action, children, className, onSuccess, resetOnSuccess, silent }: {
  action: Action; children: React.ReactNode; className?: string;
  onSuccess?: (r: ActionResult & { ok: true }) => void; resetOnSuccess?: boolean; silent?: boolean;
}) {
  // Un envoi qui échoue avant d'atteindre l'action (réseau coupé, envoi trop lourd, serveur indisponible) est
  // signalé dans un message au lieu d'afficher la page d'erreur ; la saisie reste en place.
  const [state, formAction, sending] = useActionState(async (prev: ActionResult | null, fd: FormData): Promise<ActionResult> => {
    try { return await action(prev, fd); }
    catch (err) { unstable_rethrow(err); console.error(err); return { ok: false, error: navigator.onLine ? "errors.sendFailed" : "errors.offline" }; }
  }, null);
  const [preparing, setPreparing] = useState(false);
  const pending = sending || preparing;
  const t = useTranslations();
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const tr = (k?: string) => (k && t.has(k) ? t(k) : t("errors.unexpected"));

  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      if (state.message && !silent) toast.success(tr(state.message));
      if (resetOnSuccess) formRef.current?.reset();
      onSuccess?.(state);
      if (state.redirect) router.push(state.redirect);
    } else {
      toast.error(tr(state.error));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const fields = state && !state.ok && state.fields
    ? Object.fromEntries(Object.entries(state.fields).map(([k, v]) => [k, tr(v)]))
    : undefined;
  return (
    <ErrorsCtx.Provider value={fields}>
      <PendingCtx.Provider value={pending}>
        {/* Soumission manuelle : les champs saisis restent en place en cas d'erreur (pas de remise à zéro automatique). */}
        <form ref={formRef} className={className} noValidate onSubmit={async (e) => {
          e.preventDefault();
          if (pending) return;
          const fd = new FormData(e.currentTarget);
          // Photos et pièces jointes : réduites ici, sinon une photo de téléphone dépasse la limite d'envoi du serveur.
          const entries = [...fd.entries()].filter((x): x is [string, File] => x[1] instanceof File && x[1].size > 0);
          if (entries.length) {
            setPreparing(true);
            try {
              const ready = await Promise.all(entries.map(async ([k, f]) => [k, await shrinkImage(f)] as const));
              if (ready.some(([, f]) => f.size > MAX_UPLOAD)) { toast.error(t("errors.fileTooLarge")); return; }
              for (const k of new Set(ready.map(([k]) => k))) fd.delete(k);
              for (const [k, f] of ready) fd.append(k, f, f.name);
            } finally { setPreparing(false); }
          }
          startTransition(() => formAction(fd));
        }}>{children}</form>
      </PendingCtx.Provider>
    </ErrorsCtx.Provider>
  );
}

export function FormField(props: Omit<React.ComponentProps<typeof Field>, "error"> & { name: string }) {
  const errors = useContext(ErrorsCtx);
  return <Field {...props} htmlFor={props.htmlFor ?? props.name} error={errors?.[props.name]} />;
}

export function SubmitButton({ children, variant = "primary", size = "md", className, disabled }: {
  children: React.ReactNode; variant?: ButtonVariant; size?: ButtonSize; className?: string; disabled?: boolean;
}) {
  const ctx = useContext(PendingCtx);
  const status = useFormStatus();
  const pending = ctx ?? status.pending;
  return (
    <button type="submit" disabled={pending || disabled} aria-busy={pending} className={buttonClass(variant, size, className)}>
      {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}
