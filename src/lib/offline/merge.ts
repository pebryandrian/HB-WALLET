import type { TransactionListItem } from "@/lib/data/transactions";
import type { OfflineQueueItem } from "@/lib/offline/queue";

export type MergeCategory = { id: string; name: string; icon: string };

export type MergedTransactions = {
  transactions: TransactionListItem[];
  /** ID sintetis (clientId antrean) untuk transaksi baru yang belum terkirim. */
  queuedCreateIds: Set<string>;
  /** ID transaksi server yang punya perubahan tertunda di antrean. */
  pendingUpdateIds: Set<string>;
};

function iconForCategory(
  category: MergeCategory | undefined,
  type: TransactionListItem["type"],
): string {
  return category?.icon ?? (type === "transfer" ? "banknote" : "tag");
}

/**
 * Gabungkan transaksi server dengan antrean offline untuk tampilan daftar:
 * - transaksi dengan hapus tertunda disembunyikan;
 * - transaksi dengan update tertunda ditampilkan memakai nilai terbaru dari antrean;
 * - transaksi baru yang masih di antrean (aksi create) ditampilkan sebagai item
 *   sintetis ber-ID `clientId` dengan penanda belum terkirim.
 *
 * Hasil diurutkan tanggal menurun; item antrean baru berada di atas item server
 * pada tanggal yang sama. Item antrean milik pengguna lain tidak boleh diberikan
 * ke fungsi ini (panggil dengan `queueForUser`).
 */
export function mergeTransactionsWithQueue(
  transactions: TransactionListItem[],
  queue: OfflineQueueItem[],
  categories: ReadonlyArray<MergeCategory>,
): MergedTransactions {
  const categoryMap = new Map(categories.map((c) => [c.id, c]));
  const deleteIds = new Set<string>();
  const updates = new Map<string, OfflineQueueItem>();

  for (const item of queue) {
    if (!item.transactionId) continue;
    if (item.action === "delete") {
      deleteIds.add(item.transactionId);
    } else if (item.action === "update" && item.payload) {
      updates.set(item.transactionId, item);
    }
  }

  const pendingUpdateIds = new Set<string>();
  const serverItems: TransactionListItem[] = [];
  for (const transaction of transactions) {
    if (deleteIds.has(transaction.id)) continue;
    const update = updates.get(transaction.id);
    if (update?.payload) {
      const { payload, display } = update;
      const category = payload.category_id ? categoryMap.get(payload.category_id) : undefined;
      pendingUpdateIds.add(transaction.id);
      serverItems.push({
        ...transaction,
        type: payload.type,
        amount: payload.amount,
        description: payload.description,
        note: payload.note,
        date: payload.date,
        category_id: payload.category_id,
        wallet_id: payload.wallet_id,
        to_wallet_id: payload.to_wallet_id,
        categoryName: display.categoryName,
        categoryIcon: iconForCategory(category, payload.type),
        walletName: display.walletName,
        toWalletName: display.toWalletName,
      });
    } else {
      serverItems.push(transaction);
    }
  }

  const queuedCreateIds = new Set<string>();
  const createItems: TransactionListItem[] = [];
  for (const item of queue) {
    if (item.action !== "create" || !item.payload) continue;
    const { payload, display } = item;
    const category = payload.category_id ? categoryMap.get(payload.category_id) : undefined;
    queuedCreateIds.add(item.clientId);
    createItems.push({
      id: item.clientId,
      type: payload.type,
      amount: payload.amount,
      description: payload.description,
      note: payload.note,
      date: payload.date,
      category_id: payload.category_id,
      wallet_id: payload.wallet_id,
      to_wallet_id: payload.to_wallet_id,
      categoryName: display.categoryName,
      categoryIcon: iconForCategory(category, payload.type),
      walletName: display.walletName,
      toWalletName: display.toWalletName,
    });
  }

  const merged = [...createItems, ...serverItems].sort((a, b) => b.date.localeCompare(a.date));
  return { transactions: merged, queuedCreateIds, pendingUpdateIds };
}
