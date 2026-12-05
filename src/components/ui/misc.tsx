import Link from "next/link";
import { cn } from "@/lib/utils";
import type { LucideIcon } from "lucide-react";

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold tracking-tight text-fg sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 no-print">{actions}</div>}
    </div>
  );
}

export function Empty({ icon: Icon, title, description, action }: { icon: LucideIcon; title: string; description?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-14 text-center">
      <div className="mb-1 grid h-12 w-12 place-items-center rounded-full bg-surface-2 text-muted"><Icon className="h-5 w-5" aria-hidden /></div>
      <p className="font-medium text-fg">{title}</p>
      {description && <p className="max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Tabs({ items, active }: { items: { key: string; label: string; href: string; count?: number }[]; active: string }) {
  return (
    <nav className="-mb-px flex gap-1 overflow-x-auto border-b border-border" aria-label="Tabs">
      {items.map((it) => (
        <Link key={it.key} href={it.href} scroll={false} aria-current={it.key === active ? "page" : undefined}
          className={cn("whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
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
  const toneCls = { primary: "bg-primary-soft text-primary", success: "bg-success-soft text-success", warning: "bg-warning-soft text-warning", danger: "bg-danger-soft text-danger", info: "bg-info-soft text-info" }[tone];
  const inner = (
    <div className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface p-5 transition-shadow hover:shadow-sm">
      <div className="min-w-0">
        <p className="text-sm text-muted">{label}</p>
        <p className="mt-2 text-3xl font-semibold tracking-tight text-fg tabular">{value}</p>
        {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
      </div>
      <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-lg", toneCls)}><Icon className="h-5 w-5" aria-hidden /></div>
    </div>
  );
  return href ? <Link href={href} className="block rounded-xl">{inner}</Link> : inner;
}

export function Avatar({ text, className }: { text: string; className?: string }) {
  return <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-soft text-xs font-semibold text-primary", className)} aria-hidden>{text}</span>;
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
