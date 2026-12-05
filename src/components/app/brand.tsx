import { cn } from "@/lib/utils";

export function Brand({ tone = "default", compact }: { tone?: "default" | "light"; compact?: boolean }) {
  return (
    <div className="relative flex items-center gap-2.5">
      <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#1f4fd1] text-[15px] font-bold text-white shadow-sm" aria-hidden>S</span>
      {!compact && (
        <span className={cn("text-[15px] font-semibold tracking-tight", tone === "light" ? "text-white" : "text-fg")}>
          Sinomart <span className={tone === "light" ? "text-[#8fb0ff]" : "text-primary"}>RH</span>
        </span>
      )}
    </div>
  );
}
