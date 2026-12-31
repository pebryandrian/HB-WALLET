"use client";

import { useSyncExternalStore } from "react";
import type { ReactNode } from "react";

import { cn } from "@/lib/cn";
import { formatCompactRupiah, formatRupiah } from "@/lib/finance/format";
import { readPrivacyMode, togglePrivacyMode, HIDDEN_MONEY } from "@/lib/privacy";

const CHANGE_EVENT = "hb-privacy-change";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

function getSnapshot(): boolean {
  return readPrivacyMode();
}

function getServerSnapshot(): boolean {
  return false;
}

/** Status mode privasi aktif (dibaca dari DOM/localStorage sebelum hidrasi). */
export function usePrivacyMode(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

/** Untuk dipakai komponen lain bila perlu memicu perubahan dari luar. */
export function useTogglePrivacyMode(): () => boolean {
  return togglePrivacyMode;
}

/**
 * Format rupiah yang menghormati mode privasi. Saat aktif, nominal diganti
 * `Rp•••••` (tanda minus/plus tetap dipertahankan bila diminta), sehingga
 * teks kalimat dan aria-label tidak membocorkan angka.
 */
export function usePrivateRupiah(): {
  hidden: boolean;
  money: (amount: number) => string;
  signed: (amount: number, kind?: "income" | "expense" | "neutral") => string;
  compact: (amount: number) => string;
} {
  const hidden = usePrivacyMode();
  const money = (amount: number) => (hidden ? (amount < 0 ? `−${HIDDEN_MONEY}` : HIDDEN_MONEY) : formatRupiah(amount));
  return {
    hidden,
    money,
    signed: (amount: number, kind: "income" | "expense" | "neutral" = "neutral") => {
      const abs = Math.abs(amount);
      const base = hidden ? HIDDEN_MONEY : formatRupiah(abs);
      if (kind === "income") return `+${base}`;
      if (kind === "expense") return `−${base}`;
      return amount < 0 ? `−${base}` : base;
    },
    compact: (amount: number) => (hidden ? HIDDEN_MONEY : formatCompactRupiah(amount)),
  };
}

/** Bungkus teks/angka sensitif agar ikut tersamar di mana pun dipakai. */
export function Private({ children }: { children: ReactNode }) {
  const hidden = usePrivacyMode();
  if (!hidden) return <>{children}</>;
  return <span aria-label="Nominal disembunyikan">{HIDDEN_MONEY}</span>;
}

/**
 * Nominal rupiah yang ikut tersamar di mode privasi. Bisa dipakai dari server
 * component (sebagai client leaf) maupun client component.
 */
export function Money({
  amount,
  signed = "neutral",
  className,
}: {
  amount: number;
  signed?: "income" | "expense" | "transfer" | "neutral";
  className?: string;
}) {
  const hidden = usePrivacyMode();
  const abs = Math.abs(amount);
  const base = hidden ? HIDDEN_MONEY : formatRupiah(abs);
  const text =
    signed === "income"
      ? `+${base}`
      : signed === "expense"
        ? `−${base}`
        : amount < 0
          ? `−${base}`
          : base;
  return (
    <span
      className={cn(className, hidden ? "hb-money-mask" : "hb-money-real")}
      data-money={hidden ? "mask" : "real"}
    >
      {text}
    </span>
  );
}
