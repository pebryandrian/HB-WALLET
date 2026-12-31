"use client";

import { clearAppLock } from "@/lib/lock";

/** Nama cache halaman yang dikelola `public/sw.js`. */
const PAGE_CACHE_PREFIX = "hb-wallet-pages-";

/**
 * Bersihkan data offline perangkat (antrean transaksi & cache halaman service
 * worker) tanpa menyentuh kunci PIN atau pengaturan notifikasi perangkat.
 * Dipakai saat reset data keuangan (akun tetap) supaya transaksi lama di
 * antrean/cache tidak muncul kembali.
 */
export async function clearOfflineData(): Promise<void> {
  try {
    window.localStorage.removeItem("hb-offline-queue");
    window.dispatchEvent(new Event("hb-offline-queue-change"));
  } catch {
    // storage tidak tersedia
  }
  try {
    if ("caches" in window) {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => key.startsWith(PAGE_CACHE_PREFIX)).map((key) => caches.delete(key)),
      );
    }
  } catch {
    // Cache API tidak tersedia
  }
  try {
    const registration = navigator.serviceWorker?.controller;
    registration?.postMessage({ type: "CLEAR_PAGES" });
  } catch {
    // service worker tidak aktif
  }
}

/**
 * Membersihkan data lokal pengguna saat keluar akun:
 * - antrean transaksi offline (`hb-offline-queue`),
 * - salinan halaman yang di-cache service worker (agar tidak bisa dibuka
 *   orang lain di perangkat yang sama).
 *
 * Dipanggil dari tombol keluar sebelum redirect; kegagalan diabaikan supaya
 * proses keluar tidak pernah terhalang.
 */
export async function clearSessionLocalData(): Promise<void> {
  try {
    // PIN kunci aplikasi milik sesi sebelumnya tidak boleh mengunci akun berikutnya.
    clearAppLock();
  } catch {
    // storage tidak tersedia
  }
  try {
    window.localStorage.removeItem("hb-push-endpoint");
    window.localStorage.removeItem("hb-native-push-token");
  } catch {
    // storage tidak tersedia
  }
  await clearOfflineData();
}
