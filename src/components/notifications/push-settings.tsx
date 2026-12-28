"use client";

import { BellRing, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { isNativeApp, NATIVE_PUSH_MESSAGE } from "@/lib/native/platform";
import { usePushSettings } from "@/components/notifications/use-push-settings";
import type { NotificationPrefs } from "@/lib/notifications/prefs";

/**
 * Kartu "Notifikasi push" di Pengaturan: aktif/nonaktifkan langganan Web Push
 * untuk perangkat ini dan kirim notifikasi tes. Jenis notifikasi yang dikirim
 * mengikuti preferensi akun di kartu Notifikasi (bukan pilihan per perangkat),
 * jadi tidak ada lagi toggle ganda yang bisa saling bertentangan.
 * Status dukungan browser dijelaskan apa adanya (butuh HTTPS + build produksi).
 */
export function PushSettings({ accountPrefs }: { accountPrefs: NotificationPrefs }) {
  const push = usePushSettings();
  const showToggle =
    push.status === "on" || push.status === "off" || push.status === "denied" || push.status === "loading";

  const activeKinds = [
    accountPrefs.budget ? "pengingat budget" : null,
    accountPrefs.recurring ? "tagihan rutin" : null,
    accountPrefs.daily ? "catat harian" : null,
  ].filter((label): label is string => label !== null);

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
            Jenis yang dikirim mengikuti pilihan di kartu Notifikasi (akun):{" "}
            <span className="font-semibold text-fg">
              {activeKinds.length > 0 ? activeKinds.join(", ") : "semua jenis sedang nonaktif"}
            </span>
            .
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
