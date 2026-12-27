"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CloudUpload, RefreshCw, Trash2, WifiOff, X } from "lucide-react";

import { useOfflineQueue } from "@/components/offline/use-offline-queue";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatRupiah } from "@/lib/finance/format";
import { formatDateID } from "@/lib/finance/range";
import { EASE_OUT } from "@/lib/motion";
import { retryableQueueItems } from "@/lib/offline/queue";

const TYPE_LABEL = { expense: "Pengeluaran", income: "Pemasukan", transfer: "Transfer" } as const;

/**
 * Bar status offline & antrean transaksi, dirender di dalam konten halaman
 * (sudah memiliki padding horizontal dari AppShell). Tampil hanya saat
 * perangkat offline atau masih ada transaksi yang belum terkirim.
 */
export function OfflineBar({ userId }: { userId: string }) {
  const { queue, online, syncing, syncNow, removeItem, retryItem } = useOfflineQueue(userId);
  const [expanded, setExpanded] = useState(false);

  if (online && queue.length === 0) return null;

  const retryableCount = retryableQueueItems(queue).length;
  const hasErrors = queue.some((item) => item.error);

  const title = !online
    ? "Kamu sedang offline"
    : syncing
      ? "Mengirim transaksi…"
      : `${queue.length} transaksi menunggu dikirim`;

  const subtitle = !online
    ? queue.length > 0
      ? `${queue.length} transaksi tersimpan di perangkat ini dan akan dikirim otomatis saat online.`
      : "Transaksi baru akan disimpan di perangkat lalu dikirim otomatis saat koneksi kembali."
    : hasErrors
      ? "Sebagian transaksi ditolak. Periksa lalu kirim ulang atau hapus."
      : "Transaksi tersimpan di perangkat dan sedang dikirim ke server.";

  return (
    <motion.section
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: EASE_OUT }}
      aria-label="Status offline dan antrean transaksi"
      className={cn(
        "mb-5 rounded-card border-2 border-ink p-4 text-ink shadow-ink",
        !online ? "bg-block-orange" : hasErrors ? "bg-block-red text-block-danger" : "bg-accent",
      )}
    >
      <div className="flex items-start gap-3">
        <span
          className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-ink bg-paper text-ink"
          aria-hidden
        >
          {!online ? (
            <WifiOff className="size-4 stroke-[2.5]" />
          ) : (
            <motion.span
              animate={syncing ? { rotate: 360 } : { rotate: 0 }}
              transition={syncing ? { repeat: Infinity, duration: 1, ease: "linear" } : { duration: 0.2 }}
              className="flex"
            >
              <CloudUpload className="size-4 stroke-[2.5]" />
            </motion.span>
          )}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold" role="status" aria-live="polite">
            {title}
          </p>
          <p className="mt-0.5 text-xs font-medium opacity-80">{subtitle}</p>

          {queue.length > 0 ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {online && retryableCount > 0 ? (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void syncNow()}
                  className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border-2 border-ink bg-paper px-3 text-xs font-bold text-ink shadow-ink-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50"
                >
                  <RefreshCw aria-hidden className={cn("size-3.5", syncing && "animate-spin")} />
                  {syncing ? "Mengirim…" : "Kirim sekarang"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-expanded={expanded}
                aria-controls="offline-queue-list"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border-2 border-ink bg-paper px-3 text-xs font-bold text-ink shadow-ink-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
              >
                {expanded ? <X aria-hidden className="size-3.5" /> : null}
                {expanded ? "Tutup daftar" : `Lihat daftar (${queue.length})`}
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <AnimatePresence initial={false}>
        {expanded && queue.length > 0 ? (
          <motion.div
            key="queue-list"
            id="offline-queue-list"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: EASE_OUT }}
            className="overflow-hidden"
          >
            <ul className="mt-3 space-y-2.5 border-t-2 border-ink/30 pt-3">
              {queue.map((item) => (
                <li key={item.clientId} className="rounded-xl border-2 border-ink bg-paper p-3 text-ink">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-bold">{item.payload.description}</p>
                      <p className="mt-0.5 truncate text-[11px] font-medium text-ink/70">
                        {TYPE_LABEL[item.payload.type]} · {item.display.categoryName} ·{" "}
                        {item.display.walletName}
                        {item.payload.type === "transfer" && item.display.toWalletName
                          ? ` → ${item.display.toWalletName}`
                          : ""}{" "}
                        · {formatDateID(item.payload.date)}
                      </p>
                      <p className="tabular mt-1 text-xs font-bold">
                        {formatRupiah(item.payload.amount)}
                      </p>
                      {item.error ? (
                        <p className="mt-1 text-[11px] font-semibold text-block-danger" role="alert">
                          {item.error}
                        </p>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 flex-col gap-1.5">
                      {online && item.error ? (
                        <Button
                          variant="secondary"
                          size="md"
                          disabled={syncing}
                          onClick={() => void retryItem(item.clientId)}
                          className="min-h-9 px-2 text-[11px]"
                          leading={<RefreshCw aria-hidden className="size-3.5" />}
                        >
                          Kirim ulang
                        </Button>
                      ) : null}
                      <Button
                        variant="ghost"
                        size="md"
                        disabled={syncing}
                        onClick={() => removeItem(item.clientId)}
                        className="min-h-9 px-2 text-[11px] text-block-danger hover:bg-block-red hover:text-block-danger"
                        leading={<Trash2 aria-hidden className="size-3.5" />}
                      >
                        Hapus
                      </Button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </motion.div>
        ) : null}
      </AnimatePresence>
    </motion.section>
  );
}
