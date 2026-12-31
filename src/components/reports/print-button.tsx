"use client";

import { Printer } from "lucide-react";

/** Tombol cetak / simpan PDF memakai dialog cetak bawaan browser (tanpa library). */
export function PrintButton({ label = "Cetak / Simpan PDF" }: { label?: string }) {
  return (
    <button
      type="button"
      data-print-hide
      onClick={() => window.print()}
      aria-label={label}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border-2 border-ink bg-accent px-4 text-sm font-bold text-ink shadow-ink-sm transition active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
    >
      <Printer aria-hidden className="size-4 stroke-[2.6]" />
      {label}
    </button>
  );
}
