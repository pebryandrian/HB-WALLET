"use client";

import { Eye, EyeOff } from "lucide-react";

import { cn } from "@/lib/cn";
import { usePrivacyMode, useTogglePrivacyMode } from "@/components/privacy/privacy-provider";

/**
 * Tombol cepat mode privasi (sembunyikan nominal) untuk header halaman.
 * Status tersimpan di perangkat (localStorage + cookie) dan langsung berlaku
 * untuk semua komponen yang memakai `usePrivateRupiah`.
 */
export function PrivacyQuickToggle({ className }: { className?: string }) {
  const hidden = usePrivacyMode();
  const toggle = useTogglePrivacyMode();
  const label = hidden ? "Tampilkan nominal" : "Sembunyikan nominal (mode privasi)";

  return (
    <button
      type="button"
      onClick={() => toggle()}
      aria-label={label}
      aria-pressed={hidden}
      title={label}
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition hover:bg-surface-2 active:translate-x-[2px] active:translate-y-[2px] active:shadow-none",
        hidden && "bg-block-blue text-ink",
        className,
      )}
    >
      <span key={String(hidden)} className="hb-icon-in grid place-items-center" aria-hidden>
        {hidden ? <EyeOff className="size-4.5 stroke-[2.4]" /> : <Eye className="size-4.5 stroke-[2.4]" />}
      </span>
    </button>
  );
}
