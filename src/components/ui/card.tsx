"use client";

import { motion, type HTMLMotionProps } from "framer-motion";

import { cn } from "@/lib/cn";
import { EASE_OUT } from "@/lib/motion";

export function Card({ className, ...rest }: HTMLMotionProps<"div">) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: EASE_OUT }}
      className={cn("rounded-card border-2 border-border bg-surface p-5 shadow-nb", className)}
      {...rest}
    />
  );
}

export function SectionTitle({
  children,
  action,
}: {
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-3">
      <h2 className="text-sm font-bold tracking-wide text-muted uppercase">{children}</h2>
      {action}
    </div>
  );
}
