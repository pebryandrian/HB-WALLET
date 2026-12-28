"use client";

import Image from "next/image";
import { useEffect, useState } from "react";

import {
  LAUNCH_LOCK_CLASS,
  LAUNCH_SKIP_CLASS,
  LAUNCH_TIMING,
  LAUNCH_WARM_PATH,
  readLaunchShownAt,
} from "@/lib/launch";

const REVEAL_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
/** Diameter lingkaran saat splash mulai tampil (titik transparan di tengah logo). */
const COLLAPSED_DIAMETER = 2;

type LaunchPhase = "splash" | "reveal" | "done";

/**
 * Layar peluncuran (app launch): splash logo HB Wallet saat aplikasi dibuka,
 * lalu konten diungkap dengan circular reveal yang membesar dari tengah logo.
 *
 * - Dirender di root layout, jadi hanya muncul sekali per launch (muat ulang
 *   penuh, buka PWA, atau cold start native), bukan saat navigasi antar halaman.
 * - Splash dirender server dan dianimasikan CSS (kelas `animate-launch-*`),
 *   jadi logo langsung terlihat sebelum hidrasi — tidak ada kedipan latar.
 * - `aria-hidden`: konten aplikasi di belakangnya tetap terbaca pembaca layar.
 * - Muat ulang cepat (< `LAUNCH_SKIP_WINDOW_MS`) dilewati lewat kelas
 *   `hb-launch-skip` yang dipasang skrip `<head>` sebelum paint.
 */
export function AppLaunch() {
  const [phase, setPhase] = useState<LaunchPhase>("splash");
  const [diameter, setDiameter] = useState(COLLAPSED_DIAMETER);

  // Jadwalkan reveal: tunggu dokumen siap (load + font) dan durasi tampil
  // minimum, dengan batas waktu agar splash tidak pernah tertahan.
  useEffect(() => {
    const html = document.documentElement;
    if (html.classList.contains(LAUNCH_SKIP_CLASS)) {
      // Sudah disembunyikan CSS sejak paint pertama; lepas dari DOM setelah
      // paint agar hidrasi server & klien tetap cocok.
      const skipTimer = setTimeout(() => setPhase("done"), 0);
      return () => clearTimeout(skipTimer);
    }

    const cleanups: Array<() => void> = [];
    const status = { cancelled: false, scheduled: false };
    // Hangatkan koneksi TLS + cache JWKS server selagi splash tampil supaya
    // query data pertama setelah reveal tidak menanggung handshake dingin.
    fetch(LAUNCH_WARM_PATH, { cache: "no-store" }).catch(() => undefined);
    // Waktu splash mulai tampil (dicatat skrip <head>); fallback: saat mount.
    const startedAt = readLaunchShownAt() ?? Date.now();
    const elapsed = () => Math.max(0, Date.now() - startedAt);

    const reveal = () => {
      if (status.cancelled || status.scheduled) return;
      status.scheduled = true;
      // Lingkaran harus melewati sudut terjauh layar agar seluruh konten terungkap.
      const diagonal = typeof window !== "undefined" ? Math.hypot(window.innerWidth, window.innerHeight) : 0;
      setDiameter(Math.ceil(diagonal) + 32);
      setPhase("reveal");
    };

    const scheduleReveal = () => {
      if (status.cancelled || status.scheduled) return;
      const timer = setTimeout(reveal, Math.max(0, LAUNCH_TIMING.minVisibleMs - elapsed()));
      cleanups.push(() => clearTimeout(timer));
    };

    // Batas keras: kalau `load`/font tidak kunjung siap, reveal tetap jalan.
    const maxWait = setTimeout(reveal, Math.max(0, LAUNCH_TIMING.maxWaitMs - elapsed()));
    cleanups.push(() => clearTimeout(maxWait));

    const loaded = new Promise<void>((resolve) => {
      if (document.readyState === "complete") {
        resolve();
        return;
      }
      const onLoad = () => resolve();
      window.addEventListener("load", onLoad, { once: true });
      cleanups.push(() => window.removeEventListener("load", onLoad));
    });
    const fonts = document.fonts?.ready ?? Promise.resolve();

    void Promise.all([loaded, fonts.catch(() => undefined)]).then(scheduleReveal);

    return () => {
      status.cancelled = true;
      for (const cleanup of cleanups) cleanup();
    };
  }, []);

  // Lepas overlay setelah animasi reveal selesai.
  useEffect(() => {
    if (phase !== "reveal") return;
    const timer = setTimeout(() => setPhase("done"), LAUNCH_TIMING.revealMs + LAUNCH_TIMING.settleMs);
    return () => clearTimeout(timer);
  }, [phase]);

  // Kunci gulir hanya selama splash penuh; saat reveal dimulai konten di
  // belakang sudah terlihat dan bisa langsung disentuh/di-scroll.
  const locked = phase === "splash";
  useEffect(() => {
    const html = document.documentElement;
    if (!locked || html.classList.contains(LAUNCH_SKIP_CLASS)) return;
    html.classList.add(LAUNCH_LOCK_CLASS);
    return () => html.classList.remove(LAUNCH_LOCK_CLASS);
  }, [locked]);

  if (phase === "done") return null;

  const revealing = phase === "reveal";

  return (
    <div
      data-app-launch
      data-phase={phase}
      aria-hidden
      className="fixed inset-0 z-[100] overflow-hidden"
      style={{ touchAction: "none", pointerEvents: revealing ? "none" : "auto" }}
    >
      {/*
        Backdrop = bayangan lingkaran yang menyebar ke luar. Bagian dalam
        lingkaran transparan (konten terlihat), bagian luar menutupi layar
        dengan warna latar tema. Saat reveal, diameter membesar sampai
        seluruh viewport terungkap.
      */}
      <div
        data-launch-ring
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          width: diameter,
          height: diameter,
          boxShadow: "0 0 0 100vmax var(--bg)",
          transition: revealing
            ? `width ${LAUNCH_TIMING.revealMs}ms ${REVEAL_EASE}, height ${LAUNCH_TIMING.revealMs}ms ${REVEAL_EASE}`
            : undefined,
          willChange: "width, height",
        }}
      />

      {/* Logo + indikator proses, di atas backdrop. */}
      <div
        data-launch-content
        className="pointer-events-none absolute inset-0 grid place-items-center"
        style={{
          opacity: revealing ? 0 : 1,
          transform: revealing ? "scale(1.08)" : "none",
          transition: revealing
            ? `opacity ${LAUNCH_TIMING.exitMs}ms ${REVEAL_EASE}, transform ${LAUNCH_TIMING.exitMs}ms ${REVEAL_EASE}`
            : undefined,
        }}
      >
        <div className="relative">
          <Image
            src="/logo.png"
            alt=""
            width={670}
            height={192}
            sizes="(max-width: 428px) 54vw, 232px"
            loading="eager"
            fetchPriority="high"
            className="animate-launch-logo h-auto w-auto"
            style={{ width: "clamp(180px, 54vw, 232px)" }}
          />
          <div className="animate-launch-bar absolute top-full left-0 flex w-full justify-center pt-7">
            <span className="relative block h-2.5 w-24 overflow-hidden rounded-full border-2 border-border bg-surface">
              <span className="animate-launch-indeterminate absolute inset-y-0 left-0 block w-2/5 rounded-full bg-accent" />
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
