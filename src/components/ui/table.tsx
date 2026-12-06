import { cn } from "@/lib/utils";

export function Table({ className, children, label }: { className?: string; children: React.ReactNode; label?: string }) {
  // Zone défilante atteignable au clavier sur petit écran.
  return (
    <div className={cn("overflow-x-auto", className)} tabIndex={0} role={label ? "region" : undefined} aria-label={label}>
      <table className="w-full border-collapse text-sm">{children}</table>
    </div>
  );
}
export const Th = ({ className, ...p }: React.ThHTMLAttributes<HTMLTableCellElement>) => (
  <th className={cn("border-b border-border bg-surface-2/60 px-4 py-2.5 text-start text-xs font-semibold uppercase tracking-wide text-muted whitespace-nowrap", className)} {...p} />
);
export const Td = ({ className, ...p }: React.TdHTMLAttributes<HTMLTableCellElement>) => (
  <td className={cn("border-b border-border px-4 py-3 align-middle", className)} {...p} />
);
export const Tr = ({ className, ...p }: React.HTMLAttributes<HTMLTableRowElement>) => (
  <tr className={cn("hover:bg-surface-2/50", className)} {...p} />
);
