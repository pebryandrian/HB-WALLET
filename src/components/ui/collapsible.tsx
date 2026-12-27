"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/cn";
import { EASE_OUT } from "@/lib/motion";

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
      <AnimatePresence initial={false}>
        {open ? (
          <motion.div
            key="collapsible-content"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.28, ease: EASE_OUT }}
            className="overflow-hidden"
          >
            <div className="mt-4">{children}</div>
          </motion.div>
        ) : null}
      </AnimatePresence>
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
      <motion.span
        aria-hidden
        animate={{ rotate: open ? 180 : 0 }}
        transition={{ duration: 0.22, ease: EASE_OUT }}
        className="flex"
      >
        <ChevronDown className="size-4 text-muted" />
      </motion.span>
    </button>
  );
}
