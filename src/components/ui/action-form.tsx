"use client";
import { createContext, startTransition, useActionState, useContext, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { buttonClass, type ButtonSize, type ButtonVariant } from "./button";
import { Field } from "./field";
import type { ActionResult } from "@/server/controllers/result";

type Action = (prev: ActionResult | null, fd: FormData) => Promise<ActionResult>;
const ErrorsCtx = createContext<Record<string, string> | undefined>(undefined);
const PendingCtx = createContext<boolean | null>(null);

export function ActionForm({ action, children, className, onSuccess, resetOnSuccess, silent }: {
  action: Action; children: React.ReactNode; className?: string;
  onSuccess?: (r: ActionResult & { ok: true }) => void; resetOnSuccess?: boolean; silent?: boolean;
}) {
  const [state, formAction, pending] = useActionState(action, null);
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
      else router.refresh();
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
        <form ref={formRef} className={className} noValidate onSubmit={(e) => {
          e.preventDefault();
          if (pending) return;
          const fd = new FormData(e.currentTarget);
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
