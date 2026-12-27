"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Moon, Sun } from "lucide-react";

import { useThemePreference } from "@/components/theme/use-theme-preference";
import { cn } from "@/lib/cn";
import { EASE_OUT } from "@/lib/motion";

/**
 * Tombol cepat ganti tema (terang ↔ gelap) untuk header halaman.
 * Ikon menunjukkan tema tujuan, mis. bulan saat tema sedang terang.
 * Perubahan langsung berlaku dan tetap disimpan ke profil seperti di Pengaturan.
 */
export function ThemeQuickToggle({ className }: { className?: string }) {
  const { theme, choose } = useThemePreference();
  const next = theme === "dark" ? "light" : "dark";
  const label = next === "dark" ? "Ganti ke mode gelap" : "Ganti ke mode terang";

  return (
    <button
      type="button"
      onClick={() => choose(next)}
      aria-label={label}
      title={label}
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition hover:bg-surface-2 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        className,
      )}
    >
      <span className="grid size-5 place-items-center overflow-hidden" aria-hidden>
        <AnimatePresence initial={false} mode="wait">
          <motion.span
            key={theme}
            initial={{ opacity: 0, rotate: -90, scale: 0.6 }}
            animate={{ opacity: 1, rotate: 0, scale: 1 }}
            exit={{ opacity: 0, rotate: 90, scale: 0.6 }}
            transition={{ duration: 0.2, ease: EASE_OUT }}
            className="grid place-items-center"
          >
            {next === "dark" ? (
              <Moon className="size-4.5 stroke-[2.4]" />
            ) : (
              <Sun className="size-4.5 stroke-[2.4]" />
            )}
          </motion.span>
        </AnimatePresence>
      </span>
    </button>
  );
}
