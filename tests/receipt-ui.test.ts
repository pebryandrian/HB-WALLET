// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const FAKE_SCAN = vi.hoisted(() => ({
  merchant: "Indomaret",
  date: "2027-01-05",
  total: 45_000,
  items: [
    { name: "Kopi", amount: 18_000 },
    { name: "Roti", amount: 27_000 },
  ],
  category: "Makan & Minum",
  note: "Item: Kopi Rp18.000, Roti Rp27.000",
}));

const push = vi.fn();
const refresh = vi.fn();
const saveReceiptTransaction = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, refresh }),
  usePathname: () => "/impor",
}));

vi.mock("@/components/imports/receipt-scan-button", () => ({
  ReceiptScanButton: ({
    onScanned,
    label = "Scan struk",
  }: {
    onScanned: (scan: typeof FAKE_SCAN, imageDataUrl: string) => void;
    label?: string;
  }) =>
    h(
      "button",
      {
        type: "button",
        onClick: () => onScanned(FAKE_SCAN, `data:image/jpeg;base64,${"A".repeat(64)}`),
      },
      label,
    ),
}));

vi.mock("@/lib/transactions/actions", () => ({
  createTransaction: vi.fn(),
  updateTransaction: vi.fn(),
}));

vi.mock("@/lib/imports/actions", () => ({
  saveReceiptTransaction: (...args: unknown[]) => saveReceiptTransaction(...args),
}));

const { TransactionForm } = await import("@/components/transaction/transaction-form");
const { ReceiptImport } = await import("@/components/imports/receipt-import");

const USER = "11111111-1111-4111-8111-111111111111";
const WALLET = "22222222-2222-4222-8222-222222222222";
const CATEGORY = "55555555-5555-4555-8555-555555555555";
const INCOME_CATEGORY = "66666666-6666-4666-8666-666666666666";

const WALLETS = [{ id: WALLET, name: "BCA", type: "bank" as const }];
const CATEGORIES = [
  { id: CATEGORY, name: "Makan & Minum", icon: "utensils", type: "expense" as const },
  { id: INCOME_CATEGORY, name: "Gaji", icon: "banknote", type: "income" as const },
];

afterEach(() => {
  cleanup();
  push.mockClear();
  refresh.mockClear();
  saveReceiptTransaction.mockReset();
});

describe("TransactionForm receipt scan", () => {
  it("prefills the new-transaction form from a scanned receipt", () => {
    const { container } = render(
      h(TransactionForm, {
        mode: "create",
        categories: CATEGORIES,
        wallets: WALLETS,
        cancelHref: "/transaksi",
        todayISO: "2027-01-01",
        userId: USER,
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Scan struk" }));

    const field = (name: string) =>
      container.querySelector(`[name="${name}"]`) as HTMLInputElement | HTMLTextAreaElement | null;
    expect(field("type")?.value).toBe("expense");
    expect(field("description")?.value).toBe("Indomaret");
    expect(field("amount")?.value).toBe("45000");
    expect(field("note")?.value).toBe("Item: Kopi Rp18.000, Roti Rp27.000");
    expect(field("category_id")?.value).toBe(CATEGORY);
    expect(field("wallet_id")?.value).toBe(WALLET);
    expect(field("date")?.value).toBe("2027-01-05");
    expect(screen.getByText("Struk terbaca: Indomaret. Periksa lalu simpan.")).toBeTruthy();
  });

  it("does not show the scan button when editing an existing transaction", () => {
    render(
      h(TransactionForm, {
        mode: "edit",
        categories: CATEGORIES,
        wallets: WALLETS,
        cancelHref: "/transaksi/1",
        todayISO: "2027-01-01",
        userId: USER,
        initial: {
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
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
    expect(screen.queryByRole("button", { name: "Scan struk" })).toBeNull();
  });
});

describe("ReceiptImport on /impor", () => {
  it("reviews the scanned receipt and saves it through saveReceiptTransaction", async () => {
    saveReceiptTransaction.mockResolvedValue({
      ok: true,
      imported: 1,
      message: 'Transaksi "Indomaret" dari struk disimpan.',
    });
    const { container } = render(
      h(ReceiptImport, {
        wallets: WALLETS.map((w) => ({ ...w, archived: false })),
        categories: CATEGORIES.map((c) => ({ ...c, archived: false })),
        todayISO: "2027-01-01",
      }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Scan struk" }));
    expect(screen.getByText("2 item terbaca")).toBeTruthy();

    const description = screen.getByLabelText("Deskripsi / merchant") as HTMLInputElement;
    expect(description.value).toBe("Indomaret");
    expect((container.querySelector('[name="amount"]') as HTMLInputElement).value).toBe("45000");
    expect((container.querySelector("#receipt-note") as HTMLTextAreaElement).value).toBe(
      "Item: Kopi Rp18.000, Roti Rp27.000",
    );
    expect((container.querySelector('[name="category_id"]') as HTMLInputElement).value).toBe(
      CATEGORY,
    );
    expect((container.querySelector('[name="wallet_id"]') as HTMLInputElement).value).toBe(WALLET);
    expect((container.querySelector('[name="date"]') as HTMLInputElement).value).toBe(
      "2027-01-05",
    );

    fireEvent.click(screen.getByRole("button", { name: "Simpan transaksi struk" }));
    await waitFor(() => expect(saveReceiptTransaction).toHaveBeenCalledTimes(1));

    const formData = saveReceiptTransaction.mock.calls[0][1] as FormData;
    expect(formData.get("description")).toBe("Indomaret");
    expect(formData.get("amount")).toBe("45000");
    expect(formData.get("date")).toBe("2027-01-05");
    expect(formData.get("category_id")).toBe(CATEGORY);
    expect(formData.get("wallet_id")).toBe(WALLET);
    expect(formData.get("note")).toBe("Item: Kopi Rp18.000, Roti Rp27.000");
    expect(formData.get("items_count")).toBe("2");
    expect(formData.get("receipt_data_url")).toBe(`data:image/jpeg;base64,${"A".repeat(64)}`);

    expect(await screen.findByText('Transaksi "Indomaret" dari struk disimpan.')).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Simpan transaksi struk" })).toBeNull();
    expect(refresh).toHaveBeenCalled();
  });

  it("lets the user edit the scanned fields before saving", async () => {
    saveReceiptTransaction.mockResolvedValue({ ok: true, imported: 1, message: "Tersimpan." });
    const { container } = render(
      h(ReceiptImport, {
        wallets: WALLETS.map((w) => ({ ...w, archived: false })),
        categories: CATEGORIES.map((c) => ({ ...c, archived: false })),
        todayISO: "2027-01-01",
      }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Scan struk" }));
    fireEvent.change(screen.getByLabelText("Deskripsi / merchant"), {
      target: { value: "Indomaret Kemang" },
    });
    fireEvent.change(screen.getByLabelText("Catatan (rincian item)"), {
      target: { value: "Kopi dan roti" },
    });
    const amountVisible = container.querySelector("#receipt-amount") as HTMLInputElement;
    fireEvent.change(amountVisible, { target: { value: "50000" } });

    fireEvent.click(screen.getByRole("button", { name: "Simpan transaksi struk" }));
    await waitFor(() => expect(saveReceiptTransaction).toHaveBeenCalledTimes(1));
    const formData = saveReceiptTransaction.mock.calls[0][1] as FormData;
    expect(formData.get("description")).toBe("Indomaret Kemang");
    expect(formData.get("amount")).toBe("50000");
    expect(formData.get("note")).toBe("Kopi dan roti");
  });
});
