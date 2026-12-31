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
    expect(document.querySelector("select")).toBeNull();
    const walletTrigger = screen.getByLabelText("Bayar dari dompet");
    expect(walletTrigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(walletTrigger.textContent).toContain("Tunai");
    expect(document.querySelector('input[type="hidden"][name="settle_wallet_id"]')).toHaveProperty(
      "value",
      WALLETS[0].id,
    );

    fireEvent.click(walletTrigger);
    const walletDialog = screen.getByRole("dialog", { name: "Bayar dari dompet" });
    const walletOptions = within(walletDialog)
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-pressed") !== null);
    expect(walletOptions.map((b) => b.textContent)).toEqual([
      expect.stringContaining("Tanpa catat transaksi"),
      expect.stringContaining("Tunai"),
      expect.stringContaining("BCA"),
    ]);
    expect(within(walletDialog).queryByText("Lama")).toBeNull();
    fireEvent.click(within(walletDialog).getByRole("button", { name: /Tunai/ }));

    // Kategori default: kategori pengeluaran yang namanya cocok (bukan "Makan").
    const categoryTrigger = screen.getByLabelText("Kategori pengeluaran");
    expect(categoryTrigger.textContent).toContain("Pelunasan utang");
    expect(document.querySelector('input[type="hidden"][name="settle_category_id"]')).toHaveProperty(
      "value",
      CATEGORIES[0].id,
    );

    fireEvent.click(categoryTrigger);
    const categoryDialog = screen.getByRole("dialog", { name: "Pilih kategori pengeluaran" });
    const categoryOptions = within(categoryDialog)
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-pressed") !== null);
    expect(categoryOptions.map((b) => b.textContent)).toEqual([
      expect.stringContaining("Pelunasan utang"),
      expect.stringContaining("Makan"),
    ]);
    fireEvent.click(within(categoryDialog).getByRole("button", { name: /Makan/ }));
    expect(document.querySelector('input[type="hidden"][name="settle_category_id"]')).toHaveProperty(
      "value",
      CATEGORIES[1].id,
    );

    fireEvent.click(screen.getByRole("button", { name: "Tandai lunas & catat" }));
    await waitFor(() => expect(settleDebt).toHaveBeenCalledTimes(1));
    expect(settleDebt).toHaveBeenCalledWith(DEBT.id, {
      walletId: WALLETS[0].id,
      categoryId: CATEGORIES[1].id,
    });
  });

  it("hides the category field and switches to status-only when 'Tanpa catat transaksi' is chosen", () => {
    render(h(DebtsManager, { debts: [DEBT], wallets: WALLETS, categories: CATEGORIES, todayISO: "2026-12-31" }));
    fireEvent.click(screen.getByRole("button", { name: "Tandai lunas" }));

    fireEvent.click(screen.getByLabelText("Bayar dari dompet"));
    const dialog = screen.getByRole("dialog", { name: "Bayar dari dompet" });
    fireEvent.click(within(dialog).getByRole("button", { name: /Tanpa catat transaksi/ }));

    expect(screen.queryByLabelText("Kategori pengeluaran")).toBeNull();
    expect(document.querySelector('input[type="hidden"][name="settle_wallet_id"]')).toHaveProperty("value", "");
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
    const categoryTrigger = screen.getByLabelText("Kategori pemasukan");
    expect(categoryTrigger.textContent).toContain("Gaji");
    fireEvent.click(categoryTrigger);
    const dialog = screen.getByRole("dialog", { name: "Pilih kategori pemasukan" });
    const options = within(dialog)
      .getAllByRole("button")
      .filter((b) => b.getAttribute("aria-pressed") !== null);
    expect(options.map((b) => b.textContent)).toEqual([expect.stringContaining("Gaji")]);
    expect(within(dialog).queryByText("Makan")).toBeNull();
  });
});
