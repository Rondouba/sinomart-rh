import Link from "next/link";
import { cn } from "@/lib/utils";

const variants = {
  primary: "bg-primary-solid text-primary-fg hover:bg-primary-solid-hover",
  secondary: "bg-surface text-fg border border-border hover:bg-surface-2",
  ghost: "text-fg hover:bg-surface-2",
  danger: "bg-danger text-white hover:opacity-90 dark:text-bg",
  success: "bg-success text-white hover:opacity-90 dark:text-bg",
  soft: "bg-primary-soft text-primary-soft-fg hover:opacity-90",
};
const sizes = { sm: "h-10 px-3 text-sm gap-1.5 sm:h-8", md: "h-10 px-4 text-sm gap-2", lg: "h-11 px-5 text-[15px] gap-2", icon: "h-10 w-10" };
export type ButtonVariant = keyof typeof variants;
export type ButtonSize = keyof typeof sizes;

export const buttonClass = (variant: ButtonVariant = "primary", size: ButtonSize = "md", className?: string) =>
  cn(
    "inline-flex items-center justify-center rounded-md font-medium whitespace-nowrap select-none active:translate-y-px",
    "disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-2",
    variants[variant], sizes[size], className,
  );

export function Button({ variant, size, className, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button type={props.type ?? "button"} className={buttonClass(variant, size, className)} {...props} />;
}

export function LinkButton({ variant, size, className, ...props }: React.ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <Link className={buttonClass(variant, size, className)} {...props} />;
}
