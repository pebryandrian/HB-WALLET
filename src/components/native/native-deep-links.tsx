"use client";

import { useEffect } from "react";

import { skipNextLaunch } from "@/lib/launch";
import { isNativeApp, parseNativeAuthCallback } from "@/lib/native/platform";

/**
 * Penangkap deep link OAuth di aplikasi native (Capacitor).
 *
 * Alur: Browser plugin membuka halaman Google → Supabase mengarahkan balik ke
 * `app.hbwallet.mobile://auth/callback?code=...` → Android/iOS membuka ulang
 * aplikasi → event `appUrlOpen` memberi URL → `code` ditukar menjadi sesi
 * lewat `/auth/native-callback` (Route Handler di origin server, cookie sesi
 * ikut karena WebView berbagi cookie dengan origin server).
 *
 * Di browser biasa komponen ini tidak melakukan apa-apa.
 */
export function NativeDeepLinks() {
  useEffect(() => {
    if (!isNativeApp()) return;
    let disposed = false;
    let removeUrlListener: (() => void) | undefined;
    let removeBrowserListener: (() => void) | undefined;

    async function handleUrl(url: string) {
      const callback = parseNativeAuthCallback(url);
      if (callback) {
        const [{ Browser }, { App }] = await Promise.all([
          import("@capacitor/browser"),
          import("@capacitor/app"),
        ]);
        // Tutup Custom Tab / SFSafariViewController yang masih terbuka.
        await Browser.close().catch(() => undefined);

        if (callback.error || !callback.code) {
          await App.getLaunchUrl().catch(() => undefined);
          window.location.replace(`/masuk?error=1&next=${encodeURIComponent(callback.next)}`);
          return;
        }
        // Tukar code jadi sesi lewat server (cookie diset di origin yang sama),
        // lalu reload penuh ke tujuan agar layout membaca sesi baru. Splash
        // sudah tampil di halaman login; jangan diulang di halaman tujuan.
        skipNextLaunch();
        const target = `/auth/native-callback?code=${encodeURIComponent(callback.code)}&next=${encodeURIComponent(callback.next)}`;
        window.location.replace(target);
        return;
      }
      // Deep link biasa: `app.hbwallet.mobile://tujuan?tab=...`
      const { nativeUrlToRoute } = await import("@/lib/native/platform");
      const route = nativeUrlToRoute(url);
      if (route) window.location.assign(route);
    }

    void (async () => {
      try {
        const [{ App }, { Browser }] = await Promise.all([
          import("@capacitor/app"),
          import("@capacitor/browser"),
        ]);
        if (disposed) return;

        const launch = await App.getLaunchUrl();
        if (launch?.url) void handleUrl(launch.url);

        const urlListener = await App.addListener("appUrlOpen", (event) => {
          if (event.url) void handleUrl(event.url);
        });
        removeUrlListener = () => void urlListener.remove();

        // Saat Custom Tab ditutup manual oleh pengguna, tidak ada yang perlu dilakukan
        // selain memastikan listener tetap aktif.
        const browserListener = await Browser.addListener("browserFinished", () => undefined);
        removeBrowserListener = () => void browserListener.remove();
      } catch {
        // Plugin native tidak tersedia (mis. saat dev di browser) — abaikan.
      }
    })();

    return () => {
      disposed = true;
      removeUrlListener?.();
      removeBrowserListener?.();
    };
  }, []);

  return null;
}
