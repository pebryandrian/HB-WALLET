import { describe, expect, it } from "vitest";

import {
  OFFLINE_QUEUE_KEY,
  classifyTransactionResult,
  clearOfflineQueue,
  createQueueItem,
  enqueueTransaction,
  getQueueSnapshot,
  newClientId,
  parseQueue,
  queueForUser,
  readQueue,
  removeQueueItem,
  retryableQueueItems,
  setQueueItemError,
  syncOfflineQueue,
  type OfflineQueueItem,
  type OfflineTransactionPayload,
  type QueueSendResult,
  type QueueStorage,
} from "@/lib/offline/queue";

const USER_A = "11111111-1111-4111-8111-111111111111";
const USER_B = "99999999-9999-4999-8999-999999999999";
const WALLET_ID = "22222222-2222-4222-8222-222222222222";
const WALLET_2 = "33333333-3333-4333-8333-333333333333";
const CAT_ID = "55555555-5555-4555-8555-555555555555";

function memoryStorage(): QueueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
  };
}

function payload(overrides: Partial<OfflineTransactionPayload> = {}): OfflineTransactionPayload {
  return {
    type: "expense",
    wallet_id: WALLET_ID,
    to_wallet_id: null,
    category_id: CAT_ID,
    amount: 25_000,
    description: "Kopi",
    note: null,
    date: "2027-01-03",
    ...overrides,
  };
}

function item(clientId: string, overrides: Partial<OfflineQueueItem> = {}): OfflineQueueItem {
  return {
    clientId,
    userId: USER_A,
    queuedAt: "2027-01-03T08:00:00.000Z",
    payload: payload(),
    display: { walletName: "BCA", categoryName: "Makan & Minum", toWalletName: null },
    error: null,
    ...overrides,
  };
}

const lookups = {
  wallets: [
    { id: WALLET_ID, name: "BCA" },
    { id: WALLET_2, name: "GoPay" },
  ],
  categories: [{ id: CAT_ID, name: "Makan & Minum" }],
};

describe("parseQueue", () => {
  it("returns an empty queue for null, invalid JSON, and non-arrays", () => {
    expect(parseQueue(null)).toEqual([]);
    expect(parseQueue("not json")).toEqual([]);
    expect(parseQueue('{"a":1}')).toEqual([]);
  });

  it("keeps valid items and drops malformed ones", () => {
    const good = item("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    const list = [
      good,
      { ...good, clientId: "" },
      { ...good, payload: { ...good.payload, amount: 0 } },
      { ...good, payload: { ...good.payload, type: "saldo" } },
      { ...good, userId: undefined },
      "string",
      null,
    ];
    expect(parseQueue(JSON.stringify(list))).toEqual([good]);
  });
});

describe("queue storage", () => {
  it("enqueue writes to storage and readQueue returns the saved list", () => {
    const storage = memoryStorage();
    const a = item("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    enqueueTransaction(a, storage);
    expect(readQueue(storage)).toEqual([a]);
    expect(storage.data.get(OFFLINE_QUEUE_KEY)).toContain("aaaaaaaa");
  });

  it("re-enqueuing the same clientId replaces instead of duplicating", () => {
    const storage = memoryStorage();
    const a = item("aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
    enqueueTransaction(a, storage);
    enqueueTransaction({ ...a, payload: payload({ amount: 30_000 }) }, storage);
    const queue = readQueue(storage);
    expect(queue).toHaveLength(1);
    expect(queue[0].payload.amount).toBe(30_000);
  });

  it("removeQueueItem removes only the matching clientId", () => {
    const storage = memoryStorage();
    enqueueTransaction(item("a"), storage);
    enqueueTransaction(item("b"), storage);
    removeQueueItem("a", storage);
    expect(readQueue(storage).map((entry) => entry.clientId)).toEqual(["b"]);
  });

  it("setQueueItemError updates one item without touching the others", () => {
    const storage = memoryStorage();
    enqueueTransaction(item("a"), storage);
    enqueueTransaction(item("b"), storage);
    setQueueItemError("b", "Dompet sudah diarsipkan.", storage);
    const queue = readQueue(storage);
    expect(queue.find((entry) => entry.clientId === "a")?.error).toBeNull();
    expect(queue.find((entry) => entry.clientId === "b")?.error).toBe("Dompet sudah diarsipkan.");
  });

  it("clearOfflineQueue empties the queue", () => {
    const storage = memoryStorage();
    enqueueTransaction(item("a"), storage);
    clearOfflineQueue(storage);
    expect(readQueue(storage)).toEqual([]);
  });

  it("queueForUser only returns the given user's items", () => {
    const storage = memoryStorage();
    enqueueTransaction(item("a", { userId: USER_A }), storage);
    enqueueTransaction(item("b", { userId: USER_B }), storage);
    expect(queueForUser(readQueue(storage), USER_A).map((entry) => entry.clientId)).toEqual(["a"]);
    expect(queueForUser(readQueue(storage), USER_B).map((entry) => entry.clientId)).toEqual(["b"]);
  });

  it("retryableQueueItems skips validation errors but keeps session errors and fresh items", () => {
    const list = [
      item("fresh"),
      item("session", { error: "Sesi habis. Masuk lagi untuk mengirim antrean." }),
      item("rejected", { error: "Dompet sudah diarsipkan." }),
    ];
    expect(retryableQueueItems(list).map((entry) => entry.clientId)).toEqual(["fresh", "session"]);
  });

  it("survives unavailable storage", () => {
    expect(readQueue(null)).toEqual([]);
    expect(() => enqueueTransaction(item("a"), null)).not.toThrow();
    expect(() => clearOfflineQueue(null)).not.toThrow();
  });
});

describe("createQueueItem", () => {
  it("resolves wallet, category, and target wallet names for display", () => {
    const created = createQueueItem(
      "cid",
      USER_A,
      payload({ type: "transfer", wallet_id: WALLET_ID, to_wallet_id: WALLET_2, category_id: null }),
      lookups,
      "2027-01-03T09:00:00.000Z",
    );
    expect(created).toMatchObject({
      clientId: "cid",
      userId: USER_A,
      queuedAt: "2027-01-03T09:00:00.000Z",
      error: null,
    });
    expect(created.display).toEqual({
      walletName: "BCA",
      categoryName: "Transfer",
      toWalletName: "GoPay",
    });
  });

  it("falls back to safe labels when references are missing", () => {
    const created = createQueueItem(
      "cid",
      USER_A,
      payload({ wallet_id: "unknown", category_id: "unknown" }),
      lookups,
    );
    expect(created.display).toEqual({
      walletName: "Dompet",
      categoryName: "Tanpa kategori",
      toWalletName: null,
    });
  });
});

describe("newClientId", () => {
  it("returns a valid v4 UUID", () => {
    const id = newClientId();
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    expect(newClientId()).not.toBe(id);
  });
});

describe("syncOfflineQueue", () => {
  const a = item("a");
  const b = item("b");
  const c = item("c");

  it("reports sent items in order", async () => {
    const seen: string[] = [];
    const outcome = await syncOfflineQueue([a, b], async (entry) => {
      seen.push(entry.clientId);
      return { status: "sent" };
    });
    expect(seen).toEqual(["a", "b"]);
    expect(outcome).toEqual({ sentIds: ["a", "b"], errors: [], stopped: false });
  });

  it("keeps invalid items with a message and continues with the rest", async () => {
    const send = async (entry: OfflineQueueItem): Promise<QueueSendResult> =>
      entry.clientId === "a" ? { status: "invalid", message: "Dompet diarsipkan." } : { status: "sent" };
    const outcome = await syncOfflineQueue([a, b], send);
    expect(outcome.sentIds).toEqual(["b"]);
    expect(outcome.errors).toEqual([{ clientId: "a", message: "Dompet diarsipkan." }]);
    expect(outcome.stopped).toBe(false);
  });

  it("stops at the first retryable failure so later items are not reordered", async () => {
    const seen: string[] = [];
    const send = async (entry: OfflineQueueItem): Promise<QueueSendResult> => {
      seen.push(entry.clientId);
      return entry.clientId === "b" ? { status: "retry", message: null } : { status: "sent" };
    };
    const outcome = await syncOfflineQueue([a, b, c], send);
    expect(seen).toEqual(["a", "b"]);
    expect(outcome.sentIds).toEqual(["a"]);
    expect(outcome.stopped).toBe(true);
    expect(outcome.errors).toEqual([{ clientId: "b", message: null }]);
  });

  it("treats a thrown sender as a retryable failure", async () => {
    const outcome = await syncOfflineQueue([a, b], async () => {
      throw new Error("network");
    });
    expect(outcome.sentIds).toEqual([]);
    expect(outcome.stopped).toBe(true);
  });
});

describe("classifyTransactionResult", () => {
  it("maps ok to sent", () => {
    expect(classifyTransactionResult({ ok: true, id: "x" })).toEqual({ status: "sent" });
  });

  it("maps field errors to invalid with the first message", () => {
    expect(classifyTransactionResult({ fields: { wallet_id: "Dompet diarsipkan." } })).toEqual({
      status: "invalid",
      message: "Dompet diarsipkan.",
    });
  });

  it("maps a session error to retry", () => {
    expect(classifyTransactionResult({ message: "Sesi habis. Muat ulang halaman lalu coba lagi." })).toEqual({
      status: "retry",
      message: "Sesi habis. Masuk lagi untuk mengirim antrean.",
    });
  });

  it("treats the legacy duplicate message as already recorded", () => {
    expect(classifyTransactionResult({ message: "Transaksi ini sudah tercatat sebelumnya." })).toEqual({
      status: "sent",
    });
  });

  it("maps network/server failures to retry", () => {
    expect(classifyTransactionResult({ message: "Gagal menyimpan transaksi. Coba lagi sebentar lagi." })).toEqual({
      status: "retry",
      message: "Gagal menyimpan transaksi. Coba lagi sebentar lagi.",
    });
    expect(classifyTransactionResult(undefined)).toEqual({ status: "retry", message: null });
  });
});

describe("getQueueSnapshot", () => {
  it("returns an empty array outside the browser", () => {
    expect(getQueueSnapshot()).toEqual([]);
  });
});
