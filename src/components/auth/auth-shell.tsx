"use client";

import { motion } from "framer-motion";

import { Brand } from "@/components/layout/brand";
import { fadeUp, scaleIn } from "@/lib/motion";

export function AuthShell({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  return (
    <main className="pt-safe mx-auto flex min-h-dvh w-full max-w-md flex-col px-6">
      <motion.header
        initial={scaleIn.initial}
        animate={scaleIn.animate}
        transition={{ type: "spring", stiffness: 320, damping: 24 }}
        className="flex justify-center py-8"
      >
        <Brand size="lg" />
      </motion.header>
      <motion.section
        initial={fadeUp.initial}
        animate={fadeUp.animate}
        transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1], delay: 0.08 }}
        className="rounded-card border-2 border-border bg-surface p-6 shadow-nb-lg"
      >
        <h1 className="font-display text-2xl font-bold text-fg">{title}</h1>
        {subtitle ? <p className="mt-1.5 mb-6 text-sm text-muted">{subtitle}</p> : <div className="mb-6" />}
        {children}
      </motion.section>
      {footer ? (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.2 }}
          className="py-5 text-center text-sm text-muted"
        >
          {footer}
        </motion.div>
      ) : null}
    </main>
  );
}
