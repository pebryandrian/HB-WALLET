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
