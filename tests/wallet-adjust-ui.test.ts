// @vitest-environment jsdom
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const refresh = vi.fn();
const adjustWalletBalance = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh }),
  usePathname: () => "/dompet/22222222-2222-4222-8222-222222222222",
}));

vi.mock("@/lib/wallets/actions", () => ({
  adjustWalletBalance: (...args: unknown[]) => adjustWalletBalance(...args),
}));

const { AdjustBalance } = await import("@/components/wallet/adjust-balance");

const WALLET = "22222222-2222-4222-8222-222222222222";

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

beforeEach(() => {
  installLocalStorage();
  refresh.mockClear();
  adjustWalletBalance.mockReset();
});

afterEach(() => {
  cleanup();
});

describe("AdjustBalance", () => {
  it("starts with the recorded balance and disables submit when nothing changed", () => {
    render(h(AdjustBalance, { walletId: WALLET, walletName: "BCA", currentBalance: 60_000 }));

    expect(screen.getByRole("heading", { name: "Sesuaikan saldo" })).toBeTruthy();
    expect(screen.getByText(/Saldo tercatat sekarang/)).toBeTruthy();
    expect(screen.getByText("Saldo tercatat sudah sama dengan saldo asli.")).toBeTruthy();
    const submit = screen.getByRole("button", { name: "Sesuaikan saldo" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);

    const input = screen.getByLabelText("Saldo asli BCA") as HTMLInputElement;
    expect(input.value).toBe("60.000");
    const hidden = document.querySelector('input[name="actual_balance"]') as HTMLInputElement;
    expect(hidden.value).toBe("60000");
  });

  it("previews income and expense differences as the user types", () => {
    render(h(AdjustBalance, { walletId: WALLET, walletName: "BCA", currentBalance: 60_000 }));
    const input = screen.getByLabelText("Saldo asli BCA");

    fireEvent.change(input, { target: { value: "75000" } });
    expect(screen.getByText("Selisih +Rp15.000 akan dicatat sebagai pemasukan penyesuaian.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Sesuaikan saldo" }) as HTMLButtonElement).disabled).toBe(false);

    fireEvent.change(input, { target: { value: "50000" } });
    expect(screen.getByText("Selisih −Rp10.000 akan dicatat sebagai pengeluaran penyesuaian.")).toBeTruthy();

    fireEvent.change(input, { target: { value: "60000" } });
    expect(screen.getByText("Saldo tercatat sudah sama dengan saldo asli.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Sesuaikan saldo" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("supports negative balances for credit cards", () => {
    render(h(AdjustBalance, { walletId: WALLET, walletName: "Kartu", currentBalance: 0 }));
    const input = screen.getByLabelText("Saldo asli Kartu");
    fireEvent.change(input, { target: { value: "50000" } });
    fireEvent.click(screen.getByRole("button", { name: "Ubah jadi negatif" }));
    const hidden = document.querySelector('input[name="actual_balance"]') as HTMLInputElement;
    expect(hidden.value).toBe("-50000");
    expect(screen.getByText("Selisih −Rp50.000 akan dicatat sebagai pengeluaran penyesuaian.")).toBeTruthy();
  });

  it("submits wallet_id and actual_balance, shows the result, and refreshes", async () => {
    adjustWalletBalance.mockResolvedValue({
      ok: true,
      message: "Saldo BCA disesuaikan +Rp15.000 dan dicatat sebagai pemasukan.",
    });
    render(h(AdjustBalance, { walletId: WALLET, walletName: "BCA", currentBalance: 60_000 }));

    fireEvent.change(screen.getByLabelText("Saldo asli BCA"), { target: { value: "75000" } });
    fireEvent.click(screen.getByRole("button", { name: "Sesuaikan saldo" }));

    await waitFor(() => expect(adjustWalletBalance).toHaveBeenCalledTimes(1));
    const formData = adjustWalletBalance.mock.calls[0][1] as FormData;
    expect(formData.get("wallet_id")).toBe(WALLET);
    expect(formData.get("actual_balance")).toBe("75000");

    expect(
      await screen.findByText("Saldo BCA disesuaikan +Rp15.000 dan dicatat sebagai pemasukan."),
    ).toBeTruthy();
    expect(refresh).toHaveBeenCalled();
  });

  it("shows server errors without refreshing", async () => {
    adjustWalletBalance.mockResolvedValue({ ok: false, message: "Dompet tidak ditemukan." });
    render(h(AdjustBalance, { walletId: WALLET, walletName: "BCA", currentBalance: 60_000 }));

    fireEvent.change(screen.getByLabelText("Saldo asli BCA"), { target: { value: "75000" } });
    fireEvent.click(screen.getByRole("button", { name: "Sesuaikan saldo" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByText("Dompet tidak ditemukan.")).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("hides the form for archived wallets", () => {
    render(
      h(AdjustBalance, {
        walletId: WALLET,
        walletName: "BCA",
        currentBalance: 60_000,
        archived: true,
      }),
    );
    expect(screen.queryByRole("heading", { name: "Sesuaikan saldo" })).toBeNull();
  });
});
