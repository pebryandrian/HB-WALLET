"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { ChevronLeft } from "lucide-react";

import { EASE_OUT, POP_SPRING } from "@/lib/motion";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { ThemeQuickToggle } from "@/components/theme/theme-quick-toggle";

/** Header halaman dengan tombol kembali opsional, dengan animasi masuk halus. */
export function PageHeader({
  title,
  subtitle,
  backHref,
  action,
}: {
  title: string;
  subtitle?: string;
  backHref?: string;
  action?: React.ReactNode;
}) {
  return (
    <motion.header
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: EASE_OUT }}
      className="flex flex-wrap items-start gap-x-3.5 gap-y-3 py-6"
    >
      {backHref ? (
        <motion.div whileTap={{ scale: 0.9 }} transition={POP_SPRING} className="mt-0.5">
          <Link
            href={backHref}
            aria-label="Kembali"
            className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          >
            <ChevronLeft aria-hidden className="size-5 stroke-[2.5]" />
          </Link>
        </motion.div>
      ) : null}
      <motion.div
        className="min-w-28 flex-1"
        initial={{ opacity: 0, y: -6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.3, ease: EASE_OUT, delay: 0.05 }}
      >
        <h1 className="font-display text-2xl leading-tight font-bold text-fg">{title}</h1>
        {subtitle ? <p className="mt-1.5 text-sm text-muted">{subtitle}</p> : null}
      </motion.div>
      <motion.div
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        transition={POP_SPRING}
        className="ml-auto flex shrink-0 items-center gap-2 self-start"
      >
        <ThemeQuickToggle />
        <NotificationBell />
        {action}
      </motion.div>
    </motion.header>
  );
}
