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
 * Muat ulang penuh dalam waktu singkat setelah splash tampil (mis. refresh
 * cepat) tidak menampilkan splash lagi: skrip di `<head>` menambahkan
 * `hb-launch-skip` ke `<html>` sebelum paint. Redirect balik OAuth native
 * memakai penanda sekali pakai `hb-launch-skip-next` (lihat `skipNextLaunch`)
 * supaya splash yang baru selesai di halaman login tidak diulang di Beranda.
 */

export const LAUNCH_SKIP_CLASS = "hb-launch-skip";
export const LAUNCH_LOCK_CLASS = "hb-launch-lock";
export const LAUNCH_SKIP_KEY = "hb-launch-at";
/** Penanda sekali pakai: muat penuh berikutnya dalam sesi ini melewati splash. */
export const LAUNCH_SKIP_NEXT_KEY = "hb-launch-skip-next";
/** Endpoint ringan untuk memanaskan koneksi & cache JWKS saat splash tampil. */
export const LAUNCH_WARM_PATH = "/api/auth/warm";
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
 * kali, lewati splash sekali bila penanda redirect OAuth ada, atau catat waktu
 * splash mulai terlihat untuk hitungan durasi minimum.
 */
export const LAUNCH_SCRIPT = `(function(){try{var k=${JSON.stringify(
  LAUNCH_SKIP_KEY,
)},d=${JSON.stringify(LAUNCH_SKIP_NEXT_KEY)},w=${JSON.stringify(
  LAUNCH_SKIP_WINDOW_MS,
)},t=Number(sessionStorage.getItem(k)||0),n=Date.now(),s=sessionStorage.getItem(d)==="1";if(s){sessionStorage.removeItem(d);}if(s||(t>0&&n-t<w)){document.documentElement.classList.add(${JSON.stringify(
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

/**
 * Minta muat penuh berikutnya (dalam sesi tab/WebView yang sama) melewati
 * splash. Dipakai sebelum redirect balik OAuth native supaya splash yang baru
 * saja selesai di halaman login tidak diulang di halaman tujuan.
 */
export function skipNextLaunch(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(LAUNCH_SKIP_NEXT_KEY, "1");
  } catch {
    // storage tidak tersedia
  }
}
