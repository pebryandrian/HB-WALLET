"use client";

import {
  removeNativePushToken,
  saveNativePushToken,
} from "@/lib/notifications/push-actions";
import { isNativeApp, nativePlatform } from "@/lib/native/platform";

export type NativePushStatus = "loading" | "unsupported" | "denied" | "off" | "on" | "error";

export interface NativePushSnapshot {
  status: NativePushStatus;
  message: string | null;
}

const SERVER_SNAPSHOT: NativePushSnapshot = { status: "unsupported", message: null };
const NATIVE_CHANNEL_ID = "hb_wallet_default";
const SAVED_TOKEN_KEY = "hb-native-push-token";
const OPT_OUT_KEY = "hb-native-push-off";

let snapshot: NativePushSnapshot = { status: "loading", message: null };
const subscribers = new Set<() => void>();
let listenersStarted = false;
let navigate: (url: string) => void = (url) => {
  window.location.href = url;
};

function emit() {
  for (const cb of subscribers) cb();
}

function setSnapshot(next: NativePushSnapshot) {
  if (snapshot.status === next.status && snapshot.message === next.message) return;
  snapshot = next;
  emit();
}

export function subscribeNativePush(cb: () => void): () => void {
  subscribers.add(cb);
  return () => {
    subscribers.delete(cb);
  };
}

export function getNativePushSnapshot(): NativePushSnapshot {
  return snapshot;
}

export function getNativePushServerSnapshot(): NativePushSnapshot {
  return SERVER_SNAPSHOT;
}

function readSavedToken(): string | null {
  try {
    const raw = window.localStorage.getItem(SAVED_TOKEN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown };
    return typeof parsed.token === "string" ? parsed.token : null;
  } catch {
    return null;
  }
}

function saveToken(token: string | null) {
  try {
    if (token) window.localStorage.setItem(SAVED_TOKEN_KEY, JSON.stringify({ platform: nativePlatform(), token }));
    else window.localStorage.removeItem(SAVED_TOKEN_KEY);
  } catch {
    // storage tidak tersedia
  }
}

function readOptOut(): boolean {
  try {
    return window.localStorage.getItem(OPT_OUT_KEY) === "1";
  } catch {
    return false;
  }
}

function writeOptOut(value: boolean) {
  try {
    if (value) window.localStorage.setItem(OPT_OUT_KEY, "1");
    else window.localStorage.removeItem(OPT_OUT_KEY);
  } catch {
    // storage tidak tersedia
  }
}

async function persistToken(value: string) {
  const platform = nativePlatform();
  if (platform === "web") return;
  try {
    const res = await saveNativePushToken({
      platform,
      token: value,
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
    });
    if (!res?.ok) {
      setSnapshot({
        status: "error",
        message: res?.message ?? "Gagal mendaftarkan notifikasi push di perangkat ini.",
      });
      return;
    }
    saveToken(value);
    setSnapshot({
      status: "on",
      message: res.message ?? "Notifikasi push diaktifkan di perangkat ini.",
    });
  } catch {
    setSnapshot({ status: "error", message: "Gagal mendaftarkan notifikasi push. Coba lagi." });
  }
}

async function ensureListeners(): Promise<boolean> {
  if (listenersStarted) return true;
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    await PushNotifications.addListener("registration", (token) => {
      void persistToken(token.value);
    });
    await PushNotifications.addListener("registrationError", () => {
      setSnapshot({
        status: "error",
        message: "Gagal mendaftarkan notifikasi push. Pastikan perangkat punya koneksi internet lalu coba lagi.",
      });
    });
    await PushNotifications.addListener("pushNotificationActionPerformed", (event) => {
      const data = (event.notification?.data ?? {}) as Record<string, unknown>;
      const url = typeof data.url === "string" ? data.url : "";
      navigate(url.startsWith("/") && !url.startsWith("//") ? url : "/notifikasi");
    });
    listenersStarted = true;
    return true;
  } catch {
    return false;
  }
}

/** Dipasang oleh NativePushBridge; dipakai listener aksi notifikasi. */
export function setNativePushNavigator(fn: (url: string) => void) {
  navigate = fn;
}

/**
 * Dipanggil NativePushBridge di layout `(app)` saat aplikasi native dibuka
 * dalam keadaan sudah login: bila izin notifikasi sudah diberikan dan pengguna
 * tidak mematikan lewat Pengaturan, daftarkan ulang token ke akun aktif.
 */
export async function syncNativePush(): Promise<void> {
  if (typeof window === "undefined") return;
  if (!isNativeApp() || nativePlatform() === "web") {
    setSnapshot({ status: "unsupported", message: null });
    return;
  }
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    const permission = await PushNotifications.checkPermissions().catch(() => null);
    if (!permission) {
      setSnapshot({ status: "unsupported", message: null });
      return;
    }
    if (permission.receive !== "granted") {
      setSnapshot({
        status: permission.receive === "denied" ? "denied" : "off",
        message: null,
      });
      return;
    }
    if (readOptOut()) {
      setSnapshot({ status: "off", message: null });
      return;
    }
    setSnapshot({ status: "loading", message: null });
    if (!(await ensureListeners())) {
      setSnapshot({ status: "unsupported", message: null });
      return;
    }
    if (nativePlatform() === "android") {
      await PushNotifications.createChannel({
        id: NATIVE_CHANNEL_ID,
        name: "HB Wallet",
        description: "Pengingat budget, tagihan rutin, dan catat harian.",
        importance: 4,
        visibility: 1,
        vibration: true,
      }).catch(() => undefined);
    }
    await PushNotifications.register();
  } catch {
    setSnapshot({ status: "off", message: null });
  }
}

/** Minta izin (bila perlu), buat channel Android, lalu daftar ke FCM/APNs. */
export async function enableNativePush(): Promise<void> {
  if (!isNativeApp() || nativePlatform() === "web") {
    setSnapshot({ status: "unsupported", message: null });
    return;
  }
  setSnapshot({ status: "loading", message: "Meminta izin notifikasi..." });
  try {
    const { PushNotifications } = await import("@capacitor/push-notifications");
    let permission = await PushNotifications.checkPermissions();
    if (permission.receive === "prompt" || permission.receive === "prompt-with-rationale") {
      permission = await PushNotifications.requestPermissions();
    }
    if (permission.receive !== "granted") {
      setSnapshot({
        status: "denied",
        message: "Izin notifikasi ditolak. Izinkan lewat pengaturan aplikasi lalu coba lagi.",
      });
      return;
    }
    writeOptOut(false);
    if (!(await ensureListeners())) {
      setSnapshot({ status: "unsupported", message: null });
      return;
    }
    if (nativePlatform() === "android") {
      await PushNotifications.createChannel({
        id: NATIVE_CHANNEL_ID,
        name: "HB Wallet",
        description: "Pengingat budget, tagihan rutin, dan catat harian.",
        importance: 4,
        visibility: 1,
        vibration: true,
      }).catch(() => undefined);
    }
    setSnapshot({ status: "loading", message: "Mendaftarkan perangkat..." });
    await PushNotifications.register();
  } catch {
    setSnapshot({ status: "error", message: "Gagal mengaktifkan notifikasi push. Coba lagi." });
  }
}

/** Hapus token di server, unsubscribe FCM/APNs, dan tandai nonaktif di perangkat ini. */
export async function disableNativePush(): Promise<void> {
  if (!isNativeApp() || nativePlatform() === "web") return;
  setSnapshot({ status: "loading", message: null });
  try {
    writeOptOut(true);
    const saved = readSavedToken();
    if (saved) await removeNativePushToken(saved).catch(() => undefined);
    saveToken(null);
    try {
      const { PushNotifications } = await import("@capacitor/push-notifications");
      await PushNotifications.unregister().catch(() => undefined);
      await PushNotifications.removeAllListeners().catch(() => undefined);
    } catch {
      // plugin tidak tersedia
    }
    listenersStarted = false;
    setSnapshot({ status: "off", message: "Notifikasi push dinonaktifkan di perangkat ini." });
  } catch {
    setSnapshot({ status: "error", message: "Gagal menonaktifkan notifikasi push. Coba lagi." });
  }
}

/** Untuk pengujian: kembalikan state modul ke kondisi awal. */
export function resetNativePushClientForTests(): void {
  snapshot = { status: "loading", message: null };
  listenersStarted = false;
  subscribers.clear();
}
