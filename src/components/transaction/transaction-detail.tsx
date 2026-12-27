"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowLeft, Pencil, Trash2, Undo2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/cn";
import { EASE_OUT, POP_SPRING } from "@/lib/motion";
import { formatRupiah } from "@/lib/finance/format";
import { formatDateID } from "@/lib/finance/range";
import { renderIcon } from "@/lib/icons";
import { deleteTransaction, restoreTransaction } from "@/lib/transactions/actions";
import type { TransactionListItem } from "@/lib/data/transactions";

const TYPE_LABEL: Record<TransactionListItem["type"], string> = {
  expense: "Pengeluaran",
  income: "Pemasukan",
  transfer: "Transfer",
};

const TYPE_BLOCK: Record<TransactionListItem["type"], string> = {
  expense: "bg-block-pink",
  income: "bg-block-green",
  transfer: "bg-block-blue",
};

export function TransactionDetail({ transaction }: { transaction: TransactionListItem }) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletedId, setDeletedId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const signed =
    transaction.type === "income"
      ? `+${formatRupiah(transaction.amount)}`
      : transaction.type === "expense"
        ? `−${formatRupiah(transaction.amount)}`
        : formatRupiah(transaction.amount);

  function handleDelete() {
    setError(null);
    startTransition(async () => {
      try {
        const res = await deleteTransaction(transaction.id);
        if (res?.ok) {
          setConfirming(false);
          setDeletedId(transaction.id);
          setMessage("Transaksi dihapus.");
          // No router.refresh() here: refreshing would re-run the detail page,
          // which no longer finds the soft-deleted row and would show 404,
          // unmounting the Undo screen.
        } else {
          setError(res?.message ?? "Gagal menghapus transaksi.");
        }
      } catch {
        setError("Gagal menghapus transaksi. Periksa koneksi lalu coba lagi.");
      }
    });
  }

  function handleRestore() {
    if (!deletedId) return;
    setError(null);
    startTransition(async () => {
      try {
        const res = await restoreTransaction(deletedId);
        if (res?.ok) {
          setDeletedId(null);
          setMessage("Transaksi dikembalikan.");
          router.push(`/transaksi/${deletedId}`);
          router.refresh();
        } else {
          setError(res?.message ?? "Gagal mengurungkan penghapusan.");
        }
      } catch {
        setError("Gagal mengurungkan penghapusan. Periksa koneksi lalu coba lagi.");
      }
    });
  }

  return (
    <div className="py-4">
      <AnimatePresence mode="wait">
        {deletedId ? (
          <motion.div
            key="deleted"
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ duration: 0.26, ease: EASE_OUT }}
            className="py-10 text-center"
            role="status"
            aria-live="polite"
          >
            <motion.div
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={POP_SPRING}
              className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl border-2 border-ink bg-block-pink text-ink shadow-ink"
              aria-hidden
            >
              <Trash2 className="size-5 stroke-[2.5]" />
            </motion.div>
            <h1 className="font-display text-xl font-bold text-fg">Transaksi dihapus</h1>
            <p className="mt-1 text-sm text-muted">{transaction.description}</p>
            <AnimatePresence initial={false}>
              {error ? (
                <motion.p
                  key="deleted-error"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mx-auto mt-3 max-w-xs overflow-hidden rounded-xl border-2 border-ink bg-block-red px-3 py-2 text-xs font-semibold text-block-danger"
                  role="alert"
                >
                  {error}
                </motion.p>
              ) : null}
            </AnimatePresence>
            <div className="mx-auto mt-5 flex max-w-xs flex-col gap-2">
              <Button type="button" size="lg" loading={pending} onClick={handleRestore} leading={<Undo2 aria-hidden className="size-4" />}>
                Urungkan
              </Button>
              <Link
                href="/transaksi"
                className="inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-fg"
              >
                Kembali ke riwayat
              </Link>
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="detail"
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.28, ease: EASE_OUT }}
          >
            <header className="mb-5 flex items-center gap-3">
              <motion.div whileTap={{ scale: 0.9 }} transition={POP_SPRING}>
                <Link
                  href="/transaksi"
                  aria-label="Kembali ke riwayat"
                  className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                >
                  <ArrowLeft aria-hidden className="size-5 stroke-[2.5]" />
                </Link>
              </motion.div>
              <h1 className="flex-1 font-display text-2xl font-bold text-fg">Detail transaksi</h1>
              <motion.div whileTap={{ scale: 0.9 }} transition={POP_SPRING}>
                <Link
                  href={`/transaksi/${transaction.id}/edit`}
                  aria-label="Edit transaksi"
                  className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
                >
                  <Pencil aria-hidden className="size-4 stroke-[2.5]" />
                </Link>
              </motion.div>
            </header>

            <motion.section
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.32, ease: EASE_OUT, delay: 0.04 }}
              className="rounded-card border-2 border-border bg-surface p-5 text-center shadow-nb"
              aria-label="Ringkasan transaksi"
            >
              <span
                className={cn(
                  "inline-flex rounded-full border-2 border-ink px-3 py-1 text-[11px] font-bold text-ink",
                  TYPE_BLOCK[transaction.type],
                )}
              >
                {TYPE_LABEL[transaction.type]}
              </span>
              <p
                className={cn(
                  "tabular mt-3 font-display text-4xl font-bold",
                  transaction.type === "income"
                    ? "text-positive"
                    : transaction.type === "expense"
                      ? "text-negative"
                      : "text-fg",
                )}
              >
                {signed}
              </p>
              <p className="mt-2 text-base font-semibold break-words text-fg">{transaction.description}</p>
            </motion.section>

            <motion.section
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.32, ease: EASE_OUT, delay: 0.1 }}
              className="mt-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb"
            >
              <dl className="divide-y-2 divide-border text-sm">
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="font-medium text-muted">Kategori</dt>
                  <dd className="flex items-center gap-1.5 font-semibold text-fg">
                    {renderIcon(transaction.categoryIcon, "size-4")}
                    {transaction.categoryName}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="font-medium text-muted">Dompet</dt>
                  <dd className="font-semibold text-fg">
                    {transaction.walletName}
                    {transaction.type === "transfer" && transaction.toWalletName
                      ? ` → ${transaction.toWalletName}`
                      : ""}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-3 py-3">
                  <dt className="font-medium text-muted">Tanggal</dt>
                  <dd className="font-semibold text-fg">
                    <time dateTime={transaction.date}>{formatDateID(transaction.date)}</time>
                  </dd>
                </div>
                {transaction.note ? (
                  <div className="flex items-start justify-between gap-3 py-3">
                    <dt className="font-medium text-muted">Catatan</dt>
                    <dd className="max-w-[60%] text-right font-semibold break-words text-fg">{transaction.note}</dd>
                  </div>
                ) : null}
              </dl>
            </motion.section>

            <AnimatePresence initial={false}>
              {message ? (
                <motion.p
                  key="detail-message"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-3 overflow-hidden rounded-xl border-2 border-ink bg-block-green px-3 py-2 text-xs font-semibold text-ink shadow-ink-xs"
                  role="status"
                >
                  {message}
                </motion.p>
              ) : null}
              {error ? (
                <motion.p
                  key="detail-error"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-3 overflow-hidden rounded-xl border-2 border-ink bg-block-red px-3 py-2 text-xs font-semibold text-block-danger shadow-ink-xs"
                  role="alert"
                >
                  {error}
                </motion.p>
              ) : null}
            </AnimatePresence>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: EASE_OUT, delay: 0.16 }}
              className="mt-4 flex flex-col gap-2.5"
            >
              <Link
                href={`/transaksi/${transaction.id}/edit`}
                className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-accent px-6 text-base font-bold text-ink shadow-ink-sm transition active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
              >
                <Pencil aria-hidden className="size-4" /> Edit transaksi
              </Link>

              <Button
                variant="danger"
                size="lg"
                fullWidth
                disabled={pending}
                onClick={() => setConfirming(true)}
                leading={<Trash2 aria-hidden className="size-4" />}
              >
                Hapus transaksi
              </Button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <ConfirmDialog
        open={confirming}
        title="Hapus transaksi ini?"
        description={
          <>
            <span className="font-semibold text-fg">{transaction.description}</span> ({formatRupiah(transaction.amount)})
            akan dihapus dari riwayat. Kamu bisa mengurungkannya setelah dihapus.
          </>
        }
        confirmLabel="Hapus"
        destructive
        pending={pending}
        onConfirm={handleDelete}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
