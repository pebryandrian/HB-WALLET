/**
 * Antrean transaksi offline.
 *
 * Transaksi yang dibuat saat perangkat offline (atau saat koneksi putus di
 * tengah pengiriman) disimpan di `localStorage` bersama `client_id` (UUID).
 * Saat online kembali, antrean dikirim ulang ke server action `createTransaction`
 * yang idempoten terhadap `client_id`, jadi pengiriman ganda tidak mungkin
 * mencatat transaksi dua kali.
 */

export const OFFLINE_QUEUE_KEY = "hb-offline-queue";
/** Event internal supaya semua pemakai hook ikut terbarui di tab yang sama. */
export const OFFLINE_QUEUE_EVENT = "hb-offline-queue-change";

const TRANSACTION_TYPES = ["expense", "income", "transfer"] as const;
type QueuedType = (typeof TRANSACTION_TYPES)[number];

export type OfflineTransactionPayload = {
  type: QueuedType;
  wallet_id: string;
  to_wallet_id: string | null;
  category_id: string | null;
  amount: number;
  description: string;
  note: string | null;
  date: string;
};

export type OfflineTransactionDisplay = {
  walletName: string;
  categoryName: string;
  toWalletName: string | null;
};

export type OfflineQueueItem = {
  clientId: string;
  /** Pemilik antrean — item hanya ditampilkan/dikirim untuk pengguna ini. */
  userId: string;
  queuedAt: string;
  payload: OfflineTransactionPayload;
  display: OfflineTransactionDisplay;
  /** Alasan gagal terakhir (mis. dompet diarsipkan) — `null` bila belum ada. */
  error?: string | null;
};

/** Bentuk minimal Web Storage yang dipakai modul ini (mudah diuji). */
export type QueueStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
};

const EMPTY_QUEUE: OfflineQueueItem[] = [];

function browserStorage(): QueueStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function isQueuedItem(value: unknown): value is OfflineQueueItem {
  if (!isRecord(value)) return false;
  const payload = value.payload;
  if (!isRecord(payload)) return false;
  if (typeof value.clientId !== "string" || value.clientId.length === 0) return false;
  if (typeof value.userId !== "string" || value.userId.length === 0) return false;
  if (typeof value.queuedAt !== "string") return false;
  if (!TRANSACTION_TYPES.includes(payload.type as QueuedType)) return false;
  if (typeof payload.wallet_id !== "string" || payload.wallet_id.length === 0) return false;
  if (typeof payload.amount !== "number" || !Number.isFinite(payload.amount) || payload.amount <= 0) return false;
  if (typeof payload.description !== "string" || payload.description.length === 0) return false;
  if (typeof payload.date !== "string") return false;
  return isRecord(value.display);
}

/** Parse isi storage; data rusak atau bentuk lama diabaikan dengan aman. */
export function parseQueue(raw: string | null): OfflineQueueItem[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isQueuedItem);
  } catch {
    return [];
  }
}

export function readQueue(storage: QueueStorage | null = browserStorage()): OfflineQueueItem[] {
  if (!storage) return [];
  try {
    return parseQueue(storage.getItem(OFFLINE_QUEUE_KEY));
  } catch {
    return [];
  }
}

export function notifyQueueChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OFFLINE_QUEUE_EVENT));
}

function writeQueue(items: OfflineQueueItem[], storage: QueueStorage | null = browserStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(items));
  } catch {
    // Storage penuh/diblokir — antrean tidak bisa disimpan.
  }
  notifyQueueChange();
}

/** Tambah transaksi ke antrean. `clientId` yang sama menggantikan item lama. */
export function enqueueTransaction(
  item: OfflineQueueItem,
  storage: QueueStorage | null = browserStorage(),
): OfflineQueueItem[] {
  const next = readQueue(storage).filter((existing) => existing.clientId !== item.clientId);
  next.push({ ...item, error: item.error ?? null });
  writeQueue(next, storage);
  return next;
}

export function removeQueueItem(
  clientId: string,
  storage: QueueStorage | null = browserStorage(),
): OfflineQueueItem[] {
  const next = readQueue(storage).filter((item) => item.clientId !== clientId);
  writeQueue(next, storage);
  return next;
}

/** Perbarui pesan galat satu item tanpa menyentuh item lain. */
export function setQueueItemError(
  clientId: string,
  error: string | null,
  storage: QueueStorage | null = browserStorage(),
): OfflineQueueItem[] {
  const next = readQueue(storage).map((item) =>
    item.clientId === clientId ? { ...item, error } : item,
  );
  writeQueue(next, storage);
  return next;
}

/** Item antrean milik satu pengguna (antrean perangkat bisa berisi beberapa akun). */
export function queueForUser(queue: OfflineQueueItem[], userId: string): OfflineQueueItem[] {
  return queue.filter((item) => item.userId === userId);
}

export function clearOfflineQueue(storage: QueueStorage | null = browserStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(OFFLINE_QUEUE_KEY, "[]");
  } catch {
    // abaikan
  }
  notifyQueueChange();
}

/** Susun item antrean lengkap dengan nama dompet/kategori untuk ditampilkan. */
export function createQueueItem(
  clientId: string,
  userId: string,
  payload: OfflineTransactionPayload,
  lookups: {
    wallets: ReadonlyArray<{ id: string; name: string }>;
    categories: ReadonlyArray<{ id: string; name: string }>;
  },
  nowISO: string = new Date().toISOString(),
): OfflineQueueItem {
  const wallet = lookups.wallets.find((w) => w.id === payload.wallet_id);
  const toWallet = payload.to_wallet_id
    ? lookups.wallets.find((w) => w.id === payload.to_wallet_id)
    : null;
  const category = payload.category_id
    ? lookups.categories.find((c) => c.id === payload.category_id)
    : null;
  return {
    clientId,
    userId,
    queuedAt: nowISO,
    payload,
    display: {
      walletName: wallet?.name ?? "Dompet",
      categoryName:
        payload.type === "transfer"
          ? "Transfer"
          : category?.name ?? "Tanpa kategori",
      toWalletName: toWallet?.name ?? null,
    },
    error: null,
  };
}

/** UUID v4 untuk `client_id`; fallback bila `crypto.randomUUID` tidak ada. */
export function newClientId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0"));
  return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex.slice(6, 8).join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
}

// ---------------------------------------------------------------------------
// Sinkronisasi
// ---------------------------------------------------------------------------

export type QueueSendResult =
  | { status: "sent" }
  /** Gagal sementara (jaringan/server) — item dipertahankan, sisa antrean menunggu. */
  | { status: "retry"; message?: string | null }
  /** Data ditolak server (mis. dompet diarsipkan) — item dipertahankan dengan pesan. */
  | { status: "invalid"; message: string };

export type QueueSender = (item: OfflineQueueItem) => Promise<QueueSendResult>;

export type SyncOutcome = {
  sentIds: string[];
  errors: Array<{ clientId: string; message: string | null }>;
  stopped: boolean;
};

/**
 * Kirim antrean berurutan. Item yang berhasil dicatat masuk `sentIds`; item
 * yang ditolak validasi tetap di antrean dengan pesan galat; kegagalan
 * jaringan/server menghentikan proses supaya urutan & data tidak hilang.
 */
export async function syncOfflineQueue(
  queue: OfflineQueueItem[],
  send: QueueSender,
): Promise<SyncOutcome> {
  const sentIds: string[] = [];
  const errors: Array<{ clientId: string; message: string | null }> = [];
  let stopped = false;

  for (const item of queue) {
    if (stopped) break;
    let result: QueueSendResult;
    try {
      result = await send(item);
    } catch {
      result = { status: "retry", message: null };
    }
    if (result.status === "sent") {
      sentIds.push(item.clientId);
    } else if (result.status === "invalid") {
      errors.push({ clientId: item.clientId, message: result.message });
    } else {
      errors.push({ clientId: item.clientId, message: result.message ?? null });
      stopped = true;
    }
  }

  return { sentIds, errors, stopped };
}

/**
 * Item yang boleh dikirim otomatis: belum pernah ditolak validasi, atau
 * penolakannya karena sesi habis (layak dicoba lagi setelah masuk).
 */
export function retryableQueueItems(queue: OfflineQueueItem[]): OfflineQueueItem[] {
  return queue.filter((entry) => !entry.error || /sesi habis/i.test(entry.error));
}

/** Terjemahkan hasil server action `createTransaction` menjadi hasil antrean. */
export function classifyTransactionResult(
  res: { ok?: boolean; id?: string; fields?: Record<string, string>; message?: string } | undefined,
): QueueSendResult {
  if (res?.ok) return { status: "sent" };
  if (res?.fields && Object.keys(res.fields).length > 0) {
    return { status: "invalid", message: Object.values(res.fields)[0] ?? "Data transaksi tidak valid." };
  }
  const message = res?.message ?? "";
  if (/sesi habis/i.test(message)) {
    return { status: "retry", message: "Sesi habis. Masuk lagi untuk mengirim antrean." };
  }
  // Kompatibilitas: server lama mengembalikan pesan ini saat client_id sudah ada.
  if (/sudah tercatat/i.test(message)) return { status: "sent" };
  return { status: "retry", message: message || null };
}

// ---------------------------------------------------------------------------
// Hook store (useSyncExternalStore)
// ---------------------------------------------------------------------------

let snapshotRaw: string | null | undefined;
let snapshotQueue: OfflineQueueItem[] = EMPTY_QUEUE;

/** Snapshot antrean yang stabil antar-render (referensi sama bila isi sama). */
export function getQueueSnapshot(): OfflineQueueItem[] {
  if (typeof window === "undefined") return EMPTY_QUEUE;
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(OFFLINE_QUEUE_KEY);
  } catch {
    return EMPTY_QUEUE;
  }
  if (raw === snapshotRaw) return snapshotQueue;
  snapshotRaw = raw;
  snapshotQueue = parseQueue(raw);
  return snapshotQueue;
}

export function getQueueServerSnapshot(): OfflineQueueItem[] {
  return EMPTY_QUEUE;
}

export function subscribeQueue(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("storage", callback);
  window.addEventListener(OFFLINE_QUEUE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(OFFLINE_QUEUE_EVENT, callback);
  };
}

export function subscribeOnline(callback: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

export function getOnlineSnapshot(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

export function getOnlineServerSnapshot(): boolean {
  return true;
}
