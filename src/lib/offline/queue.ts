/**
 * Antrean perubahan transaksi offline.
 *
 * Perubahan yang dibuat saat perangkat offline (atau saat koneksi putus di
 * tengah pengiriman) disimpan di `localStorage`:
 * - `create` — transaksi baru, dikirim lewat `createTransaction` dan idempoten
 *   terhadap `client_id` (UUID);
 * - `update` — perubahan transaksi yang sudah ada, dikirim lewat
 *   `updateTransaction` (menimpa nilai yang sama, aman bila diulang);
 * - `delete` — penghapusan lunak, dikirim lewat `deleteTransaction`; bila
 *   transaksi sudah tidak ada, tujuan penghapusan dianggap tercapai.
 *
 * Saat online kembali, antrean dikirim berurutan. Perubahan untuk transaksi
 * yang sama digabung: update terbaru menggantikan update/hapus sebelumnya,
 * dan hapus menggantikan update yang tertunda.
 */

export const OFFLINE_QUEUE_KEY = "hb-offline-queue";
/** Event internal supaya semua pemakai hook ikut terbarui di tab yang sama. */
export const OFFLINE_QUEUE_EVENT = "hb-offline-queue-change";

const TRANSACTION_TYPES = ["expense", "income", "transfer"] as const;
type QueuedType = (typeof TRANSACTION_TYPES)[number];

export const OFFLINE_QUEUE_ACTIONS = ["create", "update", "delete"] as const;
export type OfflineQueueAction = (typeof OFFLINE_QUEUE_ACTIONS)[number];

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

/**
 * Data tampilan antrean. Field transaksi (`type`, `description`, `amount`,
 * `date`) ikut disimpan supaya aksi hapus — yang tidak punya payload — tetap
 * bisa ditampilkan lengkap di bar antrean.
 */
export type OfflineTransactionDisplay = {
  type: QueuedType;
  description: string;
  amount: number;
  date: string;
  walletName: string;
  categoryName: string;
  toWalletName: string | null;
};

export type OfflineQueueItem = {
  clientId: string;
  /** Pemilik antrean — item hanya ditampilkan/dikirim untuk pengguna ini. */
  userId: string;
  queuedAt: string;
  action: OfflineQueueAction;
  /** ID transaksi server untuk aksi update/delete; `null` untuk create. */
  transactionId: string | null;
  /** Payload transaksi untuk create/update; `null` untuk delete. */
  payload: OfflineTransactionPayload | null;
  display: OfflineTransactionDisplay;
  /** Alasan gagal terakhir (mis. dompet diarsipkan) — `null` bila belum ada. */
  error?: string | null;
};

export type QueueLookups = {
  wallets: ReadonlyArray<{ id: string; name: string }>;
  categories: ReadonlyArray<{ id: string; name: string }>;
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

function normalizePayload(value: unknown): OfflineTransactionPayload | null {
  if (!isRecord(value)) return null;
  if (!TRANSACTION_TYPES.includes(value.type as QueuedType)) return null;
  if (typeof value.wallet_id !== "string" || value.wallet_id.length === 0) return null;
  if (typeof value.amount !== "number" || !Number.isFinite(value.amount) || value.amount <= 0) return null;
  if (typeof value.description !== "string" || value.description.length === 0) return null;
  if (typeof value.date !== "string" || value.date.length === 0) return null;
  if (value.to_wallet_id != null && typeof value.to_wallet_id !== "string") return null;
  if (value.category_id != null && typeof value.category_id !== "string") return null;
  if (value.note != null && typeof value.note !== "string") return null;
  return {
    type: value.type as QueuedType,
    wallet_id: value.wallet_id,
    to_wallet_id: (value.to_wallet_id as string | null | undefined) ?? null,
    category_id: (value.category_id as string | null | undefined) ?? null,
    amount: value.amount,
    description: value.description,
    note: (value.note as string | null | undefined) ?? null,
    date: value.date,
  };
}

/**
 * Normalisasi satu item dari storage. Item lama (sebelum dukungan edit/hapus)
 * tidak punya `action`, `transactionId`, dan field transaksi di `display`;
 * semuanya dianggap aksi `create` dan dilengkapi dari `payload`.
 */
function normalizeQueueItem(value: unknown): OfflineQueueItem | null {
  if (!isRecord(value)) return null;
  if (typeof value.clientId !== "string" || value.clientId.length === 0) return null;
  if (typeof value.userId !== "string" || value.userId.length === 0) return null;
  if (typeof value.queuedAt !== "string") return null;

  let action: OfflineQueueAction;
  if (value.action === undefined || value.action === null) {
    action = "create";
  } else if (OFFLINE_QUEUE_ACTIONS.includes(value.action as OfflineQueueAction)) {
    action = value.action as OfflineQueueAction;
  } else {
    return null;
  }

  const payload = normalizePayload(value.payload);
  let transactionId: string | null = null;
  if (value.transactionId !== undefined && value.transactionId !== null) {
    if (typeof value.transactionId !== "string" || value.transactionId.length === 0) return null;
    transactionId = value.transactionId;
  }

  if (action === "create") {
    if (!payload) return null;
    transactionId = null;
  } else {
    if (!transactionId) return null;
    if (action === "update" && !payload) return null;
  }

  if (!isRecord(value.display)) return null;
  const rawDisplay = value.display;
  const fallback = action === "delete" ? null : payload;

  const type = TRANSACTION_TYPES.includes(rawDisplay.type as QueuedType)
    ? (rawDisplay.type as QueuedType)
    : fallback?.type;
  const description =
    typeof rawDisplay.description === "string" && rawDisplay.description.length > 0
      ? rawDisplay.description
      : fallback?.description;
  const amount =
    typeof rawDisplay.amount === "number" && Number.isFinite(rawDisplay.amount) && rawDisplay.amount > 0
      ? rawDisplay.amount
      : fallback?.amount;
  const date =
    typeof rawDisplay.date === "string" && rawDisplay.date.length > 0
      ? rawDisplay.date
      : fallback?.date;

  if (!type || !description || !amount || !date) return null;

  const walletName =
    typeof rawDisplay.walletName === "string" && rawDisplay.walletName.length > 0
      ? rawDisplay.walletName
      : "Dompet";
  const categoryName =
    typeof rawDisplay.categoryName === "string" && rawDisplay.categoryName.length > 0
      ? rawDisplay.categoryName
      : type === "transfer"
        ? "Transfer"
        : "Tanpa kategori";
  const toWalletName =
    typeof rawDisplay.toWalletName === "string" && rawDisplay.toWalletName.length > 0
      ? rawDisplay.toWalletName
      : null;

  return {
    clientId: value.clientId,
    userId: value.userId,
    queuedAt: value.queuedAt,
    action,
    transactionId: action === "create" ? null : transactionId,
    payload: action === "delete" ? null : payload,
    display: {
      type,
      description,
      amount,
      date,
      walletName,
      categoryName,
      toWalletName,
    },
    error: typeof value.error === "string" ? value.error : null,
  };
}

/** Parse isi storage; data rusak atau bentuk lama diabaikan/dinormalisasi aman. */
export function parseQueue(raw: string | null): OfflineQueueItem[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const items: OfflineQueueItem[] = [];
    for (const entry of parsed) {
      const normalized = normalizeQueueItem(entry);
      if (normalized) items.push(normalized);
    }
    return items;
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

/**
 * Tambah item antrean dengan penggabungan per transaksi:
 * - `create` dengan `clientId` sama menggantikan item lama;
 * - `update` menggantikan update/hapus tertunda untuk transaksi yang sama;
 * - `delete` menggantikan update/hapus tertunda untuk transaksi yang sama.
 */
export function enqueueOfflineItem(
  item: OfflineQueueItem,
  storage: QueueStorage | null = browserStorage(),
): OfflineQueueItem[] {
  const normalized = normalizeQueueItem(item);
  const current = readQueue(storage);
  if (!normalized) return current;

  let next = current.filter((existing) => existing.clientId !== normalized.clientId);
  if (normalized.action !== "create") {
    const txId = normalized.transactionId;
    next = next.filter(
      (existing) =>
        !(
          (existing.action === "update" || existing.action === "delete") &&
          existing.transactionId === txId
        ),
    );
  }
  next.push(normalized);
  writeQueue(next, storage);
  return next;
}

/** Tambah transaksi baru ke antrean. `clientId` yang sama menggantikan item lama. */
export function enqueueTransaction(
  item: OfflineQueueItem,
  storage: QueueStorage | null = browserStorage(),
): OfflineQueueItem[] {
  return enqueueOfflineItem({ ...item, action: "create", transactionId: null }, storage);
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

function displayFromPayload(
  payload: OfflineTransactionPayload,
  lookups: QueueLookups,
): OfflineTransactionDisplay {
  const wallet = lookups.wallets.find((w) => w.id === payload.wallet_id);
  const toWallet = payload.to_wallet_id
    ? lookups.wallets.find((w) => w.id === payload.to_wallet_id)
    : null;
  const category = payload.category_id
    ? lookups.categories.find((c) => c.id === payload.category_id)
    : null;
  return {
    type: payload.type,
    description: payload.description,
    amount: payload.amount,
    date: payload.date,
    walletName: wallet?.name ?? "Dompet",
    categoryName:
      payload.type === "transfer"
        ? "Transfer"
        : category?.name ?? "Tanpa kategori",
    toWalletName: toWallet?.name ?? null,
  };
}

/** Susun item `create` lengkap dengan nama dompet/kategori untuk ditampilkan. */
export function createQueueItem(
  clientId: string,
  userId: string,
  payload: OfflineTransactionPayload,
  lookups: QueueLookups,
  nowISO: string = new Date().toISOString(),
): OfflineQueueItem {
  return {
    clientId,
    userId,
    queuedAt: nowISO,
    action: "create",
    transactionId: null,
    payload,
    display: displayFromPayload(payload, lookups),
    error: null,
  };
}

/** Susun item `update` untuk transaksi yang sudah tercatat di server. */
export function createUpdateQueueItem(
  clientId: string,
  userId: string,
  transactionId: string,
  payload: OfflineTransactionPayload,
  lookups: QueueLookups,
  nowISO: string = new Date().toISOString(),
): OfflineQueueItem {
  return {
    clientId,
    userId,
    queuedAt: nowISO,
    action: "update",
    transactionId,
    payload,
    display: displayFromPayload(payload, lookups),
    error: null,
  };
}

/** Susun item `delete`; `display` diambil dari transaksi yang tampil di layar. */
export function createDeleteQueueItem(
  clientId: string,
  userId: string,
  transactionId: string,
  display: OfflineTransactionDisplay,
  nowISO: string = new Date().toISOString(),
): OfflineQueueItem {
  return {
    clientId,
    userId,
    queuedAt: nowISO,
    action: "delete",
    transactionId,
    payload: null,
    display,
    error: null,
  };
}

/**
 * FormData untuk server action `createTransaction` / `updateTransaction`.
 * `null` untuk aksi hapus atau data yang tidak lengkap.
 */
export function buildQueueFormData(item: OfflineQueueItem): FormData | null {
  if (item.action === "delete" || !item.payload) return null;
  if (item.action === "update" && !item.transactionId) return null;
  const { payload } = item;
  const formData = new FormData();
  formData.set("type", payload.type);
  formData.set("wallet_id", payload.wallet_id);
  formData.set("to_wallet_id", payload.to_wallet_id ?? "");
  formData.set("category_id", payload.category_id ?? "");
  formData.set("amount", String(payload.amount));
  formData.set("description", payload.description);
  formData.set("note", payload.note ?? "");
  formData.set("date", payload.date);
  if (item.action === "update") {
    formData.set("id", item.transactionId as string);
  } else {
    formData.set("client_id", item.clientId);
  }
  return formData;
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

export type QueueActionResult =
  | { ok?: boolean; id?: string; fields?: Record<string, string>; message?: string }
  | undefined;

/**
 * Terjemahkan hasil server action transaksi menjadi hasil antrean sesuai aksi.
 * - create: pesan duplikat lama (`sudah tercatat`) berarti sudah tersimpan.
 * - delete: transaksi yang sudah tidak ditemukan berarti tujuan hapus tercapai.
 * - update: transaksi yang sudah tidak ditemukan ditolak permanen (tidak akan
 *   pernah berhasil bila diulang).
 */
export function classifyQueueResult(
  action: OfflineQueueAction,
  res: QueueActionResult,
): QueueSendResult {
  if (res?.ok) return { status: "sent" };
  if (res?.fields && Object.keys(res.fields).length > 0) {
    return { status: "invalid", message: Object.values(res.fields)[0] ?? "Data transaksi tidak valid." };
  }
  const message = res?.message ?? "";
  if (/sesi habis/i.test(message)) {
    return { status: "retry", message: "Sesi habis. Masuk lagi untuk mengirim antrean." };
  }
  if (action === "create" && /sudah tercatat/i.test(message)) return { status: "sent" };
  if (action === "delete" && /tidak ditemukan/i.test(message)) return { status: "sent" };
  if (action === "update" && /tidak ditemukan/i.test(message)) {
    return { status: "invalid", message: message || "Transaksi tidak ditemukan." };
  }
  return { status: "retry", message: message || null };
}

/** Kompatibilitas: klasifikasi hasil `createTransaction`. */
export function classifyTransactionResult(res: QueueActionResult): QueueSendResult {
  return classifyQueueResult("create", res);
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
