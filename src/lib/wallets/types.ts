import type { CSSProperties } from "react";

import type { WalletType } from "@/types/db";

export const WALLET_TYPE_LABEL: Record<WalletType, string> = {
  cash: "Tunai",
  bank: "Rekening Bank",
  ewallet: "E-Wallet",
  credit_card: "Kartu Kredit",
  paylater: "PayLater",
};

export const WALLET_TYPE_HINT: Record<WalletType, string> = {
  cash: "Uang fisik di dompet",
  bank: "BCA, Mandiri, BRI, dll.",
  ewallet: "GoPay, OVO, DANA, ShopeePay",
  credit_card: "Saldo bisa minus (utang)",
  paylater: "Kredivo, SPayLater, dll.",
};

/** Kunci ikon (lihat `lib/icons.ts`) untuk tiap jenis dompet. */
export const WALLET_TYPE_ICON: Record<WalletType, string> = {
  cash: "banknote",
  bank: "landmark",
  ewallet: "smartphone",
  credit_card: "credit-card",
  paylater: "receipt",
};

/** Tipe yang saldonya wajar negatif (utang), dipakai untuk pewarnaan angka. */
export const LIABILITY_TYPES: WalletType[] = ["credit_card", "paylater"];

/**
 * Gradasi "kartu ATM" per jenis dompet (teks selalu tinta gelap `text-ink`).
 * Warna ujung dijaga cukup terang supaya kontras teks tetap terbaca.
 */
export const WALLET_CARD_GRADIENT: Record<WalletType, string> = {
  cash: "bg-gradient-to-br from-[#c3f5cc] via-[#8ce99a] to-[#5fd47a]",
  bank: "bg-gradient-to-br from-[#c4e8ff] via-[#8fd3ff] to-[#6bbdf7]",
  ewallet: "bg-gradient-to-br from-[#ffc8dc] via-[#ffa3c2] to-[#f4679a]",
  credit_card: "bg-gradient-to-br from-[#ffe9a8] via-[#ffd233] to-[#ffb067]",
  paylater: "bg-gradient-to-br from-[#e6dcff] via-[#c7b3ff] to-[#a78bfa]",
};

/** Pilihan warna kartu manual di form dompet (semua cukup terang untuk teks tinta). */
export const WALLET_CARD_COLORS: readonly { name: string; value: string }[] = [
  { name: "Biru", value: "#8fd3ff" },
  { name: "Hijau", value: "#8ce99a" },
  { name: "Pink", value: "#ffa3c2" },
  { name: "Kuning", value: "#ffd233" },
  { name: "Ungu", value: "#c7b3ff" },
  { name: "Oranye", value: "#ffb067" },
];

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

export function isValidCardColor(color: string | null | undefined): color is string {
  return typeof color === "string" && HEX_COLOR.test(color);
}

/**
 * Gaya gradasi kartu untuk warna manual (`wallets.color`). Null/tidak valid
 * mengembalikan undefined supaya gradasi bawaan jenis dompet yang dipakai.
 */
export function walletCardStyle(color: string | null | undefined): CSSProperties | undefined {
  if (!isValidCardColor(color)) return undefined;
  return {
    backgroundColor: color,
    backgroundImage: `linear-gradient(135deg, color-mix(in srgb, ${color} 55%, #ffffff) 0%, ${color} 55%, color-mix(in srgb, ${color} 82%, #111111) 100%)`,
  };
}

export function isLiability(type: WalletType): boolean {
  return LIABILITY_TYPES.includes(type);
}

/** Label jenis dompet yang aman untuk string dari database/form. */
export function walletTypeLabel(type: string | null | undefined): string {
  return type && type in WALLET_TYPE_LABEL ? WALLET_TYPE_LABEL[type as WalletType] : "Dompet";
}

/** Kunci ikon dompet yang aman untuk string dari database/form. */
export function walletTypeIcon(type: string | null | undefined): string {
  return type && type in WALLET_TYPE_ICON ? WALLET_TYPE_ICON[type as WalletType] : "wallet";
}
