"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Pencil, Trash2, Undo2 } from "lucide-react";

import { OfflineAwareLink } from "@/components/offline/offline-aware-link";
import { Money } from "@/components/privacy/privacy-provider";
import { enterDelay } from "@/components/motion/reveal";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { cn } from "@/lib/cn";
import { formatDateID } from "@/lib/finance/range";
import { renderIcon } from "@/lib/icons";
import {
  createDeleteQueueItem,
  enqueueOfflineItem,
  newClientId,
  removeQueueItem,
} from "@/lib/offline/queue";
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

export function TransactionDetail({
  transaction,
  userId,
}: {
  transaction: TransactionListItem;
  /** Pemilik antrean offline (hapus saat offline). */
  userId: string;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deletedId, setDeletedId] = useState<string | null>(null);
  const [queuedDeleteClientId, setQueuedDeleteClientId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const signed = <Money amount={transaction.amount} signed={transaction.type} />;
  const queuedDelete = queuedDeleteClientId !== null;

  function queueDelete(): boolean {
    const item = createDeleteQueueItem(newClientId(), userId, transaction.id, {
      type: transaction.type,
      description: transaction.description,
      amount: transaction.amount,
      date: transaction.date,
      walletName: transaction.walletName,
      categoryName: transaction.categoryName,
      toWalletName: transaction.toWalletName,
    });
    enqueueOfflineItem(item);
    setConfirming(false);
    setError(null);
    setQueuedDeleteClientId(item.clientId);
    setDeletedId(transaction.id);
    setMessage("Penghapusan menunggu dikirim.");
    return true;
  }

  function handleDelete() {
    setError(null);
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      queueDelete();
      return;
    }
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
        // Gagal jaringan di tengah penghapusan → antrekan agar dikirim saat online.
        if (!queueDelete()) {
          setError("Gagal menghapus transaksi. Periksa koneksi lalu coba lagi.");
        }
      }
    });
  }

  function handleRestore() {
    if (!deletedId) return;
    setError(null);
    if (queuedDeleteClientId) {
      removeQueueItem(queuedDeleteClientId);
      setQueuedDeleteClientId(null);
      setDeletedId(null);
      setMessage("Penghapusan dibatalkan.");
      return;
    }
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
      {deletedId ? (
        <div className="hb-pop py-10 text-center" role="status" aria-live="polite">
          <div
            className="hb-pop mx-auto mb-4 grid size-14 place-items-center rounded-2xl border-2 border-ink bg-block-pink text-ink shadow-ink"
            style={{ animationDelay: "60ms" }}
            aria-hidden
          >
            <Trash2 className="size-5 stroke-[2.5]" />
          </div>
          <h1 className="font-display text-xl font-bold text-fg">
            {queuedDelete ? "Penghapusan menunggu dikirim" : "Transaksi dihapus"}
          </h1>
          <p className="mt-1 text-sm text-muted">{transaction.description}</p>
          {queuedDelete ? (
            <p
              className="mx-auto mt-3 max-w-xs rounded-xl border-2 border-ink bg-block-orange px-3 py-2 text-xs font-semibold text-ink shadow-ink-xs"
              role="status"
            >
              Kamu sedang offline. Penghapusan akan dikirim otomatis saat koneksi kembali.
            </p>
          ) : null}
          {error ? (
            <p
              className="hb-enter mx-auto mt-3 max-w-xs rounded-xl border-2 border-ink bg-block-red px-3 py-2 text-xs font-semibold text-block-danger"
              role="alert"
            >
              {error}
            </p>
          ) : null}
          <div className="mx-auto mt-5 flex max-w-xs flex-col gap-2">
            <Button type="button" size="lg" loading={pending} onClick={handleRestore} leading={<Undo2 aria-hidden className="size-4" />}>
              {queuedDelete ? "Batalkan penghapusan" : "Urungkan"}
            </Button>
            <OfflineAwareLink
              href="/transaksi"
              className="inline-flex min-h-11 items-center justify-center rounded-xl px-4 text-sm font-semibold text-muted transition hover:bg-surface-2 hover:text-fg"
            >
              Kembali ke riwayat
            </OfflineAwareLink>
          </div>
        </div>
      ) : (
        <div className="hb-enter">
          <header className="mb-5 flex items-center gap-3">
            <div className="hb-tap">
              <OfflineAwareLink
                href="/transaksi"
                ariaLabel="Kembali ke riwayat"
                className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
              >
                <ArrowLeft aria-hidden className="size-5 stroke-[2.5]" />
              </OfflineAwareLink>
            </div>
            <h1 className="flex-1 font-display text-2xl font-bold text-fg">Detail transaksi</h1>
            <div className="hb-tap">
              <OfflineAwareLink
                href={`/transaksi/${transaction.id}/edit`}
                ariaLabel="Edit transaksi"
                className="grid size-10 shrink-0 place-items-center rounded-xl border-2 border-border bg-surface text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none"
              >
                <Pencil aria-hidden className="size-4 stroke-[2.5]" />
              </OfflineAwareLink>
            </div>
          </header>

          <section
            className="hb-enter rounded-card border-2 border-border bg-surface p-5 text-center shadow-nb"
            style={enterDelay(40)}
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
          </section>

          <section
            className="hb-enter mt-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb"
            style={enterDelay(100)}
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
          </section>

          {message ? (
            <p
              className="hb-enter mt-3 rounded-xl border-2 border-ink bg-block-green px-3 py-2 text-xs font-semibold text-ink shadow-ink-xs"
              role="status"
            >
              {message}
            </p>
          ) : null}
          {error ? (
            <p
              className="hb-enter mt-3 rounded-xl border-2 border-ink bg-block-red px-3 py-2 text-xs font-semibold text-block-danger shadow-ink-xs"
              role="alert"
            >
              {error}
            </p>
          ) : null}

          <div className="hb-enter mt-4 flex flex-col gap-2.5" style={enterDelay(160)}>
            <OfflineAwareLink
              href={`/transaksi/${transaction.id}/edit`}
              className="inline-flex min-h-12 items-center justify-center gap-2 rounded-2xl border-2 border-ink bg-accent px-6 text-base font-bold text-ink shadow-ink-sm transition active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
            >
              <Pencil aria-hidden className="size-4" /> Edit transaksi
            </OfflineAwareLink>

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
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirming}
        title="Hapus transaksi ini?"
        description={
          <>
            <span className="font-semibold text-fg">{transaction.description}</span> (<Money amount={transaction.amount} />)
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
