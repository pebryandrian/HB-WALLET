// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import type { TransactionListItem } from "@/lib/data/transactions";

const push = vi.fn();
const refresh = vi.fn();
const deleteTransaction = vi.fn();
const deleteTransactionReceipt = vi.fn();
const restoreTransaction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
  usePathname: () => "/transaksi/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
}));

vi.mock("@/lib/transactions/actions", () => ({
  deleteTransaction: (...args: unknown[]) => deleteTransaction(...args),
  deleteTransactionReceipt: (...args: unknown[]) => deleteTransactionReceipt(...args),
  restoreTransaction: (...args: unknown[]) => restoreTransaction(...args),
}));

const { TransactionDetail } = await import("@/components/transaction/transaction-detail");

const USER = "11111111-1111-4111-8111-111111111111";
const WALLET = "22222222-2222-4222-8222-222222222222";
const CATEGORY = "55555555-5555-4555-8555-555555555555";
const TX_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SIGNED_URL = "https://project.supabase.co/storage/v1/object/sign/receipts/user/tx.jpg?token=abc";

const TXN: TransactionListItem = {
  id: TX_ID,
  type: "expense",
  amount: 45_000,
  description: "Indomaret",
  note: "Item: Kopi Rp18.000, Roti Rp27.000",
  date: "2027-01-05",
  category_id: CATEGORY,
  wallet_id: WALLET,
  to_wallet_id: null,
  categoryName: "Makan & Minum",
  categoryIcon: "utensils",
  walletName: "BCA",
  toWalletName: null,
  receiptPath: `${USER}/${TX_ID}.jpg`,
};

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

beforeAll(() => {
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
  push.mockReset();
  refresh.mockReset();
  deleteTransaction.mockReset();
  deleteTransactionReceipt.mockReset();
  restoreTransaction.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("TransactionDetail receipt photo", () => {
  it("shows the photo thumbnail, opens the full-size viewer, and closes it", () => {
    render(h(TransactionDetail, { transaction: TXN, userId: USER, receiptUrl: SIGNED_URL }));

    expect(screen.getByRole("heading", { name: "Foto struk" })).toBeTruthy();
    expect(screen.getByText("Privat · hanya kamu")).toBeTruthy();
    const thumbnail = screen.getByAltText("Foto struk transaksi Indomaret") as HTMLImageElement;
    expect(thumbnail.getAttribute("src")).toBe(SIGNED_URL);

    fireEvent.click(screen.getByRole("button", { name: "Lihat foto" }));
    const closeButton = screen.getByRole("button", { name: "Tutup foto struk" });
    const dialog = closeButton.closest("dialog")!;
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(within(dialog).getByAltText("Foto struk transaksi Indomaret").getAttribute("src")).toBe(
      SIGNED_URL,
    );

    fireEvent.click(closeButton);
    expect(screen.queryByRole("button", { name: "Tutup foto struk" })).toBeNull();
  });

  it("does not render the photo section when the transaction has no receipt", () => {
    render(h(TransactionDetail, { transaction: TXN, userId: USER }));
    expect(screen.queryByRole("heading", { name: "Foto struk" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Hapus foto" })).toBeNull();
  });

  it("confirms and deletes the receipt photo", async () => {
    deleteTransactionReceipt.mockResolvedValue({ ok: true, message: "Foto struk dihapus." });
    render(h(TransactionDetail, { transaction: TXN, userId: USER, receiptUrl: SIGNED_URL }));

    fireEvent.click(screen.getByRole("button", { name: "Hapus foto" }));
    const confirmDialog = screen.getByText("Hapus foto struk?").closest("dialog")!;
    expect(confirmDialog.hasAttribute("open")).toBe(true);

    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Hapus foto" }));
    await waitFor(() => expect(deleteTransactionReceipt).toHaveBeenCalledWith(TX_ID));

    expect(await screen.findByText("Foto struk dihapus.")).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "Foto struk" })).toBeNull();
    expect(deleteTransaction).not.toHaveBeenCalled();
  });

  it("keeps the photo and shows an error when deletion fails", async () => {
    deleteTransactionReceipt.mockResolvedValue({
      ok: false,
      message: "Gagal menghapus foto struk.",
    });
    render(h(TransactionDetail, { transaction: TXN, userId: USER, receiptUrl: SIGNED_URL }));

    fireEvent.click(screen.getByRole("button", { name: "Hapus foto" }));
    const confirmDialog = screen.getByText("Hapus foto struk?").closest("dialog")!;
    fireEvent.click(within(confirmDialog).getByRole("button", { name: "Hapus foto" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Gagal menghapus foto struk.")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Foto struk" })).toBeTruthy();
  });
});
