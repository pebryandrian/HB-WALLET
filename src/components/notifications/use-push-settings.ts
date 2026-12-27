"use client";

import { useCallback, useEffect, useState } from "react";

import {
  isValidVapidPublicKey,
  pushSupportMessage,
  type PushKindPref,
} from "@/lib/notifications/push";
import { isNativeApp, NATIVE_PUSH_MESSAGE } from "@/lib/native/platform";
import {
  removePushSubscription,
  savePushSubscription,
  setPushCategoryPreference,
  sendTestPush,
} from "@/lib/notifications/push-actions";

export type PushUiStatus =
  | "loading"
  | "unsupported"
  | "insecure"
  | "not-configured"
  | "needs-sw"
  | "denied"
  | "off"
  | "on";

export interface PushPrefs {
  budget: boolean;
  recurring: boolean;
}

export interface PushSettingsController {
  status: PushUiStatus;
  prefs: PushPrefs;
  message: string | null;
  busy: boolean;
  enable: () => Promise<void>;
  disable: () => Promise<void>;
  sendTest: () => Promise<void>;
  togglePref: (pref: PushKindPref, enabled: boolean) => Promise<void>;
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

/** Status awal dari API browser (bukan state turunan render React). */
function detectSupport(): PushUiStatus {
  if (typeof window === "undefined") return "loading";
  // Aplikasi native (Capacitor): WebView tidak bisa berlangganan Web Push;
  // dibutuhkan plugin push native (FCM/APNs) yang belum disertakan.
  if (isNativeApp()) return "unsupported";
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return "unsupported";
  }
  if (window.isSecureContext === false) return "insecure";
  if (!isValidVapidPublicKey(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY)) return "not-configured";
  // Service worker sengaja hanya didaftarkan di build produksi (lihat
  // ServiceWorkerRegister); saat dev tidak ada SW untuk PushManager.
  if (process.env.NODE_ENV !== "production") return "needs-sw";
  return "loading";
}

const SAVED_SUB_KEY = "hb-push-endpoint";

function readSavedEndpoint(): string | null {
  try {
    return window.localStorage.getItem(SAVED_SUB_KEY);
  } catch {
    return null;
  }
}

function saveEndpoint(endpoint: string | null) {
  try {
    if (endpoint) window.localStorage.setItem(SAVED_SUB_KEY, endpoint);
    else window.localStorage.removeItem(SAVED_SUB_KEY);
  } catch {
    // storage tidak tersedia
  }
}

/**
 * Kelola langganan Web Push perangkat ini: cek dukungan browser, minta izin,
 * subscribe via service worker `/sw.js`, simpan endpoint ke server, dan atur
 * preferensi jenis notifikasi per perangkat.
 */
export function usePushSettings(): PushSettingsController {
  const [status, setStatus] = useState<PushUiStatus>("loading");
  const [prefs, setPrefs] = useState<PushPrefs>({ budget: true, recurring: true });
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [endpoint, setEndpoint] = useState<string | null>(null);

  const loadPrefs = useCallback(async (activeEndpoint: string) => {
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const { data } = await supabase
        .from("push_subscriptions")
        .select("budget_enabled, recurring_enabled")
        .eq("endpoint", activeEndpoint)
        .maybeSingle();
      if (data) {
        setPrefs({
          budget: data.budget_enabled !== false,
          recurring: data.recurring_enabled !== false,
        });
      }
    } catch {
      // preferensi lokal tidak wajib; default aktif
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      const initial = detectSupport();
      if (initial !== "loading") {
        if (!cancelled) setStatus(initial);
        return;
      }
      try {
        const registration = await navigator.serviceWorker.ready;
        const subscription = await registration.pushManager.getSubscription();
        if (cancelled) return;
        const savedEndpoint = readSavedEndpoint();
        if (Notification.permission === "denied") {
          setStatus("denied");
          return;
        }
        if (subscription) {
          const res = await savePushSubscription({
            endpoint: subscription.endpoint,
            p256dh: subscription.toJSON().keys?.p256dh ?? "",
            auth: subscription.toJSON().keys?.auth ?? "",
            userAgent: navigator.userAgent,
          });
          if (cancelled) return;
          if (res?.ok) {
            setEndpoint(subscription.endpoint);
            saveEndpoint(subscription.endpoint);
            setStatus("on");
            void loadPrefs(subscription.endpoint);
            return;
          }
          setStatus("off");
          return;
        }
        // Browser tidak punya langganan tetapi server menyimpan endpoint
        // perangkat ini: mungkin langganan sudah mati. Bersihkan agar tidak
        // ada baris yatim; pilih "Aktifkan" untuk mendaftar ulang.
        if (savedEndpoint) {
          await removePushSubscription(savedEndpoint).catch(() => undefined);
          saveEndpoint(null);
        }
        if (!cancelled) setStatus("off");
      } catch {
        if (!cancelled) setStatus("unsupported");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadPrefs]);

  const enable = useCallback(async () => {
    if (busy) return;
    const base = detectSupport();
    if (base !== "loading") {
      setStatus(base);
      if (base === "unsupported" || base === "insecure" || base === "needs-sw" || base === "not-configured") {
        setMessage(
          base === "not-configured"
            ? "Notifikasi push belum dikonfigurasi (butuh NEXT_PUBLIC_VAPID_PUBLIC_KEY)."
            : base === "needs-sw"
              ? "Notifikasi push aktif setelah build produksi (npm run build lalu npm start) atau di domain HTTPS."
              : base === "unsupported" && isNativeApp()
                ? NATIVE_PUSH_MESSAGE
                : pushSupportMessage(base),
        );
      }
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setStatus("denied");
        setMessage("Izin notifikasi ditolak. Izinkan lewat pengaturan browser lalu coba lagi.");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY as string;
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
      }
      const json = subscription.toJSON();
      const p256dh = json.keys?.p256dh ?? "";
      const auth = json.keys?.auth ?? "";
      const res = await savePushSubscription({
        endpoint: subscription.endpoint,
        p256dh,
        auth,
        userAgent: navigator.userAgent,
      });
      if (!res?.ok) {
        setMessage(res?.message ?? "Gagal mengaktifkan notifikasi push.");
        // Jangan paksa status "off" bila gagal karena migrasi 0011 belum ada;
        // pesan error sudah menjelaskan langkah yang perlu dilakukan.
        return;
      }
      setEndpoint(subscription.endpoint);
      saveEndpoint(subscription.endpoint);
      setStatus("on");
      setMessage(res.message ?? "Notifikasi push diaktifkan.");
      void loadPrefs(subscription.endpoint);
    } catch {
      setMessage("Gagal mengaktifkan notifikasi push. Periksa izin browser lalu coba lagi.");
      setStatus("off");
    } finally {
      setBusy(false);
    }
  }, [busy, loadPrefs]);

  const disable = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      const activeEndpoint = subscription?.endpoint ?? endpoint ?? readSavedEndpoint();
      if (activeEndpoint) {
        const res = await removePushSubscription(activeEndpoint);
        if (res?.ok === false && res.message) {
          setMessage(res.message);
          return;
        }
      }
      if (subscription) await subscription.unsubscribe().catch(() => undefined);
      setEndpoint(null);
      saveEndpoint(null);
      setStatus("off");
      setPrefs({ budget: true, recurring: true });
      setMessage("Notifikasi push dinonaktifkan di perangkat ini.");
    } catch {
      setMessage("Gagal menonaktifkan notifikasi push. Coba lagi.");
    } finally {
      setBusy(false);
    }
  }, [busy, endpoint]);

  const sendTest = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await sendTestPush();
      setMessage(res?.message ?? (res?.ok ? "Notifikasi tes terkirim." : "Gagal mengirim notifikasi tes."));
    } catch {
      setMessage("Gagal mengirim notifikasi tes. Periksa koneksi lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  }, [busy]);

  const togglePref = useCallback(
    async (pref: PushKindPref, enabled: boolean) => {
      setPrefs((prev) => ({ ...prev, [pref]: enabled }));
      if (!endpoint) return;
      try {
        const res = await setPushCategoryPreference(endpoint, pref, enabled);
        if (res?.ok === false && res.message) setMessage(res.message);
      } catch {
        setMessage("Gagal menyimpan preferensi notifikasi.");
      }
    },
    [endpoint],
  );

  return { status, prefs, message, busy, enable, disable, sendTest, togglePref };
}
