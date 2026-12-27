"use client";

import { useEffect } from "react";

import {
  applyTheme,
  getDocumentTheme,
  readPendingTheme,
  readStoredTheme,
  type AppTheme,
} from "@/lib/theme";

/**
 * Menyelaraskan tema perangkat dengan tema yang dipilih di profil (mis. login
 * di perangkat baru). Aturan:
 * - pilihan lokal yang belum tersimpan ke profil (pending) tidak ditimpa;
 * - profil punya pilihan sadar → ikuti profil;
 * - profil belum pernah memilih → biarkan pilihan perangkat (bila ada).
 */
export function ThemeSync({ serverTheme }: { serverTheme: AppTheme | null }) {
  useEffect(() => {
    if (!serverTheme) return;
    const local = readStoredTheme();
    if (local && readPendingTheme() === local) return;
    if (getDocumentTheme() === serverTheme && local === serverTheme) return;

    applyTheme(serverTheme);
    window.dispatchEvent(new Event("hb-theme-change"));
  }, [serverTheme]);

  return null;
}
