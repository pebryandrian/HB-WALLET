/**
 * Token & skrip layar peluncuran (app launch) — satu sumber kebenaran untuk
 * komponen `AppLaunch`, skrip inline di `<head>`, dan aturan CSS di globals.css.
 *
 * Alur:
 * 1. Splash (latar `--bg` + logo + indikator) sudah ada di HTML pertama dari
 *    server dan dianimasikan dengan CSS murni, jadi tidak menunggu hidrasi.
 * 2. Setelah dokumen siap (`load` + font) dan durasi tampil minimum, splash
 *    diungkap dengan circular reveal: lingkaran transparan membesar dari titik
 *    tengah logo sampai menutupi seluruh layar.
 * 3. Splash hilang; halaman di belakangnya sudah bisa dipakai.
 *
 * Muat ulang penuh dalam waktu singkat setelah splash tampil (mis. redirect
 * balik OAuth native atau refresh cepat) tidak menampilkan splash lagi:
 * skrip di `<head>` menambahkan `hb-launch-skip` ke `<html>` sebelum paint.
 */

export const LAUNCH_SKIP_CLASS = "hb-launch-skip";
export const LAUNCH_LOCK_CLASS = "hb-launch-lock";
export const LAUNCH_SKIP_KEY = "hb-launch-at";
/** Splash tidak diulang bila sudah tampil dalam jendela waktu ini (ms). */
export const LAUNCH_SKIP_WINDOW_MS = 10_000;

export const LAUNCH_TIMING = {
  /** Total waktu splash terlihat sebelum reveal boleh dimulai. */
  minVisibleMs: 350,
  /** Batas total sejak splash tampil supaya tidak pernah tertahan. */
  maxWaitMs: 1800,
  /** Durasi circular reveal (harus sama dengan transisi di komponen). */
  revealMs: 520,
  /** Durasi logo memudar saat reveal dimulai. */
  exitMs: 180,
  /** Jeda setelah reveal sebelum overlay dilepas dari DOM. */
  settleMs: 100,
} as const;

/**
 * Skrip inline `<head>`: tandai muat ulang cepat agar splash tidak tampil dua
 * kali, atau catat waktu splash mulai terlihat untuk hitungan durasi minimum.
 */
export const LAUNCH_SCRIPT = `(function(){try{var k=${JSON.stringify(
  LAUNCH_SKIP_KEY,
)},w=${LAUNCH_SKIP_WINDOW_MS},t=Number(sessionStorage.getItem(k)||0),n=Date.now();if(t>0&&n-t<w){document.documentElement.classList.add(${JSON.stringify(
  LAUNCH_SKIP_CLASS,
)});}else{sessionStorage.setItem(k,String(n));}}catch(e){}})();`;

/** Waktu (ms epoch) splash pertama kali tampil di muat halaman ini, atau null. */
export function readLaunchShownAt(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = Number(window.sessionStorage.getItem(LAUNCH_SKIP_KEY) || 0);
    return raw > 0 ? raw : null;
  } catch {
    return null;
  }
}
