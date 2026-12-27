"use client";

import { motion } from "framer-motion";

import { cn } from "@/lib/cn";
import type { BudgetStatus } from "@/lib/finance/budget";

const colors: Record<BudgetStatus | "accent", string> = {
  aman: "bg-block-green",
  waspada: "bg-block-orange",
  lewat: "bg-block-red",
  accent: "bg-accent",
};

export function ProgressBar({
  value,
  status = "accent",
  label,
  className,
}: {
  /** 0..100+ */
  value: number;
  status?: BudgetStatus | "accent";
  label?: string;
  className?: string;
}) {
  const width = Math.max(0, Math.min(100, value));
  return (
    <div
      className={cn(
        "h-3 w-full overflow-hidden rounded-full border-2 border-border bg-surface-2",
        className,
      )}
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(width)}
      aria-label={label}
    >
      <motion.div
        className={cn("h-full rounded-full", colors[status])}
        initial={{ width: 0 }}
        animate={{ width: `${width}%` }}
        transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
      />
    </div>
  );
}
