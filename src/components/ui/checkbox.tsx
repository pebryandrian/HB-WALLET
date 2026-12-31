"use client";

import type { InputHTMLAttributes, ReactNode } from "react";
import { Check } from "lucide-react";

import { cn } from "@/lib/cn";

type CheckboxBaseProps = Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "id"> & {
  id: string;
  label: ReactNode;
  description?: ReactNode;
  className?: string;
  /** Kelas tambahan untuk teks label (mis. `font-bold`). */
  labelClassName?: string;
};

/**
 * Kotak centang & sakelar bergaya neo-brutalis, pengganti `<input type="checkbox">`
 * polos yang tampilannya berbeda tiap browser. Input asli tetap dirender
 * (`sr-only`) supaya formulir, keyboard, dan pembaca layar bekerja seperti biasa.
 */
export function Checkbox({
  variant = "box",
  ...props
}: CheckboxBaseProps & { variant?: "box" | "switch" }) {
  return variant === "switch" ? <CheckboxSwitch {...props} /> : <CheckboxBox {...props} />;
}

function CheckboxBox({
  id,
  label,
  description,
  className,
  labelClassName,
  ...rest
}: CheckboxBaseProps) {
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex cursor-pointer items-start gap-2.5 text-xs font-medium text-fg",
        rest.disabled && "cursor-not-allowed opacity-60",
        className,
      )}
    >
      <input id={id} type="checkbox" className="peer sr-only" {...rest} />
      <span
        aria-hidden
        className="mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border-2 border-ink bg-surface text-transparent shadow-ink-xs transition-colors peer-checked:bg-accent peer-checked:text-ink peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-fg"
      >
        <Check className="size-3.5 stroke-[3]" />
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block", labelClassName)}>{label}</span>
        {description ? <span className="mt-0.5 block text-muted">{description}</span> : null}
      </span>
    </label>
  );
}

function CheckboxSwitch({
  id,
  label,
  description,
  className,
  labelClassName,
  ...rest
}: CheckboxBaseProps) {
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex min-h-12 cursor-pointer items-center justify-between gap-3 py-2.5",
        rest.disabled && "cursor-not-allowed opacity-60",
        className,
      )}
    >
      <span className="min-w-0 flex-1">
        <span className={cn("block text-sm font-semibold text-fg", labelClassName)}>{label}</span>
        {description ? <span className="mt-0.5 block text-xs text-muted">{description}</span> : null}
      </span>
      <input id={id} type="checkbox" className="peer sr-only" {...rest} />
      <span
        aria-hidden
        className="relative h-6 w-11 shrink-0 rounded-full border-2 border-ink bg-surface-2 shadow-nb-xs transition-colors after:absolute after:top-1/2 after:left-[2px] after:size-4 after:-translate-y-1/2 after:rounded-full after:border-2 after:border-ink after:bg-paper after:transition-transform peer-checked:bg-accent peer-checked:after:translate-x-5 peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-fg"
      />
    </label>
  );
}
