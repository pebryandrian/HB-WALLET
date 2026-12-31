// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const settleDebt = vi.fn(async () => ({ ok: true, message: "Ditandai lunas · pengeluaran dicatat dari Tunai." }));

vi.mock("@/lib/debts/actions", () => ({
  createDebt: vi.fn(async () => ({ ok: true, message: "ok" })),
  updateDebt: vi.fn(async () => ({ ok: true, message: "ok" })),
  deleteDebt: vi.fn(async () => ({ ok: true, message: "ok" })),
  setDebtSettled: vi.fn(async () => ({ ok: true, message: "ok" })),
  settleDebt: (...args: unknown[]) => settleDebt(...(args as [])),
}));

const { DebtsManager } = await import("@/components/debts/debts-manager");

const DEBT = {
  id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  kind: "debt" as const,
  counterparty: "Budi",
  amount: 100_000,
  due_date: "2027-01-10",
  settled_at: null,
  note: null,
  created_at: "2026-12-01T00:00:00.000Z",
};

const WALLETS = [
  { id: "22222222-2222-4222-8222-222222222222", name: "Tunai", archived: false },
  { id: "33333333-3333-4333-8333-333333333333", name: "BCA", archived: false },
  { id: "44444444-4444-4444-8444-444444444444", name: "Lama", archived: true },
];

const CATEGORIES = [
  { id: "55555555-5555-4555-8555-555555555555", name: "Pelunasan utang", type: "expense" as const, archived: false },
  { id: "66666666-6666-4666-8666-666666666666", name: "Makan", type: "expense" as const, archived: false },
  { id: "77777777-7777-4777-8777-777777777777", name: "Gaji", type: "income" as const, archived: false },
];

afterEach(() => {
  cleanup();
  settleDebt.mockClear();
});

describe("DebtsManager settle panel", () => {
  it("opens the settlement panel with defaults and records the transaction on submit", async () => {
    render(h(DebtsManager, { debts: [DEBT], wallets: WALLETS, categories: CATEGORIES, todayISO: "2026-12-31" }));

    fireEvent.click(screen.getByRole("button", { name: "Tandai lunas" }));

    // Dompet default: dompet aktif pertama (arsip tidak ditawarkan).
    const wallet = screen.getByLabelText("Bayar dari dompet") as HTMLSelectElement;
    expect(Array.from(wallet.options).map((o) => o.textContent)).toEqual(["Tanpa catat transaksi", "Tunai", "BCA"]);
    expect(wallet.value).toBe(WALLETS[0].id);

    // Kategori default: kategori pengeluaran yang namanya cocok (bukan "Makan").
    const category = screen.getByLabelText("Kategori pengeluaran") as HTMLSelectElement;
    expect(category.value).toBe(CATEGORIES[0].id);
    expect(Array.from(category.options).map((o) => o.textContent)).toEqual([
      "Pilih kategori",
      "Pelunasan utang",
      "Makan",
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Tandai lunas & catat" }));
    await waitFor(() => expect(settleDebt).toHaveBeenCalledTimes(1));
    expect(settleDebt).toHaveBeenCalledWith(DEBT.id, {
      walletId: WALLETS[0].id,
      categoryId: CATEGORIES[0].id,
    });
  });

  it("hides the category field and switches to status-only when 'Tanpa catat transaksi' is chosen", () => {
    render(h(DebtsManager, { debts: [DEBT], wallets: WALLETS, categories: CATEGORIES, todayISO: "2026-12-31" }));
    fireEvent.click(screen.getByRole("button", { name: "Tandai lunas" }));

    const wallet = screen.getByLabelText("Bayar dari dompet") as HTMLSelectElement;
    fireEvent.change(wallet, { target: { value: "" } });
    expect(screen.queryByLabelText("Kategori pengeluaran")).toBeNull();
    expect(screen.getByRole("button", { name: "Tandai lunas" })).toBeTruthy();
  });

  it("uses income categories for receivables", () => {
    render(
      h(DebtsManager, {
        debts: [{ ...DEBT, id: "dddddddd-dddd-4ddd-8ddd-dddddddddddd", kind: "receivable" as const, counterparty: "Ani" }],
        wallets: WALLETS,
        categories: CATEGORIES,
        todayISO: "2026-12-31",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Tandai lunas" }));
    expect(screen.getByLabelText("Terima di dompet")).toBeTruthy();
    const category = screen.getByLabelText("Kategori pemasukan") as HTMLSelectElement;
    expect(within(category).getByRole("option", { name: "Gaji" })).toBeTruthy();
    expect(Array.from(category.options).map((o) => o.textContent)).toEqual(["Pilih kategori", "Gaji"]);
  });
});
