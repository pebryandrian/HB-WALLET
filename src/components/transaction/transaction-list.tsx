"use client";

import { useMemo, useState, useSyncExternalStore, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Download, Plus, Search, SlidersHorizontal, X } from "lucide-react";

import { OfflineAwareLink } from "@/components/offline/offline-aware-link";
import { Money } from "@/components/privacy/privacy-provider";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Input } from "@/components/ui/field";
import { SlidingTabs, type SlidingTabOption } from "@/components/ui/sliding-tabs";
import { cn } from "@/lib/cn";
import { formatDateID } from "@/lib/finance/range";
import {
  activeFilterCount,
  filterTransactions,
  isFilterActive,
  type TransactionFilter,
} from "@/lib/finance/filters";
import { groupTransactionsByDate } from "@/lib/finance/analytics";
import { csvFileName, transactionsToCsv } from "@/lib/finance/csv";
import { mergeTransactionsWithQueue } from "@/lib/offline/merge";
import {
  createDeleteQueueItem,
  enqueueOfflineItem,
  getQueueServerSnapshot,
  getQueueSnapshot,
  newClientId,
  queueForUser,
  removeQueueItem,
  subscribeQueue,
  type OfflineQueueItem,
} from "@/lib/offline/queue";
import { deleteTransaction, restoreTransaction } from "@/lib/transactions/actions";
import { transactionPresetRange, type TransactionRangePreset } from "@/lib/finance/range";
import { renderIcon } from "@/lib/icons";
import type { TransactionListItem } from "@/lib/data/transactions";
import type { CategoryType } from "@/types/db";

type CategoryOption = { id: string; name: string; icon: string; type: CategoryType };

const PRESET_OPTIONS: { value: "" | TransactionRangePreset; label: string }[] = [
  { value: "", label: "Semua waktu" },
  { value: "today", label: "Hari ini" },
  { value: "7d", label: "7 hari" },
  { value: "30d", label: "30 hari" },
  { value: "month", label: "Bulan ini" },
];

type TypeFilter = "all" | "income" | "expense";

const TYPE_FILTER_OPTIONS: readonly SlidingTabOption<TypeFilter>[] = [
  { value: "all", label: "Semua" },
  { value: "expense", label: "Pengeluaran" },
  { value: "income", label: "Pemasukan" },
];

export function TransactionList({
  transactions,
  categories,
  userId,
  monthStartDay = 1,
}: {
  transactions: TransactionListItem[];
  categories: CategoryOption[];
  /** Pemilik antrean offline (hapus saat offline). */
  userId: string;
  /** Payday (1-28) used so "Bulan ini" follows the fiscal month. */
  monthStartDay?: number;
}) {
  const router = useRouter();
  const allQueue = useSyncExternalStore(subscribeQueue, getQueueSnapshot, getQueueServerSnapshot);
  const [search, setSearch] = useState("");
  const [preset, setPreset] = useState<string>("");
  const [type, setType] = useState<TypeFilter>("all");
  const [categoryIds, setCategoryIds] = useState<string[]>([]);
  const [minAmount, setMinAmount] = useState("");
  const [maxAmount, setMaxAmount] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<TransactionListItem | null>(null);
  const [bounds, setBounds] = useState<{ from?: string; to?: string }>({});
  const [lastDeleted, setLastDeleted] = useState<{
    id: string;
    description: string;
    /** Untuk hapus offline: clientId item delete yang bisa dibatalkan. */
    clientId?: string;
    /** Untuk hapus transaksi offline yang belum terkirim: item create untuk dikembalikan. */
    queuedItem?: OfflineQueueItem;
  } | null>(null);
  const [pending, startTransition] = useTransition();

  const userQueue = useMemo(() => queueForUser(allQueue, userId), [allQueue, userId]);
  // Gabungkan transaksi server dengan antrean: transaksi offline baru tampil,
  // update tertunda memakai nilai terbaru, dan hapus tertunda disembunyikan.
  const {
    transactions: visibleTransactions,
    queuedCreateIds,
    pendingUpdateIds,
  } = useMemo(
    () => mergeTransactionsWithQueue(transactions, userQueue, categories),
    [transactions, userQueue, categories],
  );
  // Banner undo untuk hapus offline hilang otomatis setelah antrean terkirim.
  const activeLastDeleted =
    lastDeleted?.clientId && !userQueue.some((item) => item.clientId === lastDeleted.clientId)
      ? null
      : lastDeleted;

  function selectPreset(next: string) {
    setPreset(next);
    if (!next) {
      setBounds({});
      return;
    }
    setBounds(transactionPresetRange(next as TransactionRangePreset, new Date(), monthStartDay));
  }

  const filter: TransactionFilter = useMemo(() => {
    const min = minAmount ? Number(minAmount) : null;
    const max = maxAmount ? Number(maxAmount) : null;
    return {
      from: bounds.from,
      to: bounds.to,
      type,
      categoryIds,
      minAmount: min !== null && Number.isFinite(min) ? min : null,
      maxAmount: max !== null && Number.isFinite(max) ? max : null,
      search,
    };
  }, [bounds, type, categoryIds, minAmount, maxAmount, search]);

  const filtered = useMemo(
    () => filterTransactions(visibleTransactions, filter),
    [visibleTransactions, filter],
  );
  const hasActiveFilter = isFilterActive(filter);
  const filterCount = activeFilterCount(filter);
  const groups = useMemo(() => groupTransactionsByDate(filtered), [filtered]);

  function toggleCategory(id: string) {
    setCategoryIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function resetFilters() {
    setPreset("");
    setBounds({});
    setType("all");
    setCategoryIds([]);
    setMinAmount("");
    setMaxAmount("");
    setSearch("");
  }

  function queueDelete(target: TransactionListItem): boolean {
    const item = createDeleteQueueItem(newClientId(), userId, target.id, {
      type: target.type,
      description: target.description,
      amount: target.amount,
      date: target.date,
      walletName: target.walletName,
      categoryName: target.categoryName,
      toWalletName: target.toWalletName,
    });
    enqueueOfflineItem(item);
    setDeleteTarget(null);
    setError(null);
    setMessage(null);
    setLastDeleted({ id: target.id, description: target.description, clientId: item.clientId });
    return true;
  }

  function confirmDelete() {
    if (!deleteTarget) return;
    const target = deleteTarget;
    setError(null);
    setMessage(null);
    if (queuedCreateIds.has(target.id)) {
      // Transaksi yang belum pernah terkirim cukup dibuang dari antrean lokal.
      const queuedItem = userQueue.find(
        (item) => item.action === "create" && item.clientId === target.id,
      );
      if (queuedItem) {
        removeQueueItem(queuedItem.clientId);
        setDeleteTarget(null);
        setLastDeleted({
          id: target.id,
          description: target.description,
          queuedItem,
        });
        return;
      }
    }
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      queueDelete(target);
      return;
    }
    startTransition(async () => {
      try {
        const res = await deleteTransaction(target.id);
        if (res?.ok) {
          setDeleteTarget(null);
          setLastDeleted({ id: target.id, description: target.description });
          setMessage(null);
          router.refresh();
        } else {
          setError(res?.message ?? "Gagal menghapus transaksi.");
        }
      } catch {
        // Gagal jaringan di tengah penghapusan → antrekan agar dikirim saat online.
        if (!queueDelete(target)) {
          setError("Gagal menghapus transaksi. Periksa koneksi lalu coba lagi.");
        }
      }
    });
  }

  function undoDelete() {
    if (!lastDeleted) return;
    setError(null);
    if (lastDeleted.queuedItem) {
      enqueueOfflineItem(lastDeleted.queuedItem);
      setMessage(`"${lastDeleted.description}" dikembalikan ke antrean.`);
      setLastDeleted(null);
      return;
    }
    if (lastDeleted.clientId) {
      removeQueueItem(lastDeleted.clientId);
      setMessage(`Penghapusan "${lastDeleted.description}" dibatalkan.`);
      setLastDeleted(null);
      return;
    }
    startTransition(async () => {
      try {
        const res = await restoreTransaction(lastDeleted.id);
        if (res?.ok) {
          setMessage(`"${lastDeleted.description}" dikembalikan.`);
          setLastDeleted(null);
          router.refresh();
        } else {
          setError(res?.message ?? "Gagal mengurungkan penghapusan.");
        }
      } catch {
        setError("Gagal mengurungkan penghapusan. Periksa koneksi lalu coba lagi.");
      }
    });
  }

  const activeCategories = categories.filter((c) => !categoryIds.includes(c.id));
  const selectedCategories = categories.filter((c) => categoryIds.includes(c.id));
  const deleteTargetQueuedCreate = deleteTarget !== null && queuedCreateIds.has(deleteTarget.id);

  function exportCsv() {
    setError(null);
    if (filtered.length === 0) {
      setMessage("Tidak ada transaksi untuk diekspor.");
      return;
    }
    try {
      const csv = transactionsToCsv(filtered);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = csvFileName(new Date());
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(`${filtered.length} transaksi diekspor ke CSV.`);
    } catch {
      setError("Gagal mengekspor CSV. Coba lagi sebentar lagi.");
    }
  }

  return (
    <div className="space-y-5">
      <div className="hb-enter flex flex-wrap items-center gap-2.5">
        <div className="relative min-w-0 flex-1 basis-48">
          <Search aria-hidden className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari deskripsi atau catatan…"
            aria-label="Cari transaksi"
            className="pl-9"
          />
        </div>
        <Button
          variant="secondary"
          onClick={exportCsv}
          disabled={filtered.length === 0}
          leading={<Download aria-hidden className="size-4" />}
          className="min-h-11 shrink-0 px-3"
          aria-label={`Ekspor ${filtered.length} transaksi ke CSV`}
          title="Unduh transaksi yang sedang tampil sebagai CSV"
        >
          CSV
        </Button>
        <Button
          variant={hasActiveFilter ? "primary" : "secondary"}
          onClick={() => setShowFilters((v) => !v)}
          aria-expanded={showFilters}
          aria-controls="transaction-filters"
          leading={<SlidersHorizontal aria-hidden className="size-4" />}
          className="shrink-0"
        >
          Filter{filterCount > 0 ? ` (${filterCount})` : ""}
        </Button>
      </div>

      {hasActiveFilter ? (
        <div className="hb-enter flex flex-wrap items-center gap-1.5">
          {selectedCategories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => toggleCategory(c.id)}
              aria-label={`Hapus filter ${c.name}`}
              className="hb-pop inline-flex items-center gap-1 rounded-full border-2 border-ink bg-accent px-2.5 py-1 text-[11px] font-bold text-ink shadow-ink-xs"
            >
              {c.name} <X aria-hidden className="size-3" />
            </button>
          ))}
          <button
            type="button"
            onClick={resetFilters}
            className="rounded-full border-2 border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-muted transition hover:text-fg active:translate-x-[1px] active:translate-y-[1px]"
          >
            Atur ulang
          </button>
        </div>
      ) : null}

      {showFilters ? (
        <div id="transaction-filters" className="hb-panel-in overflow-hidden">
          <div className="space-y-4 rounded-card border-2 border-border bg-surface p-5 shadow-nb">
          <Field label="Periode">
            <div className="flex flex-wrap gap-2">
              {PRESET_OPTIONS.map((p) => (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => selectPreset(p.value)}
                  aria-pressed={preset === p.value}
                  className={cn(
                    "rounded-full border-2 px-3 py-1.5 text-xs font-semibold transition active:translate-x-[1px] active:translate-y-[1px]",
                    preset === p.value
                      ? "border-ink bg-accent text-ink shadow-ink-xs"
                      : "border-border bg-surface text-muted shadow-nb-xs hover:text-fg",
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </Field>

          <Field label="Jenis">
            <SlidingTabs
              label="Jenis transaksi"
              options={TYPE_FILTER_OPTIONS}
              value={type}
              onChange={setType}
            />
          </Field>

          <Field label="Kategori">
            <div className="flex flex-wrap gap-2">
              {activeCategories.length === 0 ? (
                <span className="text-xs text-muted">Semua kategori dipilih.</span>
              ) : (
                activeCategories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCategory(c.id)}
                    className="inline-flex items-center gap-1.5 rounded-full border-2 border-border bg-surface px-2.5 py-1 text-[11px] font-semibold text-muted shadow-nb-xs transition hover:text-fg active:translate-x-[1px] active:translate-y-[1px]"
                  >
                    {renderIcon(c.icon, "size-3")}
                    {c.name}
                  </button>
                ))
              )}
            </div>
          </Field>

          <div className="grid grid-cols-2 gap-3.5">
            <Field label="Nominal minimal" htmlFor="filter-min">
              <Input
                id="filter-min"
                type="number"
                inputMode="numeric"
                min={0}
                value={minAmount}
                onChange={(e) => setMinAmount(e.target.value)}
                placeholder="0"
              />
            </Field>
            <Field label="Nominal maksimal" htmlFor="filter-max">
              <Input
                id="filter-max"
                type="number"
                inputMode="numeric"
                min={0}
                value={maxAmount}
                onChange={(e) => setMaxAmount(e.target.value)}
                placeholder="Tanpa batas"
              />
            </Field>
          </div>
          </div>
        </div>
      ) : null}

      {activeLastDeleted ? (
        <div className="hb-drop-in overflow-hidden">
          <div
            className="flex items-center justify-between gap-3 rounded-xl border-2 border-ink bg-accent px-3 py-2 text-xs font-semibold text-ink shadow-ink-sm"
            role="status"
          >
              <span className="min-w-0 truncate">
                &quot;{activeLastDeleted.description}&quot;{" "}
                {activeLastDeleted.queuedItem
                  ? "dihapus dari antrean."
                  : activeLastDeleted.clientId
                    ? "akan dihapus saat online."
                    : "dihapus."}
              </span>
              <button
                type="button"
                onClick={undoDelete}
                disabled={pending}
                className="shrink-0 rounded-lg border-2 border-border bg-surface px-2.5 py-1 font-bold text-fg shadow-nb-xs transition active:translate-x-[2px] active:translate-y-[2px] active:shadow-none disabled:opacity-50"
              >
                {activeLastDeleted.clientId ? "Batalkan" : "Urungkan"}
              </button>
          </div>
        </div>
      ) : null}
      {message ? (
        <p
          className="hb-enter rounded-xl border-2 border-ink bg-block-green px-3 py-2 text-xs font-semibold text-ink shadow-ink-xs"
          role="status"
        >
          {message}
        </p>
      ) : null}
      {error ? (
        <p
          className="hb-enter rounded-xl border-2 border-ink bg-block-red px-3 py-2 text-xs font-semibold text-block-danger shadow-ink-xs"
          role="alert"
        >
          {error}
        </p>
      ) : null}

      {groups.length === 0 ? (
        visibleTransactions.length === 0 ? (
          <EmptyState
            icon={<Plus aria-hidden className="size-6" />}
            title="Belum ada transaksi"
            description="Catat pemasukan atau pengeluaran pertamamu supaya saldo mulai terlihat."
            action={
              <OfflineAwareLink
                href="/transaksi/baru"
                className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border-2 border-ink bg-accent px-5 text-sm font-bold text-ink shadow-ink-sm transition active:translate-x-[3px] active:translate-y-[3px] active:shadow-none"
              >
                Catat transaksi
              </OfflineAwareLink>
            }
          />
        ) : (
          <EmptyState
            icon={<Search aria-hidden className="size-6" />}
            title="Tidak ada transaksi yang cocok"
            description="Coba ubah kata kunci, periode, atau filter yang dipilih."
            action={
              <Button variant="secondary" onClick={resetFilters}>
                Atur ulang filter
              </Button>
            }
          />
        )
      ) : (
        <div className="hb-stagger space-y-5">
          {groups.map((group) => (
            <section
              key={group.date}
              aria-label={`Transaksi ${formatDateID(group.date)}`}
            >
              <div className="mb-2.5 flex items-baseline justify-between gap-3 px-1">
                <h2 className="text-xs font-bold tracking-wide text-muted uppercase">
                  {formatDateID(group.date)}
                </h2>
                <span
                  className={cn(
                    "tabular text-[11px] font-medium",
                    group.net > 0 ? "text-positive" : group.net < 0 ? "text-negative" : "text-muted",
                  )}
                >
                  <Money amount={group.net} />
                </span>
              </div>
              <ul className="divide-y-2 divide-border overflow-hidden rounded-card border-2 border-border bg-surface shadow-nb">
                {group.items.map((t) => {
                  const signed = (
                    <Money amount={t.amount} signed={t.type} />
                  );
                  const isQueuedCreate = queuedCreateIds.has(t.id);
                  const itemContent = (
                    <>
                      <span className="block truncate text-sm font-medium text-fg">{t.description}</span>
                      <span className="mt-0.5 block truncate text-xs text-muted">
                        {t.categoryName} · {t.walletName}
                        {t.type === "transfer" && t.toWalletName ? ` → ${t.toWalletName}` : ""}
                        {t.note ? ` · ${t.note}` : ""}
                      </span>
                      {isQueuedCreate ? (
                        <span className="mt-0.5 block text-[10px] font-bold text-muted">
                          Transaksi offline menunggu dikirim
                        </span>
                      ) : pendingUpdateIds.has(t.id) ? (
                        <span className="mt-0.5 block text-[10px] font-bold text-muted">
                          Perubahan menunggu dikirim
                        </span>
                      ) : null}
                    </>
                  );
                  return (
                    <li
                      key={t.id}
                      className="flex items-center gap-3 px-3.5 py-3"
                    >
                      <span
                        className={cn(
                          "grid size-10 shrink-0 place-items-center rounded-xl border-2 border-ink text-ink",
                          t.type === "income"
                            ? "bg-block-green"
                            : t.type === "expense"
                              ? "bg-block-pink"
                              : "bg-block-blue",
                        )}
                        aria-hidden
                      >
                        {renderIcon(t.categoryIcon, "size-4")}
                      </span>
                      {isQueuedCreate ? (
                        <div className="min-w-0 flex-1 py-1">{itemContent}</div>
                      ) : (
                        <OfflineAwareLink
                          href={`/transaksi/${t.id}`}
                          className="min-w-0 flex-1 rounded-lg py-1"
                          ariaLabel={`${t.type === "income" ? "Pemasukan" : t.type === "expense" ? "Pengeluaran" : "Transfer"}: ${t.description}`}
                        >
                          {itemContent}
                        </OfflineAwareLink>
                      )}
                      <div className="flex shrink-0 items-center gap-1">
                        <span
                          className={cn(
                            "tabular text-sm font-semibold",
                            t.type === "income"
                              ? "text-positive"
                              : t.type === "expense"
                                ? "text-negative"
                                : "text-fg",
                          )}
                        >
                          {signed}
                        </span>
                        <Button
                          variant="ghost"
                          disabled={pending}
                          onClick={() => setDeleteTarget(t)}
                          aria-label={`Hapus transaksi ${t.description}`}
                          className="min-h-11 px-2 text-[11px] font-semibold text-block-danger hover:bg-block-red hover:text-block-danger"
                        >
                          Hapus
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
      )}

      {pending ? (
        <p className="text-center text-xs text-muted" role="status">
          Menyimpan perubahan…
        </p>
      ) : null}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={deleteTargetQueuedCreate ? "Hapus transaksi offline ini?" : "Hapus transaksi ini?"}
        description={
          deleteTarget ? (
            <>
              <span className="font-medium text-fg">{deleteTarget.description}</span> (<Money amount={deleteTarget.amount} />){" "}
              {deleteTargetQueuedCreate ? (
                <>belum terkirim ke server dan akan dibuang dari antrean perangkat. Kamu bisa mengurungkannya lewat tombol &quot;Urungkan&quot;.</>
              ) : (
                <>akan dihapus dari riwayat. Kamu bisa mengurungkannya lewat tombol &quot;Urungkan&quot; setelah dihapus.</>
              )}
            </>
          ) : null
        }
        confirmLabel="Hapus"
        destructive
        pending={pending}
        onConfirm={confirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
