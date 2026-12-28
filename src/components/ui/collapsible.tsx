"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/cn";

/** Panel yang bisa dibuka-tutup, dipakai untuk form tambah/ubah. */
export function Collapsible({
  trigger,
  children,
  defaultOpen = false,
  className,
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => React.ReactNode;
  children: React.ReactNode;
  defaultOpen?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className={className}>
      {trigger({ open, toggle: () => setOpen((v) => !v) })}
      {open ? (
        <div className="hb-panel-in overflow-hidden">
          <div className="mt-4">{children}</div>
        </div>
      ) : null}
    </div>
  );
}

export function ToggleTrigger({
  open,
  toggle,
  label,
  className,
}: {
  open: boolean;
  toggle: () => void;
  label: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={toggle}
      aria-expanded={open}
      className={cn(
        "flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border-2 border-dashed border-border bg-surface px-4 text-sm font-semibold text-fg shadow-nb-xs transition hover:bg-surface-2 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        className,
      )}
    >
      {label}
      <span aria-hidden className="hb-chevron flex">
        <ChevronDown className="size-4 text-muted" />
      </span>
    </button>
  );
}
