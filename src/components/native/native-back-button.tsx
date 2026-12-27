"use client";

import { useEffect, useRef } from "react";

import { isNativeApp } from "@/lib/native/platform";

/**
 * Tombol kembali perangkat Android di aplikasi native (Capacitor).
 *
 * Default Capacitor langsung keluar dari aplikasi; di sini kita buat:
 * 1. Ada riwayat navigasi di dalam app → kembali ke halaman sebelumnya.
 * 2. Sudah di halaman awal (mis. dashboard/masuk) → tekan sekali menunggu,
 *    tekan lagi dalam 2 detik = minimize (pola umum aplikasi Android).
 *
 * Tidak memakai hook router supaya aman dirender di root layout (tidak
 * memblokir prerender halaman); pathname dibaca dari `window.location`
 * saat tombol ditekan.
 *
 * Di browser biasa komponen ini tidak melakukan apa-apa.
 */
const ROOT_PATHS = new Set(["/dashboard", "/masuk", "/daftar", "/onboarding"]);

export function NativeBackButton() {
  const exitArmedRef = useRef(false);

  useEffect(() => {
    if (!isNativeApp()) return;
    let disposed = false;
    let remove: (() => void) | undefined;
    let timer: number | undefined;

    void (async () => {
      try {
        const { App } = await import("@capacitor/app");
        if (disposed) return;
        const listener = await App.addListener("backButton", ({ canGoBack }) => {
          const pathname = window.location.pathname;
          if (canGoBack && !ROOT_PATHS.has(pathname)) {
            window.history.back();
            return;
          }
          if (exitArmedRef.current) {
            exitArmedRef.current = false;
            void App.minimizeApp();
            return;
          }
          exitArmedRef.current = true;
          timer = window.setTimeout(() => {
            exitArmedRef.current = false;
          }, 2000);
        });
        remove = () => void listener.remove();
      } catch {
        // plugin native tidak tersedia
      }
    })();

    return () => {
      disposed = true;
      remove?.();
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  return null;
}
