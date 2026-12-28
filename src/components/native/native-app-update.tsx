"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";

import { isNativeApp, nativePlatform } from "@/lib/native/platform";
import { isNewerAppVersion, resolveApkUrl } from "@/lib/native/app-version";

interface VersionInfo {
  versionName: string;
  versionCode: number;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  releasedAt: string;
  apkUrl: string;
}

/**
 * Pemberitahuan pembaruan untuk aplikasi Android native (Capacitor).
 *
 * Sebagian besar kode berjalan dari server (WebView selalu memuat versi
 * produksi terbaru), jadi pembaruan UI/data sudah otomatis. Yang perlu
 * dipasang ulang hanyalah shell native (ikon, permission, kode Java) — untuk
 * itu komponen ini membandingkan `versionCode` aplikasi terpasang dengan
 * rilis terbaru di `/api/app-version` lalu menawarkan tombol "Perbarui" yang
 * membuka pengunduh APK di browser (Custom Tab), bukan di dalam WebView.
 */
export function NativeAppUpdate() {
  const [info, setInfo] = useState<VersionInfo | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!isNativeApp() || nativePlatform() !== "android") return;
    let cancelled = false;

    void (async () => {
      try {
        const [{ App }, res] = await Promise.all([
          import("@capacitor/app"),
          fetch("/api/app-version", { cache: "no-store" }),
        ]);
        if (!res.ok) return;
        const latest = (await res.json()) as VersionInfo;
        const appInfo = await App.getInfo();
        if (cancelled || !appInfo?.build) return;
        if (isNewerAppVersion(appInfo.build, Number(latest.versionCode))) {
          setInfo(latest);
        }
      } catch {
        // Cek update bersifat best-effort; jangan pernah mengganggu aplikasi.
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  if (!info || dismissed) return null;

  const url = resolveApkUrl(info.apkUrl).startsWith("http")
    ? info.apkUrl
    : `${window.location.origin}${resolveApkUrl(info.apkUrl)}`;

  async function openDownload() {
    try {
      const { Browser } = await import("@capacitor/browser");
      await Browser.open({ url });
    } catch {
      // Fallback: buka di jendela baru (WebView meneruskan ke browser).
      window.open(url, "_blank", "noopener");
    }
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="pt-safe fixed inset-x-0 top-0 z-50 mx-auto flex max-w-lg items-center gap-3 border-b-2 border-ink bg-block-yellow px-4 py-2.5 text-ink shadow-ink"
    >
      <Download aria-hidden className="size-4 shrink-0" />
      <p className="min-w-0 flex-1 text-xs leading-snug font-semibold">
        Versi baru {info.versionName} tersedia.
      </p>
      <button
        type="button"
        onClick={() => void openDownload()}
        className="inline-flex min-h-9 shrink-0 items-center rounded-xl border-2 border-ink bg-paper px-3 text-xs font-bold shadow-ink-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
      >
        Perbarui
      </button>
      <button
        type="button"
        onClick={() => setDismissed(true)}
        aria-label="Tutup pemberitahuan pembaruan"
        className="grid size-9 shrink-0 place-items-center rounded-lg"
      >
        <X aria-hidden className="size-4" />
      </button>
    </div>
  );
}
