"use client";

import { motion } from "framer-motion";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import { fadeUp, POP_SPRING } from "@/lib/motion";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <motion.div
      initial={fadeUp.initial}
      animate={fadeUp.animate}
      className={cn(
        "flex flex-col items-center gap-4 rounded-card border-2 border-dashed border-border bg-surface px-6 py-12 text-center shadow-nb-sm",
        className,
      )}
    >
      {icon ? (
        <motion.div
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ ...POP_SPRING, delay: 0.08 }}
          className="grid size-14 place-items-center rounded-2xl border-2 border-ink bg-accent text-ink shadow-ink-sm"
          aria-hidden
        >
          {icon}
        </motion.div>
      ) : null}
      <h3 className="font-display text-lg font-bold text-fg">{title}</h3>
      {description ? <p className="max-w-xs text-sm leading-relaxed text-muted">{description}</p> : null}
      {action}
    </motion.div>
  );
}
