import Link from "next/link";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

export function PageHeader({ title, description, actions }: { title: string; description?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-fg sm:text-2xl">{title}</h1>
        {description && (typeof description === "string" ? <p className="mt-1 text-sm text-muted">{description}</p> : <div className="mt-1.5">{description}</div>)}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </div>
  );
}

export function Empty({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <Icon className="mb-1 h-6 w-6 text-muted/70" aria-hidden />
      <p className="font-medium text-fg">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Tabs({ items, active, label }: { items: { key: string; label: string; href: string; count?: number }[]; active: string; label?: string }) {
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto border-b border-border" aria-label={label}>
      {items.map((it) => (
        <Link key={it.key} href={it.href} scroll={false} aria-current={it.key === active ? "page" : undefined}
          className={cn("whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium",
            it.key === active ? "border-primary text-primary" : "border-transparent text-muted hover:text-fg")}>
          {it.label}
          {typeof it.count === "number" && <span className="ms-1.5 rounded-full bg-surface-2 px-1.5 py-0.5 text-[11px] text-muted tabular">{it.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function Stat({ label, value, hint, icon: Icon, tone = "primary", href }: {
  label: string; value: React.ReactNode; hint?: string; icon: LucideIcon; tone?: "primary" | "success" | "warning" | "danger" | "info"; href?: string;
}) {
  const bar = { primary: "bg-primary", success: "bg-success", warning: "bg-warning", danger: "bg-danger", info: "bg-info" }[tone];
  const inner = (
    <div className="relative h-full overflow-hidden rounded-lg border border-border bg-surface px-4 py-4 hover:border-primary/40">
      <span className={cn("absolute inset-y-0 start-0 w-[3px]", bar)} aria-hidden />
      <p className="flex items-center gap-1.5 text-[13px] font-medium text-muted">
        <Icon className="h-3.5 w-3.5" aria-hidden />{label}
      </p>
      <p className="mt-1.5 text-[28px] font-semibold leading-none tracking-tight text-fg tabular">{value}</p>
      {hint && <p className="mt-2 text-xs text-muted">{hint}</p>}
    </div>
  );
  return href ? <Link href={href} className="block h-full rounded-lg">{inner}</Link> : inner;
}

/** Initiales, ou photo de l'employé quand elle existe (RG45). */
export function Avatar({ text, className, src }: { text: string; className?: string; src?: string | null }) {
  if (src) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={src} alt="" loading="lazy" className={cn("h-9 w-9 shrink-0 rounded-full object-cover", className)} />;
  }
  return <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary-soft-fg", className)} aria-hidden>{text}</span>;
}

export function Alert({ tone = "info", title, children }: { tone?: "info" | "warning" | "danger" | "success"; title?: string; children?: React.ReactNode }) {
  const cls = { info: "border-info/30 bg-info-soft text-info", warning: "border-warning/30 bg-warning-soft text-warning", danger: "border-danger/30 bg-danger-soft text-danger", success: "border-success/30 bg-success-soft text-success" }[tone];
  return (
    <div className={cn("rounded-lg border px-4 py-3 text-sm", cls)} role={tone === "danger" ? "alert" : "status"}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={cn(title && "mt-0.5", "text-fg/80")}>{children}</div>}
    </div>
  );
}
