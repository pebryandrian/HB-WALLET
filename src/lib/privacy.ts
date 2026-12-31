/**
 * Mode privasi: sembunyikan nominal uang di layar supaya aman dilihat orang
 * lain. Nilai disamarkan hanya saat dirender — data asli tidak pernah diubah.
 *
 * Preferensi disimpan di localStorage + cookie `hb-privacy` (mengikuti pola
 * tema) supaya bisa diterapkan sebelum hidrasi oleh skrip inline di <head>
 * tanpa kedipan, dan tetap bertahan saat muat ulang maupun antar-tab.
 */

export const PRIVACY_STORAGE_KEY = "hb-privacy";
export const PRIVACY_COOKIE = "hb-privacy";
const PRIVACY_EVENT = "hb-privacy-change";

function isOn(value: unknown): boolean {
  return value === "1" || value === "true" || value === "on" || value === true;
}

/** Baca status mode privasi di perangkat ini; aman saat SSR / storage diblokir. */
export function readPrivacyMode(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const stored = window.localStorage.getItem(PRIVACY_STORAGE_KEY);
    if (stored !== null) return isOn(stored);
  } catch {
    // localStorage tidak tersedia — coba cookie di bawah
  }
  try {
    const match = document.cookie.match(/(?:^|; )hb-privacy=([^;]*)/);
    return match ? isOn(decodeURIComponent(match[1])) : false;
  } catch {
    return false;
  }
}

/** Status dari atribut <html> yang dipasang skrip inline sebelum paint. */
export function getDocumentPrivacy(): boolean {
  if (typeof document === "undefined") return false;
  return document.documentElement.dataset.privacy === "on";
}

/** Simpan + terapkan mode privasi ke <html> dan cookie. */
export function applyPrivacyMode(on: boolean): void {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  if (on) root.dataset.privacy = "on";
  else delete root.dataset.privacy;
  try {
    window.localStorage.setItem(PRIVACY_STORAGE_KEY, on ? "1" : "0");
  } catch {
    // storage tidak tersedia — mode tetap berlaku untuk sesi ini
  }
  try {
    document.cookie = `${PRIVACY_COOKIE}=${on ? "1" : "0"}; path=/; max-age=31536000; SameSite=Lax`;
  } catch {
    // cookie tidak tersedia
  }
  window.dispatchEvent(new Event(PRIVACY_EVENT));
}

export function togglePrivacyMode(): boolean {
  const next = !readPrivacyMode();
  applyPrivacyMode(next);
  return next;
}

/** Nominal disamarkan, mis. "Rp•••••" — bentuknya tetap menyerupai rupiah. */
export const HIDDEN_MONEY = "Rp•••••";

/**
 * Samarkan nominal rupiah di dalam teks bebas (mis. isi notifikasi yang sudah
 * tersimpan sebagai string). Tanda +/− di depan nominal tetap dipertahankan.
 */
export function maskMoneyText(text: string): string {
  return text.replace(/([+\-−])?\s?Rp\s?[\d.]+/g, (_match, sign?: string) => {
    if (sign === "+") return `+${HIDDEN_MONEY}`;
    if (sign === "-" || sign === "−") return `−${HIDDEN_MONEY}`;
    return HIDDEN_MONEY;
  });
}

/**
 * Skrip inline di <head> yang dijalankan sebelum paint pertama agar nominal
 * yang dirender server tidak sempat terlihat saat mode privasi aktif.
 */
export const PRIVACY_SCRIPT = `(function(){try{var on=null;try{on=localStorage.getItem(${JSON.stringify(
  PRIVACY_STORAGE_KEY,
)});}catch(e){}if(on!=="1"&&on!=="0"){var m=document.cookie.match(/(?:^|; )hb-privacy=([^;]*)/);on=m?decodeURIComponent(m[1]):"0";}if(on==="1"||on==="true"||on==="on"){document.documentElement.dataset.privacy="on";}}catch(e){}})();`;
