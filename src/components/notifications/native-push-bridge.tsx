"use client";

import { useRouter } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

import { isNativeApp } from "@/lib/native/platform";
import {
  getNativePushServerSnapshot,
  getNativePushSnapshot,
  setNativePushNavigator,
  subscribeNativePush,
  syncNativePush,
  type NativePushSnapshot,
} from "@/components/notifications/native-push-client";

/**
 * Menyambungkan push native ke layout `(app)`: saat aplikasi native dibuka
 * dalam keadaan sudah login, token FCM/APNs didaftarkan ulang ke akun aktif
 * (bila izin sudah diberikan dan pengguna tidak mematikannya di Pengaturan).
 * Juga mengarahkan klik notifikasi ke rute internal lewat router Next.js.
 *
 * Di browser biasa komponen ini tidak melakukan apa-apa.
 */
export function NativePushBridge() {
  const router = useRouter();

  useEffect(() => {
    setNativePushNavigator((url) => router.push(url));
    if (!isNativeApp()) return;
    void syncNativePush();
  }, [router]);

  return null;
}

/** Status push native untuk UI (tanpa setState di effect). */
export function useNativePush(): NativePushSnapshot {
  return useSyncExternalStore(subscribeNativePush, getNativePushSnapshot, getNativePushServerSnapshot);
}
