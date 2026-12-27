/**
 * Tema tampilan: satu-satunya sumber kebenaran untuk nilai & storage key.
 *
 * - `localStorage` + cookie `hb-theme` dipakai untuk penerapan instan sebelum
 *   hidrasi oleh skrip anti-kedip di <head> (cookie ikut perangkat/peramban,
 *   jadi tema tetap benar di muat ulang berikutnya).
 * - `profiles.theme` + `profiles.meta.themeChosen` menyimpan pilihan eksplisit
 *   pengguna supaya tema ikut ke perangkat lain. Flag `themeChosen` membedakan
 *   pilihan sadar dari nilai default lama kolom `theme` (= 'dark').
 * - `hb-theme-pending` menandai pilihan di perangkat ini yang gagal tersimpan
 *   ke profil (mis. offline) agar tidak tertimpa tema lama dari server.
 */

export const THEMES = ["light", "dark"] as const;
export type AppTheme = (typeof THEMES)[number];

export const DEFAULT_THEME: AppTheme = "light";

/** Key localStorage & nama cookie yang dibaca skrip anti-kedip di <head>. */
export const THEME_STORAGE_KEY = "hb-theme";
export const THEME_COOKIE = "hb-theme";
/** Nilai tema lokal yang belum berhasil disimpan ke profil. */
export const THEME_PENDING_KEY = "hb-theme-pending";

/** Meta theme-color per tema (dipakai juga oleh viewport & manifest). */
export const THEME_COLOR: Record<AppTheme, string> = {
  light: "#FFF6E0",
  dark: "#101010",
};

export function isAppTheme(value: unknown): value is AppTheme {
  return value === "light" || value === "dark";
}

/**
 * Tema yang dipilih sadar oleh pengguna dari baris profil.
 * `meta.themeChosen` membedakan pilihan sadar dari default lama kolom `theme`
 * (= 'dark'), sehingga pengguna lama tidak tiba-tiba mendapat tema gelap.
 */
export function resolveChosenTheme(theme: unknown, meta: unknown): AppTheme | null {
  const chosen = Boolean(meta && typeof meta === "object" && (meta as Record<string, unknown>).themeChosen);
  return chosen && isAppTheme(theme) ? theme : null;
}

/** Tema yang sedang terpasang di <html> (sudah diterapkan server/skrip). */
export function getDocumentTheme(): AppTheme {
  if (typeof document === "undefined") return DEFAULT_THEME;
  const attr = document.documentElement.dataset.theme;
  return isAppTheme(attr) ? attr : DEFAULT_THEME;
}

/** Baca preferensi tersimpan di perangkat; aman saat SSR / storage diblokir. */
export function readStoredTheme(): AppTheme | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (isAppTheme(stored)) return stored;
  } catch {
    // localStorage tidak tersedia — coba cookie di bawah
  }
  try {
    const match = document.cookie.match(/(?:^|; )hb-theme=([^;]*)/);
    const fromCookie = match ? decodeURIComponent(match[1]) : null;
    return isAppTheme(fromCookie) ? fromCookie : null;
  } catch {
    return null;
  }
}

/** Tema lokal yang belum tersimpan ke profil, atau null. */
export function readPendingTheme(): AppTheme | null {
  if (typeof window === "undefined") return null;
  try {
    const stored = window.localStorage.getItem(THEME_PENDING_KEY);
    return isAppTheme(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function setPendingTheme(theme: AppTheme | null): void {
  if (typeof window === "undefined") return;
  try {
    if (theme) window.localStorage.setItem(THEME_PENDING_KEY, theme);
    else window.localStorage.removeItem(THEME_PENDING_KEY);
  } catch {
    // storage tidak tersedia
  }
}

/** Terapkan tema ke <html>, meta theme-color, localStorage, dan cookie. */
export function applyTheme(theme: AppTheme): void {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", THEME_COLOR[theme]);
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // storage tidak tersedia — tema tetap berlaku untuk sesi ini
  }
  try {
    document.cookie = `${THEME_COOKIE}=${encodeURIComponent(theme)}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // cookie tidak tersedia
  }
}

/**
 * Skrip inline yang dijalankan sebelum paint pertama agar tidak ada kedipan
 * tema saat halaman dimuat ulang. Server merender tema terang default; skrip
 * menyesuaikan dari localStorage lalu cookie bila ada.
 */
export const THEME_SCRIPT = `(function(){try{var t=null;try{t=localStorage.getItem(${JSON.stringify(
  THEME_STORAGE_KEY,
)});}catch(e){}if(t!=="light"&&t!=="dark"){var m=document.cookie.match(/(?:^|; )hb-theme=([^;]*)/);t=m?decodeURIComponent(m[1]):null;}if(t==="light"||t==="dark"){document.documentElement.dataset.theme=t;document.documentElement.style.colorScheme=t;}}catch(e){}})();`;
