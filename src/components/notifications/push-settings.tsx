"use client";

import { BellRing, Send } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { isNativeApp, NATIVE_PUSH_MESSAGE } from "@/lib/native/platform";
import { usePushSettings } from "@/components/notifications/use-push-settings";

/**
 * Kartu "Notifikasi push" di Pengaturan: aktif/nonaktifkan langganan Web Push
 * untuk perangkat ini, atur jenis notifikasi yang dikirim, dan kirim tes.
 * Status dukungan browser dijelaskan apa adanya (butuh HTTPS + build produksi).
 */
export function PushSettings() {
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
                        : "Terima peringatan budget dan pengingat tagihan langsung di perangkat."}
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
          <div className="mt-3 divide-y-2 divide-border border-t-2 border-border">
            <label className="flex min-h-12 items-center justify-between gap-3 py-2.5">
              <span>
                <span className="block text-sm font-semibold text-fg">Peringatan budget</span>
                <span className="mt-0.5 block text-xs text-muted">Pengingat saat pemakaian mencapai 80% dan 100%.</span>
              </span>
              <input
                type="checkbox"
                checked={push.prefs.budget}
                onChange={(e) => void push.togglePref("budget", e.target.checked)}
                className="size-5 accent-[var(--fg)]"
              />
            </label>
            <label className="flex min-h-12 items-center justify-between gap-3 py-2.5">
              <span>
                <span className="block text-sm font-semibold text-fg">Tagihan rutin</span>
                <span className="mt-0.5 block text-xs text-muted">Pengingat saat aturan berulang mendekati jatuh tempo.</span>
              </span>
              <input
                type="checkbox"
                checked={push.prefs.recurring}
                onChange={(e) => void push.togglePref("recurring", e.target.checked)}
                className="size-5 accent-[var(--fg)]"
              />
            </label>
          </div>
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
