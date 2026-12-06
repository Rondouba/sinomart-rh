import { cloneElement, isValidElement } from "react";
import { cn } from "@/lib/utils";

const base = "w-full rounded-md border border-input-border bg-surface px-3 text-sm text-fg placeholder:text-muted focus:border-primary focus:outline-none focus-visible:outline-2 focus-visible:outline-offset-0 focus-visible:outline-primary disabled:opacity-60 aria-[invalid=true]:border-danger";

export function Input({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(base, "h-10", className)} {...props} />;
}
export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(base, "min-h-[88px] py-2", className)} {...props} />;
}
export function Select({ className, children, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(base, "h-10 pe-8", className)} {...props}>{children}</select>;
}
export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-sm font-medium text-fg", className)} {...props} />;
}
export function Field({ label, htmlFor, error, hint, required, children, className }: {
  label: string; htmlFor?: string; error?: string; hint?: string; required?: boolean; children: React.ReactNode; className?: string;
}) {
  // Le message d'erreur ou d'aide est relié au champ pour les lecteurs d'écran.
  const msgId = htmlFor && (error || hint) ? `${htmlFor}-msg` : undefined;
  const control = isValidElement(children) && typeof children.type !== "string"
    ? cloneElement(children as React.ReactElement<Record<string, unknown>>, { "aria-invalid": error ? true : undefined, "aria-describedby": msgId })
    : children;
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <Label htmlFor={htmlFor}>{label}{required && <span className="text-danger ms-0.5" aria-hidden>*</span>}</Label>
      {control}
      {error ? <p id={msgId} className="text-xs text-danger" role="alert">{error}</p> : hint ? <p id={msgId} className="text-xs text-muted">{hint}</p> : null}
    </div>
  );
}
