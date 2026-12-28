"use client";

import { OptionPicker, type OptionPickerItem } from "@/components/ui/option-picker";
import { renderIcon } from "@/lib/icons";
import { WALLET_TYPE_HINT, WALLET_TYPE_ICON, WALLET_TYPE_LABEL } from "@/lib/wallets/types";
import type { WalletType } from "@/types/db";

/** Urutan jenis dompet sesuai label di `WALLET_TYPE_LABEL`. */
export const WALLET_TYPES = Object.keys(WALLET_TYPE_LABEL) as WalletType[];

/**
 * Pilihan jenis dompet untuk `OptionPicker`: ikon + nama jenis + keterangan
 * singkat, sama seperti pemilih dompet di form transaksi.
 */
export const WALLET_TYPE_OPTIONS: OptionPickerItem[] = WALLET_TYPES.map((type) => ({
  value: type,
  label: WALLET_TYPE_LABEL[type],
  subtitle: WALLET_TYPE_HINT[type],
  icon: renderIcon(WALLET_TYPE_ICON[type], "size-4"),
}));

/**
 * Pemilih jenis dompet (bottom sheet) — dipakai di form tambah/ubah dompet
 * dan wizard onboarding supaya tidak memakai `<select>` bawaan browser dan
 * konsisten dengan pemilih lain di aplikasi.
 */
export function WalletTypePicker({
  id,
  value,
  onChange,
}: {
  id?: string;
  value: WalletType;
  onChange: (value: WalletType) => void;
}) {
  return (
    <OptionPicker
      id={id}
      name="type"
      value={value}
      onChange={(next) => onChange(next as WalletType)}
      options={WALLET_TYPE_OPTIONS}
      sheetTitle="Pilih jenis dompet"
      sheetSubtitle="Menentukan label dan cara saldo dompet dihitung."
    />
  );
}
