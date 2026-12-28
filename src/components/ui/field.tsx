"use client";

import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";

import { cn } from "@/lib/cn";

const base =
  "w-full rounded-xl border-2 border-border bg-surface px-4 py-3 text-base text-fg shadow-nb-xs placeholder:text-muted/70 " +
  "transition-shadow focus:shadow-nb focus:outline-none disabled:opacity-60";

/**
 * Label + control + hint/error. Dirender server-side tanpa Framer Motion:
 * pesan error/hint hanya muncul setelah interaksi, jadi animasi CSS ringan
 * sudah cukup dan setiap Field tidak perlu membawa runtime motion.
 */
export function Field({
  label,
  hint,
  error,
  htmlFor,
  children,
  className,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  htmlFor?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <label htmlFor={htmlFor} className="text-sm font-semibold text-fg">
        {label}
      </label>
      {children}
      {error ? (
        <p className="hb-enter text-xs font-medium text-danger" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(base, "min-h-11", className)} {...rest} />;
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(base, "min-h-20 resize-none", className)} {...rest} />;
}

export function Select({ className, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select className={cn(base, "min-h-11", className)} {...rest} />;
}
