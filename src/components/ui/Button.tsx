import clsx from "clsx";
import type { ButtonHTMLAttributes, ReactNode } from "react";

type Variant = "primary" | "secondary" | "ghost" | "navy" | "danger";
type Size = "sm" | "md" | "lg" | "icon";

const variants: Record<Variant, string> = {
  primary:
    "bg-brand text-white hover:bg-brand-600 shadow-[0_1px_2px_rgba(11,117,83,0.25)] disabled:bg-brand/50",
  secondary:
    "bg-surface text-ink border border-line-strong hover:border-green/50 hover:text-green-700 dark:hover:text-green",
  ghost: "text-muted hover:bg-surface-3 hover:text-ink",
  navy: "bg-navy text-white hover:bg-navy-700",
  danger: "bg-red text-white hover:bg-red/90",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-[12.5px] gap-1.5 rounded-lg",
  md: "h-10 px-4 text-[13.5px] gap-2 rounded-xl",
  lg: "h-12 px-5 text-[14.5px] gap-2.5 rounded-xl",
  icon: "size-10 rounded-xl justify-center",
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  children?: ReactNode;
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      {...props}
      className={clsx(
        "pressable inline-flex select-none items-center justify-center font-semibold disabled:cursor-not-allowed disabled:opacity-60",
        variants[variant],
        sizes[size],
        className
      )}
    >
      {children}
    </button>
  );
}
