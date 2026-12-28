"use client";

import { useSyncExternalStore } from "react";
import { Smartphone } from "lucide-react";

import { CopyLinkBox } from "@/components/legal/copy-link-box";

export type DownloadPlatform = "ios" | "android" | "other";

/**
 * Deteksi platform dari user agent (web hanya). Nilainya tidak pernah berubah
 * dalam satu sesi, sehingga cukup store statis untuk `useSyncExternalStore`:
 * server merender `null` (supaya hidrasi cocok), klien membaca platform asli.
 */
export function detectDownloadPlatform(): DownloadPlatform {
  if (typeof navigator === "undefined") return "other";
  const ua = navigator.userAgent;
  // iPadOS 13+ memakai UA macOS; sentuh layar membedakannya dari Mac.
  const iPadOS = /Macintosh/i.test(ua) && typeof document !== "undefined" && "ontouchend" in document;
  if (/iPhone|iPad|iPod/i.test(ua) || iPadOS) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "other";
}

const subscribe = () => () => {};
const getSnapshot = (): DownloadPlatform => detectDownloadPlatform();
const getServerSnapshot = (): DownloadPlatform | null => null;

export function PlatformNote({ siteUrl }: { siteUrl: string }) {
  const platform = useSyncExternalStore<DownloadPlatform | null>(
    subscribe,
    getSnapshot,
    getServerSnapshot,
  );

  if (!platform) return null;

  if (platform === "ios") {
    return (
      <section
        aria-label="Petunjuk untuk iPhone/iPad"
        className="rounded-card border-2 border-ink bg-block-blue p-4 shadow-ink-sm"
      >
        <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-ink uppercase">
          <Smartphone aria-hidden className="size-3.5" /> Kamu membuka dari iPhone/iPad
        </p>
        <p className="mt-1.5 text-sm leading-relaxed text-ink">
          File APK hanya untuk Android — iOS tidak bisa memasang APK. Untuk memasang HB Wallet di
          iPhone/iPad, buka tautan ini di <strong>Safari</strong>, lalu ketuk <strong>Share</strong>{" "}
          → <strong>Add to Home Screen</strong>.
        </p>
        <div className="mt-3 space-y-2">
          <a
            href={siteUrl}
            className="flex min-h-11 w-full items-center justify-center rounded-xl border-2 border-ink bg-paper px-4 text-sm font-bold text-ink shadow-ink-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
          >
            Buka di Safari
          </a>
          <CopyLinkBox value={siteUrl} label="Atau salin tautan lalu tempel di Safari" />
          <p className="text-[11px] leading-relaxed text-ink/80">
            Kalau dibuka dari aplikasi lain (WhatsApp/Instagram), tombol di atas bisa tetap di dalam
            aplikasi itu — di sana menu <strong>Add to Home Screen</strong> biasanya tidak tersedia.
            Gunakan tombol <strong>Salin</strong> lalu tempel di address bar Safari.
          </p>
        </div>
      </section>
    );
  }

  if (platform === "android") {
    return (
      <p
        className="rounded-xl border-2 border-ink bg-block-green px-3.5 py-2.5 text-xs font-semibold text-ink shadow-ink-xs"
        role="status"
      >
        Terdeteksi perangkat Android — ketuk tombol <strong>Unduh APK</strong> di atas untuk mulai
        memasang.
      </p>
    );
  }

  return (
    <p className="rounded-xl border-2 border-border bg-surface-2 px-3.5 py-2.5 text-xs leading-relaxed text-muted">
      File <strong>APK</strong> hanya bisa dipasang di Android. Di iPhone/iPad atau laptop, gunakan
      PWA: buka <strong>{siteUrl}</strong> di Safari/Chrome lalu pilih{" "}
      <strong>Add to Home Screen</strong> / <strong>Instal</strong>.
    </p>
  );
}
