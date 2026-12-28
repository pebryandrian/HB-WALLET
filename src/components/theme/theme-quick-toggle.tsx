"use client";

import { Moon, Sun } from "lucide-react";

import { useThemePreference } from "@/components/theme/use-theme-preference";
import { cn } from "@/lib/cn";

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
        <span key={theme} className="hb-icon-in grid place-items-center">
          {next === "dark" ? (
            <Moon className="size-4.5 stroke-[2.4]" />
          ) : (
            <Sun className="size-4.5 stroke-[2.4]" />
          )}
        </span>
      </span>
    </button>
  );
}
