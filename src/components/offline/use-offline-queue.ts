"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

import { createTransaction } from "@/lib/transactions/actions";
import {
  classifyTransactionResult,
  getOnlineServerSnapshot,
  getOnlineSnapshot,
  getQueueServerSnapshot,
  getQueueSnapshot,
  queueForUser,
  readQueue,
  removeQueueItem,
  retryableQueueItems,
  setQueueItemError,
  subscribeOnline,
  subscribeQueue,
  syncOfflineQueue,
  type OfflineQueueItem,
  type QueueSendResult,
} from "@/lib/offline/queue";

const EMPTY: OfflineQueueItem[] = [];

/** Kirim satu item antrean lewat server action `createTransaction` (idempoten via client_id). */
async function sendQueuedTransaction(item: OfflineQueueItem): Promise<QueueSendResult> {
  const { payload, clientId } = item;
  const formData = new FormData();
  formData.set("type", payload.type);
  formData.set("wallet_id", payload.wallet_id);
  formData.set("to_wallet_id", payload.to_wallet_id ?? "");
  formData.set("category_id", payload.category_id ?? "");
  formData.set("amount", String(payload.amount));
  formData.set("description", payload.description);
  formData.set("note", payload.note ?? "");
  formData.set("date", payload.date);
  formData.set("client_id", clientId);
  try {
    const res = await createTransaction(undefined, formData);
    return classifyTransactionResult(res);
  } catch {
    return { status: "retry", message: null };
  }
}

export type OfflineQueueState = {
  queue: OfflineQueueItem[];
  online: boolean;
  syncing: boolean;
  syncNow: () => Promise<void>;
  removeItem: (clientId: string) => void;
  retryItem: (clientId: string) => Promise<void>;
};

/**
 * Antrean offline + status koneksi milik pengguna yang sedang masuk. Saat
 * online dan antrean berisi, item dikirim otomatis berurutan; bila jaringan
 * putus di tengah jalan, sisanya menunggu percobaan berikutnya. Item milik
 * akun lain di perangkat yang sama tidak pernah dikirim atas nama pengguna ini.
 *
 * Item yang ditolak validasi (`error` terisi dan bukan galat sesi) tidak
 * dikirim ulang otomatis terus-menerus; pengguna memilih "Kirim ulang" atau
 * menghapusnya.
 */
export function useOfflineQueue(userId: string | null): OfflineQueueState {
  const router = useRouter();
  const all = useSyncExternalStore(subscribeQueue, getQueueSnapshot, getQueueServerSnapshot);
  const online = useSyncExternalStore(subscribeOnline, getOnlineSnapshot, getOnlineServerSnapshot);
  const [syncing, setSyncing] = useState(false);
  const inFlight = useRef(false);

  const queue = useMemo(() => (userId ? queueForUser(all, userId) : EMPTY), [all, userId]);

  const run = useCallback(
    async (items: OfflineQueueItem[]) => {
      if (!userId || inFlight.current || items.length === 0) return;
      inFlight.current = true;
      setSyncing(true);
      try {
        // Kosongkan galat lama agar status visual jelas saat proses berjalan.
        for (const entry of items) {
          if (entry.error) setQueueItemError(entry.clientId, null);
        }
        const outcome = await syncOfflineQueue(items, sendQueuedTransaction);
        for (const clientId of outcome.sentIds) removeQueueItem(clientId);
        for (const err of outcome.errors) {
          // Galat sesi bukan salah data — jangan tandai item sebagai ditolak.
          if (err.message && !/sesi habis/i.test(err.message)) {
            setQueueItemError(err.clientId, err.message);
          }
        }
        if (outcome.sentIds.length > 0) router.refresh();
      } finally {
        inFlight.current = false;
        setSyncing(false);
      }
    },
    [router, userId],
  );

  // Item yang boleh dikirim otomatis: belum pernah ditolak validasi, atau
  // penolakannya karena sesi habis (perlu dicoba lagi setelah masuk).
  const retryableCount = useMemo(() => retryableQueueItems(queue).length, [queue]);

  // Kirim otomatis saat online / halaman dibuka / koneksi kembali. Efek hanya
  // bergantung pada jumlah item yang bisa dikirim, jadi kegagalan sesi tidak
  // memicu percobaan berulang tanpa henti.
  useEffect(() => {
    if (!online || !userId || retryableCount === 0 || inFlight.current) return;
    const timer = window.setTimeout(() => {
      void run(retryableQueueItems(queueForUser(readQueue(), userId)));
    }, 350);
    return () => window.clearTimeout(timer);
  }, [online, userId, retryableCount, run]);

  const syncNow = useCallback(async () => {
    if (!userId) return;
    await run(retryableQueueItems(queueForUser(readQueue(), userId)));
  }, [run, userId]);

  const retryItem = useCallback(
    async (clientId: string) => {
      if (!userId || inFlight.current) return;
      const item = queueForUser(readQueue(), userId).find((entry) => entry.clientId === clientId);
      if (item) await run([item]);
    },
    [run, userId],
  );

  const removeItem = useCallback((clientId: string) => {
    removeQueueItem(clientId);
  }, []);

  return { queue, online, syncing, syncNow, removeItem, retryItem };
}
