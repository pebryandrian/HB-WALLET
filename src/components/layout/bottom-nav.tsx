"use client";

import { usePathname } from "next/navigation";
import { BarChart3, Home, PiggyBank, Receipt, Settings } from "lucide-react";

import { OfflineAwareLink } from "@/components/offline/offline-aware-link";
import { usePillRect } from "@/components/motion/pill-indicator";
import { cn } from "@/lib/cn";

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
  const { containerRef, itemRefs, pillStyle } = usePillRect<HTMLUListElement>(
    activeIndex,
    items.length,
  );

  return (
    <nav
      aria-label="Navigasi utama"
      className="hb-nav-enter pb-safe fixed inset-x-0 bottom-0 z-30 border-t-2 border-border bg-surface"
    >
      <ul
        ref={containerRef}
        className="relative mx-auto grid max-w-lg grid-cols-5 px-2 pt-2 pb-2 lg:max-w-2xl"
      >
        {pillStyle ? (
          <span
            aria-hidden
            className="hb-pill absolute z-0 rounded-xl border-2 border-ink bg-accent shadow-ink-xs"
            style={pillStyle}
          />
        ) : null}
        {items.map(({ href, label, icon: Icon }, index) => {
          const active = index === activeIndex;
          return (
            <li key={href} className="relative px-1.5 py-1">
              <OfflineAwareLink
                ref={(el) => {
                  itemRefs.current[index] = el;
                }}
                href={href}
                ariaCurrent={active ? "page" : undefined}
                className={cn(
                  "relative z-10 flex min-h-14 flex-col items-center justify-center gap-1 rounded-xl text-[11px] font-semibold transition-colors",
                  active ? "text-ink" : "text-muted hover:text-fg",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "relative z-10 transition-transform duration-200",
                    active ? "-translate-y-px scale-[1.08]" : "scale-100",
                  )}
                >
                  <Icon className={cn("size-5", active && "stroke-[2.5]")} />
                </span>
                <span className="relative z-10">{label}</span>
              </OfflineAwareLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
