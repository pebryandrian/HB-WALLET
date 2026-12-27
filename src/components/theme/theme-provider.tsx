"use client";

import { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from "react";
import type { ReactNode } from "react";

import {
  applyTheme,
  DEFAULT_THEME,
  getDocumentTheme,
  readStoredTheme,
  THEME_COLOR,
  THEME_STORAGE_KEY,
  type AppTheme,
} from "@/lib/theme";

type ThemeContextValue = {
  theme: AppTheme;
  setTheme: (theme: AppTheme) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Event internal supaya semua pemakai hook ikut terbarui dalam tab yang sama. */
const CHANGE_EVENT = "hb-theme-change";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CHANGE_EVENT, callback);
  };
}

/**
 * Snapshot tema untuk React: `localStorage` bila ada, selain itu atribut
 * `data-theme` yang sudah dipasang skrip inline sebelum paint.
 */
function getSnapshot(): AppTheme {
  const stored = readStoredTheme();
  if (stored) return stored;
  return getDocumentTheme();
}

function getServerSnapshot(): AppTheme {
  return DEFAULT_THEME;
}

/**
 * Menyediakan tema aktif ke seluruh komponen client. DOM (`data-theme`) adalah
 * sumber kebenaran saat paint pertama — provider tidak pernah menimpanya balik
 * setelah hidrasi, hanya memperbarui meta theme-color. Perubahan tema selalu
 * lewat `setTheme` / `applyTheme`.
 */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const theme = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", THEME_COLOR[theme]);
  }, [theme]);

  const setTheme = useCallback((next: AppTheme) => {
    applyTheme(next);
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);

  return <ThemeContext.Provider value={{ theme, setTheme }}>{children}</ThemeContext.Provider>;
}

/** Tema aktif + setter; fallback aman bila dipakai di luar provider. */
export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (ctx) return ctx;
  return {
    theme: typeof window !== "undefined" ? getDocumentTheme() : DEFAULT_THEME,
    setTheme: (next) => applyTheme(next),
  };
}

export { THEME_STORAGE_KEY };
