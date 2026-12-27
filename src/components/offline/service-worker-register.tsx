"use client";

import { useEffect } from "react";

/**
 * Mendaftarkan service worker `/sw.js` (hanya di produksi supaya tidak
 * mengganggu HMR/Turbopack saat pengembangan).
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

    const register = () => {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
        // PWA tetap berfungsi tanpa service worker; cukup lewati.
      });
    };

    if (document.readyState === "complete") register();
    else window.addEventListener("load", register, { once: true });
  }, []);

  return null;
}
