"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion } from "framer-motion";
import { BarChart3, Home, PiggyBank, Receipt, Settings } from "lucide-react";

import { useSlidingRect } from "@/components/motion/use-sliding-rect";
import { cn } from "@/lib/cn";
import { POP_SPRING, SLIDE_SPRING } from "@/lib/motion";

const items = [
  { href: "/dashboard", label: "Beranda", icon: Home },
  { href: "/transaksi", label: "Transaksi", icon: Receipt },
  { href: "/budget", label: "Budget", icon: PiggyBank },
  { href: "/laporan", label: "Statistik", icon: BarChart3 },
  { href: "/pengaturan", label: "Pengaturan", icon: Settings },
] as const;

export function BottomNav() {
  const pathname = usePathname();
  const activeIndex = items.findIndex(
    ({ href }) => pathname === href || pathname.startsWith(`${href}/`),
  );
  const { containerRef, itemRefs, rect } = useSlidingRect<HTMLUListElement>(
    activeIndex,
    items.length,
  );

  return (
    <motion.nav
      aria-label="Navigasi utama"
      initial={{ y: 48, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ type: "spring", stiffness: 300, damping: 28 }}
      className="pb-safe fixed inset-x-0 bottom-0 z-30 border-t-2 border-border bg-surface"
    >
      <ul
        ref={containerRef}
        className="relative mx-auto grid max-w-lg grid-cols-5 px-2 pt-2 pb-2 lg:max-w-2xl"
      >
        {rect ? (
          <motion.span
            aria-hidden
            initial={false}
            animate={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
            transition={SLIDE_SPRING}
            className="absolute z-0 rounded-xl border-2 border-ink bg-accent shadow-ink-xs"
          />
        ) : null}
        {items.map(({ href, label, icon: Icon }, index) => {
          const active = index === activeIndex;
          return (
            <li key={href} className="relative px-1.5 py-1">
              <Link
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative z-10 flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold transition-colors",
                  active ? "text-ink" : "text-muted hover:text-fg",
                )}
              >
                <motion.span
                  aria-hidden
                  className="relative z-10"
                  animate={active ? { scale: 1.08, y: -1 } : { scale: 1, y: 0 }}
                  transition={POP_SPRING}
                >
                  <Icon className={cn("size-5", active && "stroke-[2.5]")} />
                </motion.span>
                <span className="relative z-10">{label}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </motion.nav>
  );
}
