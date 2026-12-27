"use client";

import { useState, useTransition } from "react";

import { useTheme } from "@/components/theme/theme-provider";
import { saveTheme } from "@/lib/profile/actions";
import { setPendingTheme, type AppTheme } from "@/lib/theme";

/**
 * Pilihan tema pengguna: langsung berlaku di perangkat ini (localStorage),
 * lalu disimpan ke profil di latar belakang supaya ikut ke perangkat lain.
 *
 * Dipakai bersama oleh pemilih tema di Pengaturan dan tombol cepat di Beranda
 * supaya keduanya punya perilaku simpan yang sama — termasuk penanda `pending`
 * saat gagal tersimpan ke profil (mis. offline).
 */
export function useThemePreference() {
  const { theme, setTheme } = useTheme();
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function choose(next: AppTheme) {
    if (next === theme) return;
    setTheme(next);
    setPendingTheme(next);
    setMessage(null);
    startTransition(async () => {
      try {
        const res = await saveTheme(next);
        if (res?.ok === false) {
          setMessage(res.message ?? "Tema tersimpan di perangkat ini saja.");
        } else {
          setPendingTheme(null);
        }
      } catch {
        setMessage("Tema tersimpan di perangkat ini saja.");
      }
    });
  }

  return { theme, choose, pending, message };
}
