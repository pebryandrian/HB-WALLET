"use client";

import { useState, useSyncExternalStore } from "react";
import { BellRing, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { isNativeApp, NATIVE_PUSH_MESSAGE } from "@/lib/native/platform";
import { usePushSettings } from "@/components/notifications/use-push-settings";
import { useNativePush } from "@/components/notifications/native-push-bridge";
import { disableNativePush, enableNativePush } from "@/components/notifications/native-push-client";
import { sendTestPush } from "@/lib/notifications/push-actions";
import type { NotificationPrefs } from "@/lib/notifications/prefs";

const noopSubscribe = () => () => undefined;

/** Apakah berjalan di shell native? Server selalu false → aman hidrasi. */
function useNativeShell(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => isNativeApp(),
    () => false,
  );
}

/**
 * Kartu "Notifikasi push" di Pengaturan: aktif/nonaktifkan langganan push
 * untuk perangkat ini dan kirim notifikasi tes. Di browser memakai Web Push
 * (PWA); di aplikasi native (Capacitor) memakai push native FCM/APNs (plugin
 * `@capacitor/push-notifications`). Jenis notifikasi yang dikirim mengikuti
 * preferensi akun di kartu Notifikasi (bukan pilihan per perangkat), jadi
 * tidak ada lagi toggle ganda yang bisa saling bertentangan.
 */
export function PushSettings({ accountPrefs }: { accountPrefs: NotificationPrefs }) {
  const native = useNativeShell();
  if (native) return <NativePushCard accountPrefs={accountPrefs} />;
  return <WebPushCard accountPrefs={accountPrefs} />;
}

function activeKindLabels(accountPrefs: NotificationPrefs): string[] {
  return [
    accountPrefs.budget ? "pengingat budget" : null,
    accountPrefs.recurring ? "tagihan rutin" : null,
    accountPrefs.debt ? "jatuh tempo utang" : null,
    accountPrefs.daily ? "catat harian" : null,
  ].filter((label): label is string => label !== null);
}

function ActiveKindsSummary({ accountPrefs }: { accountPrefs: NotificationPrefs }) {
  const activeKinds = activeKindLabels(accountPrefs);
  return (
    <>
      Jenis yang dikirim mengikuti pilihan di kartu Notifikasi (akun):{" "}
      <span className="font-semibold text-fg">
        {activeKinds.length > 0 ? activeKinds.join(", ") : "semua jenis sedang nonaktif"}
      </span>
      .
    </>
  );
}

function WebPushCard({ accountPrefs }: { accountPrefs: NotificationPrefs }) {
  const push = usePushSettings();
  const showToggle =
    push.status === "on" || push.status === "off" || push.status === "denied" || push.status === "loading";

  return (
    <div className="mt-4 rounded-xl border-2 border-border bg-surface-2 p-4">
      <div className="flex items-start gap-3">
        <span
          className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-block-blue text-ink"
          aria-hidden
        >
          <BellRing className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fg">Notifikasi push (perangkat ini)</p>
          <p className="mt-0.5 text-xs text-muted">
            {push.status === "on"
              ? "Aktif. Notifikasi baru tetap muncul meskipun aplikasi sedang ditutup."
              : push.status === "denied"
                ? "Izin notifikasi ditolak untuk situs ini. Izinkan lewat pengaturan browser, lalu muat ulang halaman."
                : push.status === "needs-sw"
                  ? "Aktif setelah build produksi (npm run build lalu npm start) atau di domain HTTPS."
                  : push.status === "insecure"
                    ? "Butuh HTTPS atau localhost."
                    : push.status === "not-configured"
                      ? "Belum dikonfigurasi di server (kunci VAPID belum diisi)."
                      : push.status === "unsupported"
                        ? isNativeApp()
                          ? NATIVE_PUSH_MESSAGE
                          : "Browser ini belum mendukung notifikasi push."
                        : "Terima notifikasi langsung di perangkat ini saat aplikasi sedang ditutup."}
          </p>
        </div>
        {showToggle && push.status !== "denied" ? (
          <Button
            type="button"
            variant={push.status === "on" ? "secondary" : "primary"}
            loading={push.busy}
            disabled={push.status === "loading"}
            onClick={() => (push.status === "on" ? void push.disable() : void push.enable())}
            className="min-h-10 shrink-0 px-3 text-xs"
          >
            {push.status === "on" ? "Nonaktifkan" : "Aktifkan"}
          </Button>
        ) : null}
      </div>

      {push.status === "on" ? (
        <>
          <p className="mt-3 rounded-xl border-2 border-border bg-surface px-3 py-2 text-xs text-muted">
            <ActiveKindsSummary accountPrefs={accountPrefs} />
          </p>
          <Button
            type="button"
            variant="ghost"
            loading={push.busy}
            onClick={() => void push.sendTest()}
            leading={<Send aria-hidden className="size-3.5" />}
            className="mt-2 min-h-10 px-2.5 text-xs text-fg"
          >
            Kirim notifikasi tes
          </Button>
        </>
      ) : null}

      {push.message ? (
        <p
          className={cn(
            "mt-3 rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
            push.status === "denied" ? "bg-block-orange text-ink" : "bg-surface text-muted",
          )}
          role="status"
          aria-live="polite"
        >
          {push.message}
        </p>
      ) : null}
    </div>
  );
}

function NativePushCard({ accountPrefs }: { accountPrefs: NotificationPrefs }) {
  const push = useNativePush();
  const [busy, setBusy] = useState(false);
  const [localMessage, setLocalMessage] = useState<string | null>(null);
  const showToggle = push.status === "on" || push.status === "off" || push.status === "denied" || push.status === "loading";

  async function toggle() {
    if (busy || push.status === "loading") return;
    setBusy(true);
    setLocalMessage(null);
    try {
      if (push.status === "on") await disableNativePush();
      else await enableNativePush();
    } finally {
      setBusy(false);
    }
  }

  async function sendTest() {
    if (busy) return;
    setBusy(true);
    setLocalMessage(null);
    try {
      const res = await sendTestPush();
      setLocalMessage(res?.message ?? (res?.ok ? "Notifikasi tes terkirim." : "Gagal mengirim notifikasi tes."));
    } catch {
      setLocalMessage("Gagal mengirim notifikasi tes. Periksa koneksi lalu coba lagi.");
    } finally {
      setBusy(false);
    }
  }

  const message = push.message ?? localMessage;

  return (
    <div className="mt-4 rounded-xl border-2 border-border bg-surface-2 p-4">
      <div className="flex items-start gap-3">
        <span
          className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-block-blue text-ink"
          aria-hidden
        >
          <BellRing className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-fg">Notifikasi push (perangkat ini)</p>
          <p className="mt-0.5 text-xs text-muted">
            {push.status === "on"
              ? "Aktif. Notifikasi baru tetap muncul meskipun aplikasi sedang ditutup."
              : push.status === "denied"
                ? "Izin notifikasi ditolak untuk aplikasi ini. Izinkan lewat pengaturan perangkat, lalu muat ulang aplikasi."
                : push.status === "unsupported"
                  ? NATIVE_PUSH_MESSAGE
                  : push.status === "loading"
                    ? (push.message ?? "Memeriksa status notifikasi...")
                    : "Terima notifikasi langsung di perangkat ini saat aplikasi sedang ditutup."}
          </p>
        </div>
        {showToggle && push.status !== "denied" && push.status !== "unsupported" ? (
          <Button
            type="button"
            variant={push.status === "on" ? "secondary" : "primary"}
            loading={busy}
            disabled={push.status === "loading"}
            onClick={() => void toggle()}
            className="min-h-10 shrink-0 px-3 text-xs"
          >
            {push.status === "on" ? "Nonaktifkan" : "Aktifkan"}
          </Button>
        ) : null}
      </div>

      {push.status === "on" ? (
        <>
          <p className="mt-3 rounded-xl border-2 border-border bg-surface px-3 py-2 text-xs text-muted">
            <ActiveKindsSummary accountPrefs={accountPrefs} />
          </p>
          <Button
            type="button"
            variant="ghost"
            loading={busy}
            onClick={() => void sendTest()}
            leading={<Send aria-hidden className="size-3.5" />}
            className="mt-2 min-h-10 px-2.5 text-xs text-fg"
          >
            Kirim notifikasi tes
          </Button>
        </>
      ) : null}

      {message ? (
        <p
          className={cn(
            "mt-3 rounded-xl border-2 border-border px-3 py-2 text-xs font-semibold shadow-nb-xs",
            push.status === "denied" || push.status === "error" ? "bg-block-orange text-ink" : "bg-surface text-muted",
          )}
          role="status"
          aria-live="polite"
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
