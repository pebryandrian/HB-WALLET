"use client";

import { Moon, Sun } from "lucide-react";

import { useTheme } from "@/components/theme/theme-provider";
import { SlidingTabs, type SlidingTabOption } from "@/components/ui/sliding-tabs";
import type { AppTheme } from "@/lib/theme";

const OPTIONS: readonly SlidingTabOption<AppTheme>[] = [
  {
    value: "light",
    label: (
      <>
        <Sun aria-hidden className="size-4" /> Terang
      </>
    ),
  },
  {
    value: "dark",
    label: (
      <>
        <Moon aria-hidden className="size-4" /> Gelap
      </>
    ),
  },
];

/**
 * Pemilih tema Terang/Gelap. Pil aktif meluncur mengikuti tombol yang dipilih
 * (pola measured indicator), sama seperti tab periode Statistik.
 */
export function ThemeToggle({ onSelect }: { onSelect?: (theme: AppTheme) => void }) {
  const { theme, setTheme } = useTheme();

  function choose(next: AppTheme) {
    // `onSelect` (mis. di Pengaturan) bertanggung jawab menerapkan + menyimpan.
    if (onSelect) onSelect(next);
    else setTheme(next);
  }

  return (
    <SlidingTabs label="Tema tampilan" options={OPTIONS} value={theme} onChange={choose} />
  );
}
