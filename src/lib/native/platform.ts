import { Capacitor } from "@capacitor/core";

/** Harus sama dengan `appId` di capacitor.config.ts dan scheme deep link native. */
export const NATIVE_APP_ID = "app.hbwallet.mobile";

/** Redirect OAuth Google di aplikasi native (daftarkan di Supabase → Redirect URLs). */
export const NATIVE_AUTH_REDIRECT = `${NATIVE_APP_ID}://auth/callback`;

/** True bila kode berjalan di dalam shell Capacitor (Android/iOS), bukan browser. */
export function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function nativePlatform(): "android" | "ios" | "web" {
  if (typeof window === "undefined") return "web";
  try {
    if (!Capacitor.isNativePlatform()) return "web";
    return Capacitor.getPlatform() === "ios" ? "ios" : "android";
  } catch {
    return "web";
  }
}

/**
 * Susun URL deep link `app.hbwallet.mobile://auth/callback` dari hasil OAuth
 * (code / error + tujuan internal). Dipakai route `/auth/callback` mode
 * native dan bisa diuji tanpa browser.
 */
export function buildNativeAuthCallbackUrl(input: {
  code?: string | null;
  next?: string | null;
  error?: boolean;
}): string {
  const params = new URLSearchParams();
  if (input.error || !input.code) params.set("error", "1");
  else params.set("code", input.code);
  params.set("next", safeNextPath(input.next));
  return `${NATIVE_APP_ID}://auth/callback?${params.toString()}`;
}

export interface NativeAuthCallback {
  code: string | null;
  next: string;
  error: boolean;
}

function safeNextPath(raw: string | null | undefined): string {
  const value = raw?.trim() ?? "";
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  return "/dashboard";
}

/**
 * Baca deep link OAuth native: `app.hbwallet.mobile://auth/callback?code=...&next=/tujuan`.
 * Mengembalikan null bila URL bukan callback auth aplikasi ini.
 */
export function parseNativeAuthCallback(url: string): NativeAuthCallback | null {
  if (!url.startsWith(`${NATIVE_APP_ID}://auth/callback`)) return null;
  try {
    // Ganti scheme custom menjadi https agar bisa diparse URLSearchParams.
    const search = url.slice(url.indexOf("?") + 1);
    const params = new URLSearchParams(url.includes("?") ? search : "");
    const code = params.get("code");
    const error = Boolean(params.get("error") || params.get("error_description"));
    return { code: code && code.length > 0 ? code : null, next: safeNextPath(params.get("next")), error };
  } catch {
    return null;
  }
}

/**
 * Deep link native lain, mis. `app.hbwallet.mobile://tujuan?tab=aktif` →
 * `/tujuan?tab=aktif` (hanya path internal yang diizinkan).
 */
export function nativeUrlToRoute(url: string): string | null {
  const prefix = `${NATIVE_APP_ID}://`;
  if (!url.startsWith(prefix)) return null;
  const rest = url.slice(prefix.length);
  // Format host/path: `tujuan`, `transaksi/baru?...`
  const [pathAndQuery] = [rest];
  const queryIndex = pathAndQuery.indexOf("?");
  const rawPath = queryIndex >= 0 ? pathAndQuery.slice(0, queryIndex) : pathAndQuery;
  const query = queryIndex >= 0 ? pathAndQuery.slice(queryIndex) : "";
  const path = `/${rawPath.replace(/^\/+/, "")}`;
  if (path === "/" || path.startsWith("/auth/callback")) return null;
  return `${path}${query}`;
}

/**
 * Pesan untuk kartu notifikasi push saat plugin native tidak tersedia
 * (mis. APK lama yang belum menyertakan plugin FCM/APNs).
 */
export const NATIVE_PUSH_MESSAGE =
  "Notifikasi push di aplikasi native membutuhkan APK terbaru yang menyertakan FCM/APNs. Perbarui aplikasi, atau gunakan versi PWA di browser untuk menerima push.";
