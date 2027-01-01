// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

import type { TransactionListItem } from "@/lib/data/transactions";

const push = vi.fn();
const refresh = vi.fn();
const createTransaction = vi.fn();
const updateTransaction = vi.fn();
const deleteTransaction = vi.fn();
const restoreTransaction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
  usePathname: () => "/transaksi",
}));

vi.mock("@/lib/transactions/actions", () => ({
  createTransaction: (...args: unknown[]) => createTransaction(...args),
  updateTransaction: (...args: unknown[]) => updateTransaction(...args),
  deleteTransaction: (...args: unknown[]) => deleteTransaction(...args),
  deleteTransactionReceipt: vi.fn(async () => ({ ok: true, message: "Foto struk dihapus." })),
  restoreTransaction: (...args: unknown[]) => restoreTransaction(...args),
}));

const { TransactionForm } = await import("@/components/transaction/transaction-form");
const { TransactionList } = await import("@/components/transaction/transaction-list");
const { TransactionDetail } = await import("@/components/transaction/transaction-detail");
const { OfflineBar } = await import("@/components/offline/offline-bar");
const queueLib = await import("@/lib/offline/queue");

const USER = "11111111-1111-4111-8111-111111111111";
const WALLET = "22222222-2222-4222-8222-222222222222";
const CATEGORY = "55555555-5555-4555-8555-555555555555";
const TX_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";

const WALLETS = [{ id: WALLET, name: "BCA", type: "bank" }];
const CATEGORIES = [
  { id: CATEGORY, name: "Makan & Minum", icon: "utensils", type: "expense" as const },
];

const TXN: TransactionListItem = {
  id: TX_ID,
  type: "expense",
  amount: 25_000,
  description: "Kopi",
  note: null,
  date: "2027-01-03",
  category_id: CATEGORY,
  wallet_id: WALLET,
  to_wallet_id: null,
  categoryName: "Makan & Minum",
  categoryIcon: "utensils",
  walletName: "BCA",
  toWalletName: null,
};

/** Node jsdom has no localStorage; provide an in-memory one. */
function installLocalStorage() {
  const store = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => store.clear(),
    getItem: (key) => (store.has(key) ? (store.get(key) as string) : null),
    key: (index) => Array.from(store.keys())[index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, String(value));
    },
  };
  Object.defineProperty(window, "localStorage", { value: storage, configurable: true });
}

function setOnline(value: boolean) {
  Object.defineProperty(window.navigator, "onLine", { value, configurable: true });
}

beforeAll(() => {
  // jsdom does not implement the native <dialog> modal methods.
  if (!HTMLDialogElement.prototype.showModal) {
    HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    };
  }
  if (!HTMLDialogElement.prototype.close) {
    HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
      this.removeAttribute("open");
    };
  }
});

beforeEach(() => {
  installLocalStorage();
  setOnline(true);
  push.mockReset();
  refresh.mockReset();
  createTransaction.mockReset();
  updateTransaction.mockReset();
  deleteTransaction.mockReset();
  restoreTransaction.mockReset();
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("TransactionForm offline queue", () => {
  function renderEdit() {
    const view = render(
      h(TransactionForm, {
        mode: "edit",
        categories: CATEGORIES,
        wallets: WALLETS,
        cancelHref: `/transaksi/${TX_ID}`,
        todayISO: "2027-01-03",
        userId: USER,
        initial: {
          id: TX_ID,
          type: "expense",
          wallet_id: WALLET,
          to_wallet_id: null,
          category_id: CATEGORY,
          amount: 25_000,
          description: "Kopi",
          note: null,
          date: "2027-01-03",
        },
      }),
    );
    return view;
  }

  it("queues an update when editing offline and navigates back to the detail page", () => {
    setOnline(false);
    const { container } = renderEdit();

    fireEvent.change(container.querySelector("#txn-amount") as HTMLInputElement, {
      target: { value: "45000" },
    });
    fireEvent.change(container.querySelector("#txn-description") as HTMLInputElement, {
      target: { value: "Kopi susu" },
    });
    fireEvent.submit(container.querySelector("form") as HTMLFormElement);

    const queue = queueLib.readQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({
      action: "update",
      transactionId: TX_ID,
      userId: USER,
    });
    expect(queue[0].payload).toMatchObject({
      amount: 45_000,
      description: "Kopi susu",
      wallet_id: WALLET,
      category_id: CATEGORY,
    });
    expect(queue[0].display).toMatchObject({
      walletName: "BCA",
      categoryName: "Makan & Minum",
      description: "Kopi susu",
      amount: 45_000,
    });
    expect(push).toHaveBeenCalledWith(`/transaksi/${TX_ID}`);
    expect(updateTransaction).not.toHaveBeenCalled();
    expect(screen.getByText(/Kamu sedang offline/)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Simpan perubahan offline/ })).toBeTruthy();
  });

  it("sends online edits through updateTransaction", async () => {
    updateTransaction.mockResolvedValue({ ok: true, id: TX_ID, message: "Perubahan disimpan." });
    const { container } = renderEdit();
    fireEvent.submit(container.querySelector("form") as HTMLFormElement);

    await waitFor(() => expect(updateTransaction).toHaveBeenCalledTimes(1));
    const formData = updateTransaction.mock.calls[0][1] as FormData;
    expect(formData.get("id")).toBe(TX_ID);
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/transaksi/${TX_ID}`));
    expect(queueLib.readQueue()).toEqual([]);
  });

  it("queues an update when the edit request fails mid-flight", async () => {
    updateTransaction.mockRejectedValue(new Error("network"));
    const { container } = renderEdit();
    fireEvent.submit(container.querySelector("form") as HTMLFormElement);

    await waitFor(() => expect(queueLib.readQueue()).toHaveLength(1));
    const item = queueLib.readQueue()[0];
    expect(item.action).toBe("update");
    expect(item.transactionId).toBe(TX_ID);
    expect(push).toHaveBeenCalledWith(`/transaksi/${TX_ID}`);
  });
});

describe("TransactionList offline delete", () => {
  it("queues a delete, hides the transaction, and lets the user cancel it", () => {
    setOnline(false);
    render(
      h(TransactionList, {
        transactions: [TXN],
        categories: CATEGORIES,
        userId: USER,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Hapus transaksi Kopi" }));
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

    const queue = queueLib.readQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({
      action: "delete",
      transactionId: TX_ID,
      payload: null,
    });
    expect(queue[0].display).toMatchObject({
      description: "Kopi",
      amount: 25_000,
      walletName: "BCA",
      categoryName: "Makan & Minum",
    });
    expect(deleteTransaction).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: /Pengeluaran: Kopi/ })).toBeNull();
    expect(screen.getByText(/akan dihapus saat online/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Batalkan" }));
    expect(queueLib.readQueue()).toEqual([]);
    expect(screen.getByRole("link", { name: /Pengeluaran: Kopi/ })).toBeTruthy();
  });

  it("queues a delete when the online request fails mid-flight", async () => {
    deleteTransaction.mockRejectedValue(new Error("network"));
    render(
      h(TransactionList, {
        transactions: [TXN],
        categories: CATEGORIES,
        userId: USER,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Hapus transaksi Kopi" }));
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

    await waitFor(() => expect(queueLib.readQueue()).toHaveLength(1));
    expect(queueLib.readQueue()[0]).toMatchObject({ action: "delete", transactionId: TX_ID });
  });

  it("shows queued offline-created transactions and lets the user discard or restore them", () => {
    setOnline(false);
    const item = queueLib.createQueueItem(
      "offline-cid",
      USER,
      {
        type: "expense",
        wallet_id: WALLET,
        to_wallet_id: null,
        category_id: CATEGORY,
        amount: 12_000,
        description: "Kopi offline",
        note: null,
        date: "2027-01-05",
      },
      { wallets: WALLETS, categories: CATEGORIES },
    );
    queueLib.enqueueOfflineItem(item);

    render(
      h(TransactionList, {
        transactions: [],
        categories: CATEGORIES,
        userId: USER,
      }),
    );

    expect(screen.getByText("Kopi offline")).toBeTruthy();
    expect(screen.getByText("Transaksi offline menunggu dikirim")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Pengeluaran: Kopi offline/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Hapus transaksi Kopi offline" }));
    expect(screen.getByRole("heading", { name: "Hapus transaksi offline ini?" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

    expect(queueLib.readQueue()).toEqual([]);
    expect(screen.queryByText("Kopi offline")).toBeNull();
    expect(screen.getByText(/"Kopi offline" dihapus dari antrean\./)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Urungkan" }));
    expect(queueLib.readQueue()).toHaveLength(1);
    expect(screen.getByText("Kopi offline")).toBeTruthy();
  });

  it("displays pending offline edits using the queued values", () => {
    const changed = {
      type: "expense" as const,
      wallet_id: WALLET,
      to_wallet_id: null,
      category_id: CATEGORY,
      amount: 45_000,
      description: "Kopi susu",
      note: null,
      date: "2027-01-04",
    };
    queueLib.enqueueOfflineItem(
      queueLib.createUpdateQueueItem("cid-update", USER, TX_ID, changed, {
        wallets: WALLETS,
        categories: CATEGORIES,
      }),
    );
    render(
      h(TransactionList, {
        transactions: [TXN],
        categories: CATEGORIES,
        userId: USER,
      }),
    );
    expect(screen.getByText("Kopi susu")).toBeTruthy();
    expect(screen.getByText("Perubahan menunggu dikirim")).toBeTruthy();
    expect(screen.queryByText("Kopi")).toBeNull();
  });
});

describe("TransactionDetail offline delete", () => {
  it("shows a pending-delete screen and can cancel before sync", () => {
    setOnline(false);
    render(h(TransactionDetail, { transaction: TXN, userId: USER }));

    fireEvent.click(screen.getByRole("button", { name: "Hapus transaksi" }));
    fireEvent.click(screen.getByRole("button", { name: "Hapus" }));

    const queue = queueLib.readQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ action: "delete", transactionId: TX_ID, payload: null });
    expect(deleteTransaction).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Penghapusan menunggu dikirim" })).toBeTruthy();
    expect(screen.getByRole("button", { name: /Batalkan penghapusan/ })).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Batalkan penghapusan/ }));
    expect(queueLib.readQueue()).toEqual([]);
    expect(screen.getByRole("heading", { name: "Detail transaksi" })).toBeTruthy();
  });
});

describe("OfflineBar actions", () => {
  it("labels update and delete queue items in the expanded list", () => {
    setOnline(false);
    const lookups = { wallets: WALLETS, categories: CATEGORIES };
    queueLib.enqueueOfflineItem(
      queueLib.createUpdateQueueItem(
        "cid-update",
        USER,
        TX_ID,
        {
          type: "expense",
          wallet_id: WALLET,
          to_wallet_id: null,
          category_id: CATEGORY,
          amount: 30_000,
          description: "Kopi susu",
          note: null,
          date: "2027-01-03",
        },
        lookups,
      ),
    );
    queueLib.enqueueOfflineItem(
      queueLib.createDeleteQueueItem("cid-delete", USER, "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", {
        type: "expense",
        description: "Makan siang",
        amount: 55_000,
        date: "2027-01-04",
        walletName: "BCA",
        categoryName: "Makan & Minum",
        toWalletName: null,
      }),
    );

    render(h(OfflineBar, { userId: USER }));
    fireEvent.click(screen.getByRole("button", { name: "Lihat daftar (2)" }));

    expect(screen.getByText("Kopi susu")).toBeTruthy();
    expect(screen.getByText("Makan siang")).toBeTruthy();
    expect(screen.getByText("Ubah")).toBeTruthy();
    expect(screen.getByText("Hapus")).toBeTruthy();
  });
});
