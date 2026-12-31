import { describe, expect, it } from "vitest";

import { mergeTransactionsWithQueue } from "@/lib/offline/merge";
import {
  createDeleteQueueItem,
  createQueueItem,
  createUpdateQueueItem,
  type OfflineQueueItem,
} from "@/lib/offline/queue";
import type { TransactionListItem } from "@/lib/data/transactions";

const WALLET = "22222222-2222-4222-8222-222222222222";
const WALLET_2 = "33333333-3333-4333-8333-333333333333";
const CAT_A = "55555555-5555-4555-8555-555555555555";
const CAT_B = "66666666-6666-4666-8666-666666666666";
const TX_1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const TX_2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const CATEGORIES = [
  { id: CAT_A, name: "Makan & Minum", icon: "utensils", type: "expense" as const },
  { id: CAT_B, name: "Hiburan", icon: "gamepad-2", type: "expense" as const },
];
const LOOKUPS = {
  wallets: [
    { id: WALLET, name: "BCA" },
    { id: WALLET_2, name: "GoPay" },
  ],
  categories: CATEGORIES,
};

const TX1: TransactionListItem = {
  id: TX_1,
  type: "expense",
  amount: 25_000,
  description: "Kopi",
  note: null,
  date: "2027-01-03",
  category_id: CAT_A,
  wallet_id: WALLET,
  to_wallet_id: null,
  categoryName: "Makan & Minum",
  categoryIcon: "utensils",
  walletName: "BCA",
  toWalletName: null,
};

const TX2: TransactionListItem = {
  ...TX1,
  id: TX_2,
  description: "Nonton",
  date: "2027-01-02",
  category_id: CAT_B,
  categoryName: "Hiburan",
  categoryIcon: "gamepad-2",
};

function payload(overrides: Record<string, unknown> = {}) {
  return {
    type: "expense" as const,
    wallet_id: WALLET,
    to_wallet_id: null,
    category_id: CAT_A,
    amount: 25_000,
    description: "Kopi",
    note: null,
    date: "2027-01-03",
    ...overrides,
  };
}

describe("mergeTransactionsWithQueue", () => {
  it("returns server transactions untouched with empty sets when the queue is empty", () => {
    const merged = mergeTransactionsWithQueue([TX1, TX2], [], CATEGORIES);
    expect(merged.transactions.map((t) => t.id)).toEqual([TX_1, TX_2]);
    expect(merged.transactions[0]).toBe(TX1);
    expect(merged.queuedCreateIds.size).toBe(0);
    expect(merged.pendingUpdateIds.size).toBe(0);
  });

  it("applies pending updates to the displayed values and hides pending deletes", () => {
    const update = createUpdateQueueItem(
      "cid-update",
      "u",
      TX_1,
      payload({ amount: 40_000, description: "Kopi susu", category_id: CAT_B, note: "Pagi" }),
      LOOKUPS,
    );
    const del = createDeleteQueueItem("cid-delete", "u", TX_2, {
      type: "expense",
      description: "Nonton",
      amount: 50_000,
      date: "2027-01-02",
      walletName: "BCA",
      categoryName: "Hiburan",
      toWalletName: null,
    });
    const merged = mergeTransactionsWithQueue([TX1, TX2], [update, del], CATEGORIES);
    expect(merged.transactions).toHaveLength(1);
    expect(merged.transactions[0]).toMatchObject({
      id: TX_1,
      amount: 40_000,
      description: "Kopi susu",
      note: "Pagi",
      category_id: CAT_B,
      categoryName: "Hiburan",
      categoryIcon: "gamepad-2",
    });
    expect(merged.pendingUpdateIds.has(TX_1)).toBe(true);
    expect(merged.pendingUpdateIds.has(TX_2)).toBe(false);
  });

  it("adds queued creates as synthetic items sorted by date descending", () => {
    const create = createQueueItem(
      "cid-create",
      "u",
      payload({
        type: "transfer",
        wallet_id: WALLET,
        to_wallet_id: WALLET_2,
        category_id: null,
        amount: 100_000,
        description: "Pindah dana",
        date: "2027-01-05",
      }),
      LOOKUPS,
    );
    const merged = mergeTransactionsWithQueue([TX1, TX2], [create], CATEGORIES);
    expect(merged.transactions.map((t) => t.id)).toEqual(["cid-create", TX_1, TX_2]);
    expect(merged.transactions[0]).toMatchObject({
      id: "cid-create",
      type: "transfer",
      amount: 100_000,
      description: "Pindah dana",
      categoryName: "Transfer",
      categoryIcon: "banknote",
      walletName: "BCA",
      toWalletName: "GoPay",
      date: "2027-01-05",
      note: null,
    });
    expect(merged.queuedCreateIds.has("cid-create")).toBe(true);
    expect(merged.pendingUpdateIds.size).toBe(0);
  });

  it("falls back to the generic tag icon when a queued create category is unknown", () => {
    const create = createQueueItem(
      "cid-create",
      "u",
      payload({ category_id: "unknown-category" }),
      LOOKUPS,
    );
    const merged = mergeTransactionsWithQueue([], [create], CATEGORIES);
    expect(merged.transactions[0].categoryIcon).toBe("tag");
  });

  it("ignores updates for transactions that are not in the server list and keeps queue order stable", () => {
    const orphan: OfflineQueueItem = createUpdateQueueItem(
      "cid-orphan",
      "u",
      "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      payload({ description: "Hilang" }),
      LOOKUPS,
    );
    const queuedCreate = createQueueItem("cid-create", "u", payload({ description: "Baru" }), LOOKUPS);
    const merged = mergeTransactionsWithQueue([TX1], [orphan, queuedCreate], CATEGORIES);
    expect(merged.transactions.map((t) => t.id)).toEqual(["cid-create", TX_1]);
    expect(merged.transactions.some((t) => t.description === "Hilang")).toBe(false);
  });
});
