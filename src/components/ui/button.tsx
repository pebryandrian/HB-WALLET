import { cn } from "@/lib/cn";
import type { ButtonHTMLAttributes, ReactNode, Ref } from "react";

type Variant = "primary" | "secondary" | "ghost" | "danger";
type Size = "md" | "lg";

/** Efek tekan khas neo-brutalism: tombol turun ke arah bayangannya. */
const press =
  "active:translate-x-[3px] active:translate-y-[3px] active:shadow-none disabled:translate-x-0 disabled:translate-y-0 disabled:shadow-none";

const variants: Record<Variant, string> = {
  /* Tombol blok (kuning/merah) selalu memakai tinta & bayangan gelap di kedua tema. */
  primary: `border-2 border-ink bg-accent font-bold text-ink shadow-ink-sm hover:brightness-105 disabled:opacity-50 ${press}`,
  secondary: `border-2 border-border bg-surface font-semibold text-fg shadow-nb-sm hover:bg-surface-2 disabled:opacity-50 ${press}`,
  ghost: "text-muted hover:bg-surface-2 hover:text-fg active:scale-[0.97] disabled:opacity-40",
  danger: `border-2 border-ink bg-block-red font-bold text-ink shadow-ink-sm hover:brightness-95 disabled:opacity-50 ${press}`,
};

const sizes: Record<Size, string> = {
  md: "min-h-11 px-4 text-sm rounded-xl",
  lg: "min-h-12 px-6 text-base rounded-2xl",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  leading?: ReactNode;
  fullWidth?: boolean;
  ref?: Ref<HTMLButtonElement>;
}

export function Button({
  variant = "primary",
  size = "md",
  loading,
  leading,
  fullWidth,
  className,
  children,
  disabled,
  ref,
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      className={cn(
        "inline-flex select-none items-center justify-center gap-2 duration-150 ease-out transition-[transform,box-shadow,filter,background-color,color,border-color] disabled:pointer-events-none",
        "focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-fg",
        variants[variant],
        sizes[size],
        fullWidth && "w-full",
        className,
      )}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? (
        <span
          className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden
        />
      ) : (
        leading
      )}
      {children}
    </button>
  );
}
